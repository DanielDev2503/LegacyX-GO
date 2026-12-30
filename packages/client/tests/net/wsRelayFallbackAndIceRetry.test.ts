import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BinaryProtocol, MatchPhase, type GameStateSnapshot } from '@legacyx/core';
import { SignalingClient } from '../../src/net/SignalingClient';
import { NetworkHost } from '../../src/net/NetworkHost';
import { NetworkClient } from '../../src/net/NetworkClient';
import { setDynamicIceServers } from '../../src/net/PeerConnection';
import { setupSignalingServer } from '../../../server/src/signalingServer';
import { WebSocket, type WebSocketServer } from 'ws';

/**
 * In-memory paired mock WebSocket bridge connecting a client SignalingClient
 * directly to a real setupSignalingServer() instance without binding TCP ports.
 */
function createInMemorySignalingHub() {
  let connectionHandler: ((ws: any, req?: any) => void) | null = null;
  const clients = new Set<any>();
  const mockWss = {
    clients,
    on: vi.fn((event: string, cb: any) => {
      if (event === 'connection') connectionHandler = cb;
    }),
    close: vi.fn()
  } as unknown as WebSocketServer;

  setupSignalingServer(mockWss, {
    relaySnapshotMinIntervalMs: 0
  });

  function createConnectedClient(): SignalingClient {
    let clientSocketRef: any = null;
    const serverListeners = new Map<string, Set<(...args: any[]) => void>>();

    const serverWs: any = {
      readyState: WebSocket.OPEN,
      bufferedAmount: 0,
      on: vi.fn((event: string, cb: (...args: any[]) => void) => {
        if (!serverListeners.has(event)) serverListeners.set(event, new Set());
        serverListeners.get(event)!.add(cb);
      }),
      ping: vi.fn(),
      terminate: vi.fn(),
      close: vi.fn(() => {
        serverWs.readyState = WebSocket.CLOSED;
        serverListeners.get('close')?.forEach((cb) => cb());
      }),
      send: vi.fn((data: string | Uint8Array | Buffer) => {
        if (!clientSocketRef?.onmessage) return;
        if (typeof data === 'string') {
          clientSocketRef.onmessage({ data });
        } else {
          const copy = new Uint8Array(data.byteLength);
          copy.set(data);
          clientSocketRef.onmessage({ data: copy.buffer });
        }
      })
    };

    class PairedMockWebSocket {
      static CONNECTING = 0;
      static OPEN = 1;
      public readyState = 1;
      public binaryType = 'arraybuffer';
      public bufferedAmount = 0;
      public onopen: (() => void) | null = null;
      public onmessage: ((ev: { data: any }) => void) | null = null;
      public onclose: ((ev: any) => void) | null = null;
      public onerror: ((ev: any) => void) | null = null;
      constructor() {
        clientSocketRef = this;
      }
      send(data: string | Uint8Array | ArrayBuffer) {
        if (typeof data === 'string') {
          serverListeners.get('message')?.forEach((cb) => cb(data, false));
        } else {
          const buf =
            data instanceof Uint8Array
              ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
              : Buffer.from(data);
          serverListeners.get('message')?.forEach((cb) => cb(buf, true));
        }
      }
      close() {
        this.readyState = 3;
        serverWs.close();
      }
    }

    vi.stubGlobal('WebSocket', PairedMockWebSocket);
    const sig = new SignalingClient('ws://in-memory', false);
    void sig.connect();
    clientSocketRef.onopen();
    clients.add(serverWs);
    connectionHandler!(serverWs, { headers: {} });
    return sig;
  }

  return { createConnectedClient };
}

function createBlockedRtcPeerConnectionMock() {
  return vi.fn(() => ({
    signalingState: 'stable',
    iceConnectionState: 'checking',
    connectionState: 'connecting',
    localDescription: null,
    remoteDescription: null,
    onicecandidate: null,
    oniceconnectionstatechange: null,
    onconnectionstatechange: null,
    ondatachannel: null,
    createDataChannel: vi.fn((label: string) => ({
      label,
      readyState: 'connecting',
      binaryType: 'arraybuffer',
      bufferedAmount: 0,
      send: vi.fn(),
      close: vi.fn(),
      onopen: null,
      onclose: null,
      onerror: null,
      onmessage: null
    })),
    createOffer: vi.fn(async () => ({ type: 'offer', sdp: 'v=0 blocked' })),
    createAnswer: vi.fn(async () => ({ type: 'answer', sdp: 'v=0 blocked' })),
    setLocalDescription: vi.fn(async () => {}),
    setRemoteDescription: vi.fn(async () => {}),
    addIceCandidate: vi.fn(async () => {}),
    restartIce: vi.fn(),
    getStats: vi.fn(async () => new Map()),
    close: vi.fn()
  }));
}

describe('SignalingClient ICE retry & automatic WebSocket relay fallback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setDynamicIceServers(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    setDynamicIceServers(null);
    vi.restoreAllMocks();
  });

  it('sends GET_ICE_CONFIG retry and waits longer than 2.5s before falling back to STUN', async () => {
    let sock: any = null;
    class SlowIceWebSocket {
      static OPEN = 1;
      public readyState = 1;
      public onopen: (() => void) | null = null;
      public onmessage: ((ev: any) => void) | null = null;
      public onclose: ((ev: any) => void) | null = null;
      public onerror: ((ev: any) => void) | null = null;
      public send = vi.fn();
      public close = vi.fn();
      constructor() {
        sock = this;
      }
    }
    vi.stubGlobal('WebSocket', SlowIceWebSocket);

    const client = new SignalingClient('ws://slow-ice', false);
    const conn = client.connect();
    sock.onopen();
    await conn;

    const icePromise = client.whenIceReady();

    // Immediate GET_ICE_CONFIG request
    const sentTypes = () => sock.send.mock.calls.map((c: any[]) => JSON.parse(String(c[0])).type);
    expect(sentTypes()).toContain('GET_ICE_CONFIG');

    // Advance 3500ms (past old 2500ms timeout, within new 5500ms budget)
    await vi.advanceTimersByTimeAsync(3500);
    const getIceCount = sentTypes().filter((t: string) => t === 'GET_ICE_CONFIG').length;
    expect(getIceCount).toBeGreaterThanOrEqual(2);

    const turnServers = [{ urls: 'turn:relay.example.com:3478', username: 'u', credential: 'p' }];
    sock.onmessage({
      data: JSON.stringify({ type: 'ice_config', iceServers: turnServers })
    });

    const resolved = await icePromise;
    expect(resolved).toEqual(turnServers);
    client.disconnect();
  });

  it('completes room join via WebSocket relay before 15s when WebRTC ICE is blocked and flows inputs & snapshots', async () => {
    vi.stubGlobal('RTCPeerConnection', createBlockedRtcPeerConnectionMock());
    vi.stubGlobal(
      'RTCSessionDescription',
      vi.fn((d) => d)
    );
    vi.stubGlobal(
      'RTCIceCandidate',
      vi.fn((c) => c)
    );

    const hub = createInMemorySignalingHub();
    const hostSig = hub.createConnectedClient();
    const guestSig = hub.createConnectedClient();

    // Let async getMeteredIceServers -> ice_config + WELCOME flush
    await vi.advanceTimersByTimeAsync(10);

    const host = new NetworkHost(hostSig, 'HostPlayer');
    const guest = new NetworkClient(guestSig, 'GuestPlayer', 11);

    let createdRoomId = '';
    hostSig.on('ROOM_CREATED', (msg: any) => {
      createdRoomId = msg.roomId;
      host.roomId = msg.roomId;
    });

    hostSig.send({
      type: 'CREATE_ROOM',
      name: 'Blocked NAT Room',
      stadiumId: 'mediano',
      maxPlayers: 8
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(createdRoomId).toBeTruthy();

    guest.roomId = createdRoomId;
    guestSig.send({
      type: 'JOIN_ROOM',
      roomId: createdRoomId,
      nickname: 'GuestPlayer'
    });
    await vi.advanceTimersByTimeAsync(10);

    const handshakePromise = guest.waitForInitialHandshake(15_000);

    // WebRTC channels never open -> attempt 1 fails at 3.5s (ICE restart), attempt 2 fails at 7.0s -> WS relay opens!
    await vi.advanceTimersByTimeAsync(7_100);

    const handshakeOk = await handshakePromise;
    expect(handshakeOk).toBe(true);
    expect(guest.localPlayerId).toBe(2);
    expect(guest.iceRoute).toBe('Relay (WS)');
    expect(host.getPrimaryIceRoute()).toBe('Relay (WS)');

    // Verify gameplay inputs flow Guest -> Host over WS relay binary frames
    const receivedInputs: Array<{ playerId: number; mask: number; tick: number }> = [];
    host.onPlayerInput = (playerId, mask, tick) => {
      receivedInputs.push({ playerId, mask, tick });
    };
    guest.sendInput(0b10101, 42, null, 0);
    expect(receivedInputs.length).toBeGreaterThanOrEqual(1);
    expect(receivedInputs[0]?.playerId).toBe(2);
    expect(receivedInputs[0]?.mask).toBe(0b10101);

    // Verify authoritative snapshots flow Host -> Guest over WS relay binary frames
    const receivedSnapshots: GameStateSnapshot[] = [];
    guest.onSnapshotDecoded = (snap) => {
      receivedSnapshots.push(snap);
    };
    const snapshot: GameStateSnapshot = {
      tick: 100,
      phase: MatchPhase.PLAYING,
      matchTimer: 120,
      redScore: 2,
      blueScore: 1,
      soundMask: 0,
      kickoffActive: false,
      isGoldenGoal: false,
      isNeutralKickoff: false,
      kickoffPossessingTeam: 'red',
      discs: [
        {
          id: 0,
          x: 100,
          y: 50,
          vx: 10,
          vy: -5,
          radius: 10,
          mass: 1,
          invMass: 1,
          damping: 0.99,
          bCoeff: 0.8,
          cGroup: 1,
          cMask: 1
        } as any
      ]
    };
    const snapBuf = BinaryProtocol.encodeSnapshot(snapshot);
    host.broadcastSnapshot(snapBuf, { forceImmediate: true });

    expect(receivedSnapshots).toHaveLength(1);
    expect(receivedSnapshots[0]?.tick).toBe(100);
    expect(receivedSnapshots[0]?.redScore).toBe(2);
    expect(receivedSnapshots[0]?.blueScore).toBe(1);

    guest.disconnect();
    host.destroy();
    guestSig.disconnect();
    hostSig.disconnect();
  });
});
