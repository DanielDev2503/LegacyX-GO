import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WebSocket } from 'ws';
import { BinaryProtocol, encodeRelayBinaryFrame, decodeRelayBinaryFrame } from '@legacyx/core';
import {
  getMeteredIceServers,
  resetCachedIceServers,
  resolveCountryCode
} from '../src/signalingServer.js';
import { RoomRegistry } from '../src/rooms/RoomRegistry.js';
import { createWsRelayRouter } from '../src/relay/wsRelayRouter.js';

describe('Multi-provider TURN failover, WS relay router & neutral geo', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetCachedIceServers();
    delete process.env.METERED_DOMAIN;
    delete process.env.METERED_API_KEY;
    delete process.env.SECONDARY_TURN_URLS;
    delete process.env.SECONDARY_TURN_USERNAME;
    delete process.env.SECONDARY_TURN_CREDENTIAL;
    delete process.env.SECONDARY_TURN_URL;
    delete process.env.SECONDARY_TURN_API_KEY;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetCachedIceServers();
    vi.restoreAllMocks();
  });

  describe('Ordered ICE provider chain', () => {
    it('returns static secondary TURN provider when METERED_API_KEY is unset', async () => {
      process.env.SECONDARY_TURN_URLS =
        'turn:backup.turn.example.com:3478,turns:backup.turn.example.com:5349';
      process.env.SECONDARY_TURN_USERNAME = 'backup_user';
      process.env.SECONDARY_TURN_CREDENTIAL = 'backup_pass';

      const servers = await getMeteredIceServers();
      const turnServer = servers.find(
        (s) =>
          (Array.isArray(s.urls) && s.urls.some((u) => u.startsWith('turn'))) ||
          (typeof s.urls === 'string' && s.urls.startsWith('turn'))
      );
      expect(turnServer).toBeDefined();
      expect(turnServer?.username).toBe('backup_user');
      expect(turnServer?.credential).toBe('backup_pass');
    });

    it('fails over to dynamic secondary TURN REST endpoint when Metered times out', async () => {
      process.env.METERED_DOMAIN = 'slow.metered.live';
      process.env.METERED_API_KEY = 'metered_key';
      process.env.SECONDARY_TURN_URL = 'https://secondary.turn.example.com/ice';
      process.env.SECONDARY_TURN_API_KEY = 'sec_token';

      const secondaryServers = [
        {
          urls: 'turn:secondary.turn.example.com:3478',
          username: 'sec_u',
          credential: 'sec_p'
        }
      ];

      const fetchSpy = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('slow.metered.live')) {
          throw new Error('AbortError: Request timed out');
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ iceServers: secondaryServers })
        };
      });
      vi.stubGlobal('fetch', fetchSpy);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'log').mockImplementation(() => {});

      const servers = await getMeteredIceServers();
      expect(servers).toEqual(secondaryServers);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(fetchSpy.mock.calls[1]?.[0]).toBe('https://secondary.turn.example.com/ice');
    });

    it('reuses last-known-good non-expired cache when proactive refresh fails', async () => {
      process.env.METERED_DOMAIN = 'app.metered.live';
      process.env.METERED_API_KEY = 'key_ok';
      process.env.METERED_ICE_TTL_MS = '600000';

      const goodServers = [
        { urls: 'turn:good.metered.live:3478', username: 'good_u', credential: 'good_p' }
      ];
      let call = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async () => {
          call++;
          if (call === 1) {
            return { ok: true, status: 200, json: async () => goodServers };
          }
          throw new Error('Upstream 503');
        })
      );
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'log').mockImplementation(() => {});

      const baseNow = 1_700_000_000_000;
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(baseNow);

      const first = await getMeteredIceServers();
      expect(first).toEqual(goodServers);

      // Advance to 95% of TTL (within proactive refresh window, still non-expired)
      nowSpy.mockReturnValue(baseNow + 570_000);
      const second = await getMeteredIceServers();
      expect(second).toEqual(goodServers);
    });
  });

  describe('WebSocket relay router validation, bandwidth caps & snapshot throttling', () => {
    function createMockSocket(bufferedAmount = 0) {
      return {
        readyState: WebSocket.OPEN,
        bufferedAmount,
        send: vi.fn()
      } as unknown as WebSocket & { send: ReturnType<typeof vi.fn>; bufferedAmount: number };
    }

    it('routes JSON and binary frames between host and guest in same room and rejects unauthorized peers', () => {
      const registry = new RoomRegistry();
      const room = registry.createRoom('host-1', {
        name: 'Test Room',
        stadiumId: 'mediano',
        maxPlayers: 10
      });
      registry.joinRoom('guest-1', room.id);
      registry.joinRoom('guest-2', room.id);

      const otherRoom = registry.createRoom('host-2', {
        name: 'Other Room',
        stadiumId: 'mediano',
        maxPlayers: 10
      });
      registry.joinRoom('intruder-1', otherRoom.id);

      const hostSock = createMockSocket();
      const guestSock = createMockSocket();
      const guest2Sock = createMockSocket();
      const peerSockets = new Map<string, WebSocket>([
        ['host-1', hostSock],
        ['guest-1', guestSock],
        ['guest-2', guest2Sock]
      ]);
      const sentSignals: Array<{ ws: WebSocket; data: any }> = [];
      const router = createWsRelayRouter({
        registry,
        peerSockets,
        sendSignal: (ws, data) => {
          sentSignals.push({ ws, data });
          return true;
        },
        relaySnapshotMinIntervalMs: 0
      });

      // Valid guest -> host RELAY_OPEN
      expect(
        router.handleJsonRelayMessage('guest-1', {
          type: 'RELAY_OPEN',
          roomId: room.id,
          targetPeerId: 'host-1'
        })
      ).toBe(true);
      expect(sentSignals).toHaveLength(1);
      expect(sentSignals[0]?.ws).toBe(hostSock);
      expect(sentSignals[0]?.data).toMatchObject({
        type: 'RELAY_OPEN',
        roomId: room.id,
        fromPeerId: 'guest-1',
        targetPeerId: 'host-1'
      });

      // Unauthorized: intruder from another room -> host-1
      expect(
        router.handleJsonRelayMessage('intruder-1', {
          type: 'RELAY_RELIABLE',
          roomId: room.id,
          targetPeerId: 'host-1',
          data: { type: 'HACK' }
        })
      ).toBe(false);

      // Unauthorized: guest-1 -> guest-2 (guest-to-guest not allowed)
      expect(
        router.handleJsonRelayMessage('guest-1', {
          type: 'RELAY_RELIABLE',
          roomId: room.id,
          targetPeerId: 'guest-2',
          data: { type: 'SPAM' }
        })
      ).toBe(false);

      // Valid binary input frame guest-1 -> host-1
      const inputBuf = new Uint8Array([BinaryProtocol.PKT_INPUT_BUNDLE, 1, 2, 3, 4]).buffer;
      const encoded = encodeRelayBinaryFrame('host-1', inputBuf);
      expect(router.handleBinaryRelayFrame('guest-1', encoded)).toBe(true);
      expect(hostSock.send).toHaveBeenCalledTimes(1);
      const delivered = decodeRelayBinaryFrame(hostSock.send.mock.calls[0]![0]);
      expect(delivered?.peerId).toBe('guest-1');
      expect(new Uint8Array(delivered!.payload)).toEqual(new Uint8Array(inputBuf));
    });

    it('drops snapshots under backpressure and enforces per-peer bandwidth cap and snapshot rate limit', () => {
      const registry = new RoomRegistry();
      const room = registry.createRoom('host-1', {
        name: 'Throttle Room',
        stadiumId: 'mediano',
        maxPlayers: 10
      });
      registry.joinRoom('guest-1', room.id);

      const hostSock = createMockSocket(0);
      const guestSock = createMockSocket(0);
      const peerSockets = new Map<string, WebSocket>([
        ['host-1', hostSock],
        ['guest-1', guestSock]
      ]);

      const router = createWsRelayRouter({
        registry,
        peerSockets,
        sendSignal: () => true,
        relayMaxBytesPerSecPerPeer: 500,
        relaySnapshotMinIntervalMs: 30,
        relaySoftBufferedAmountBytes: 1024
      });

      const snapshotPayload = new Uint8Array(120);
      snapshotPayload[0] = BinaryProtocol.PKT_SNAPSHOT;
      const frame = encodeRelayBinaryFrame('guest-1', snapshotPayload);

      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(10_000);

      // First snapshot passes
      expect(router.handleBinaryRelayFrame('host-1', frame)).toBe(true);

      // Immediate second snapshot within 30ms is throttled/dropped
      nowSpy.mockReturnValue(10_010);
      expect(router.handleBinaryRelayFrame('host-1', frame)).toBe(false);

      // Snapshot after 35ms passes
      nowSpy.mockReturnValue(10_035);
      expect(router.handleBinaryRelayFrame('host-1', frame)).toBe(true);

      // Snapshot when guest socket is under soft backpressure is dropped
      guestSock.bufferedAmount = 2048;
      nowSpy.mockReturnValue(10_100);
      expect(router.handleBinaryRelayFrame('host-1', frame)).toBe(false);
      guestSock.bufferedAmount = 0;

      // Bandwidth cap (500 bytes/sec): 240 already used; 2 more (240) -> 480 ok, 5th (600) dropped
      nowSpy.mockReturnValue(10_200);
      expect(router.handleBinaryRelayFrame('host-1', frame)).toBe(true);
      nowSpy.mockReturnValue(10_300);
      expect(router.handleBinaryRelayFrame('host-1', frame)).toBe(true);
      nowSpy.mockReturnValue(10_400);
      expect(router.handleBinaryRelayFrame('host-1', frame)).toBe(false);

      // Next 1s window resets cap
      nowSpy.mockReturnValue(11_100);
      expect(router.handleBinaryRelayFrame('host-1', frame)).toBe(true);
    });
  });

  describe('resolveCountryCode complete IANA coverage & UN fallback', () => {
    it('resolves Africa, Middle East, India, Southeast Asia, Eastern Europe, and Oceania accurately', () => {
      const cases: Array<[string, string]> = [
        ['Africa/Johannesburg', 'ZA'],
        ['Africa/Cairo', 'EG'],
        ['Africa/Lagos', 'NG'],
        ['Africa/Nairobi', 'KE'],
        ['Asia/Dubai', 'AE'],
        ['Asia/Riyadh', 'SA'],
        ['Europe/Istanbul', 'TR'],
        ['Asia/Kolkata', 'IN'],
        ['Asia/Singapore', 'SG'],
        ['Asia/Bangkok', 'TH'],
        ['Asia/Jakarta', 'ID'],
        ['Asia/Manila', 'PH'],
        ['Asia/Ho_Chi_Minh', 'VN'],
        ['Europe/Warsaw', 'PL'],
        ['Europe/Kyiv', 'UA'],
        ['Europe/Bucharest', 'RO'],
        ['Europe/Stockholm', 'SE'],
        ['Europe/Amsterdam', 'NL'],
        ['Asia/Seoul', 'KR'],
        ['Australia/Sydney', 'AU'],
        ['Pacific/Auckland', 'NZ'],
        ['America/Bogota', 'CO']
      ];
      for (const [tz, expected] of cases) {
        expect(resolveCountryCode({ timeZone: tz })).toBe(expected);
      }
    });

    it('returns UN (never CO) when no signal matches', () => {
      expect(resolveCountryCode({})).toBe('UN');
      expect(resolveCountryCode({ timeZone: '' })).toBe('UN');
      expect(resolveCountryCode({ timeZone: 'UTC' })).toBe('UN');
      expect(resolveCountryCode({ timeZone: 'Etc/UTC' })).toBe('UN');
      expect(resolveCountryCode({ headers: { 'cf-ipcountry': 'XX' } })).toBe('UN');
    });

    it('maps every regional IANA timezone from Intl.supportedValuesOf to a valid ISO country code', () => {
      const allZones = Intl.supportedValuesOf('timeZone');
      const unmapped: string[] = [];
      for (const tz of allZones) {
        if (tz === 'UTC' || tz.startsWith('Etc/')) continue;
        const code = resolveCountryCode({ timeZone: tz });
        if (code === 'UN' || !/^[A-Z]{2}$/.test(code)) {
          unmapped.push(tz);
        }
      }
      expect(unmapped).toEqual([]);
    });
  });
});
