import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NetworkHost } from '../../src/net/NetworkHost.js';
import { SignalingClient } from '../../src/net/SignalingClient.js';

class MockWebSocket {
  public static instances: MockWebSocket[] = [];
  public static readonly CONNECTING = 0;
  public static readonly OPEN = 1;
  public static readonly CLOSING = 2;
  public static readonly CLOSED = 3;

  public readyState = MockWebSocket.CONNECTING;
  public sentMessages: Array<Record<string, any>> = [];
  public onopen: (() => void) | null = null;
  public onmessage: ((ev: { data: string }) => void) | null = null;
  public onclose: (() => void) | null = null;
  public onerror: (() => void) | null = null;

  constructor(public readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  public send(data: string): void {
    this.sentMessages.push(JSON.parse(data));
  }

  public close(): void {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }

  public simulateOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  public simulateMessage(payload: Record<string, unknown>): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

interface MockChannel {
  label: string;
  readyState: 'connecting' | 'open' | 'closed';
  binaryType: string;
  bufferedAmount: number;
  sent: Array<string | ArrayBuffer>;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((ev: { data: any }) => void) | null;
}

function createMockChannel(label: string): MockChannel {
  const ch: MockChannel = {
    label,
    readyState: 'connecting',
    binaryType: 'arraybuffer',
    bufferedAmount: 0,
    sent: [],
    send: vi.fn((data: any) => ch.sent.push(data)),
    close: vi.fn(() => {
      ch.readyState = 'closed';
    }),
    onopen: null,
    onclose: null,
    onmessage: null
  };
  return ch;
}

describe('NetworkHost Peer Profile Ownership & Server-Verified Identity', () => {
  const originalWebSocket = globalThis.WebSocket;
  const originalRTC = (globalThis as any).RTCPeerConnection;
  const originalSessionDesc = (globalThis as any).RTCSessionDescription;
  const originalIceCandidate = (globalThis as any).RTCIceCandidate;

  let mockPcList: any[] = [];
  let activeHost: NetworkHost | null = null;

  beforeEach(() => {
    MockWebSocket.instances = [];
    mockPcList = [];

    (globalThis as any).WebSocket = MockWebSocket;
    (globalThis as any).RTCSessionDescription = function (d: any) {
      return d;
    };
    (globalThis as any).RTCIceCandidate = function (c: any) {
      return c;
    };
    (globalThis as any).RTCPeerConnection = function () {
      const channels: Record<string, MockChannel> = {};
      const pc: any = {
        channels,
        remoteDescription: null,
        localDescription: null,
        iceConnectionState: 'new',
        connectionState: 'new',
        signalingState: 'stable',
        createDataChannel: vi.fn((label: string) => {
          const dc = createMockChannel(label);
          channels[label] = dc;
          return dc;
        }),
        createOffer: vi.fn(async () => ({ type: 'offer', sdp: 'mock-offer' })),
        createAnswer: vi.fn(async () => ({ type: 'answer', sdp: 'mock-answer' })),
        setLocalDescription: vi.fn(async (d: any) => {
          pc.localDescription = d;
        }),
        setRemoteDescription: vi.fn(async (d: any) => {
          pc.remoteDescription = d;
        }),
        addIceCandidate: vi.fn(async () => {}),
        close: vi.fn(() => {
          pc.connectionState = 'closed';
        }),
        onicecandidate: null,
        oniceconnectionstatechange: null,
        onconnectionstatechange: null,
        ondatachannel: null
      };
      mockPcList.push(pc);
      return pc;
    };
  });

  afterEach(() => {
    activeHost?.destroy();
    activeHost = null;
    vi.restoreAllMocks();
    (globalThis as any).WebSocket = originalWebSocket;
    (globalThis as any).RTCPeerConnection = originalRTC;
    (globalThis as any).RTCSessionDescription = originalSessionDesc;
    (globalThis as any).RTCIceCandidate = originalIceCandidate;
  });

  async function setupHostAndPeers(
    peers: Array<{
      peerId: string;
      nickname: string;
      userId?: string;
      isGuest?: boolean;
    }>
  ) {
    const sig = new SignalingClient('ws://localhost:8080', false);
    const connectPromise = sig.ensureConnected();
    const ws = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
    ws.simulateOpen();
    ws.simulateMessage({ type: 'WELCOME', peerId: 'host-peer', iceServers: [] });
    await connectPromise;

    const host = new NetworkHost(sig, 'HostAdmin', {
      peerId: 'host-peer',
      userId: 'host-verified-uid',
      isGuest: false,
      elo: 1500
    });
    activeHost = host;

    const connected: Array<{ peerId: string; playerId: number; pc: any }> = [];
    for (const spec of peers) {
      const expectedCount = mockPcList.length + 1;
      const joinMsg: Record<string, unknown> = {
        type: 'PEER_JOINED',
        peerId: spec.peerId,
        nickname: spec.nickname
      };
      if (spec.userId !== undefined) joinMsg.userId = spec.userId;
      if (spec.isGuest !== undefined) joinMsg.isGuest = spec.isGuest;
      ws.simulateMessage(joinMsg);

      await vi.waitFor(() => expect(mockPcList.length).toBe(expectedCount));
      const pc = mockPcList[mockPcList.length - 1]!;
      pc.channels.game.readyState = 'open';
      pc.channels.reliable.readyState = 'open';
      pc.iceConnectionState = 'connected';
      pc.oniceconnectionstatechange?.();

      const player = host.getPlayers().find((p) => p.peerId === spec.peerId)!;
      connected.push({ peerId: spec.peerId, playerId: player.id, pc });
    }

    return { host, connected };
  }

  it('blocks cross-player UPDATE_PLAYER_PROFILE targeting Host (id=1) or another peer, and ignores forged userId/isGuest/elo in SET_PROFILE and CLIENT_HELLO', async () => {
    const { host, connected } = await setupHostAndPeers([
      { peerId: 'peer-2', nickname: 'PeerTwo', userId: 'verified-peer-2', isGuest: false },
      { peerId: 'peer-3', nickname: 'PeerThree', userId: 'verified-peer-3', isGuest: false }
    ]);

    const [peer2, peer3] = connected;
    expect(peer2.playerId).toBe(2);
    expect(peer3.playerId).toBe(3);

    // Peer 2 (non-host) sends cross-player profile overwrite targeting Host (id=1)
    peer2.pc.channels.reliable.onmessage?.({
      data: JSON.stringify({
        type: 'UPDATE_PLAYER_PROFILE',
        playerId: 1,
        nickname: 'CANARY_OVERWRITTEN_HOST',
        userId: 'CANARY_SPOOFED_HOST_UID',
        isGuest: true,
        elo: 9999
      })
    });

    // Peer 2 attempts to overwrite Peer 3 (id=3)
    peer2.pc.channels.reliable.onmessage?.({
      data: JSON.stringify({
        type: 'UPDATE_PLAYER_PROFILE',
        playerId: 3,
        nickname: 'CANARY_OVERWRITTEN_PEER3',
        userId: 'CANARY_SPOOFED_PEER3_UID',
        elo: 8888
      })
    });

    // Peer 2 sends forged identity and ELO via SET_PROFILE
    peer2.pc.channels.reliable.onmessage?.({
      data: JSON.stringify({
        type: 'SET_PROFILE',
        nickname: 'PeerTwo',
        userId: 'CANARY_FORGED_PEER_UID',
        isGuest: true,
        elo: 1
      })
    });

    // Peer 2 sends forged identity and ELO via CLIENT_HELLO
    peer2.pc.channels.reliable.onmessage?.({
      data: JSON.stringify({
        type: 'CLIENT_HELLO',
        nickname: 'PeerTwoHello',
        userId: 'CANARY_FORGED_HELLO_UID',
        isGuest: true,
        elo: 42
      })
    });

    // Peer 2 sends forged identity and ELO via own UPDATE_PLAYER_PROFILE
    peer2.pc.channels.reliable.onmessage?.({
      data: JSON.stringify({
        type: 'UPDATE_PLAYER_PROFILE',
        playerId: 2,
        nickname: 'PeerTwoSelf',
        userId: 'CANARY_FORGED_SELF_UID',
        isGuest: true,
        elo: 7777
      })
    });

    const hostPlayer = host.getPlayers().find((p) => p.id === 1)!;
    const p2 = host.getPlayers().find((p) => p.id === 2)!;
    const p3 = host.getPlayers().find((p) => p.id === 3)!;

    // Host profile completely unchanged
    expect(hostPlayer.nickname).toBe('HostAdmin');
    expect(hostPlayer.userId).toBe('host-verified-uid');
    expect(hostPlayer.isGuest).toBe(false);
    expect(hostPlayer.elo).toBe(1500);

    // Peer 3 profile completely unchanged
    expect(p3.nickname).toBe('PeerThree');
    expect(p3.userId).toBe('verified-peer-3');
    expect(p3.isGuest).toBe(false);
    expect(p3.elo).toBeUndefined();

    // Peer 2 cosmetic nickname updated, but privileged identity & ELO stayed server-verified/unchanged and peer was NOT disconnected
    expect(p2.nickname).toBe('PeerTwoSelf');
    expect(p2.userId).toBe('verified-peer-2');
    expect(p2.isGuest).toBe(false);
    expect(p2.elo).toBeUndefined();
    expect(peer2.pc.close).not.toHaveBeenCalled();
  });

  it('defaults guest peers to isGuest=true and userId=null when PEER_JOINED omits userId and prevents forging verified status', async () => {
    const { host, connected } = await setupHostAndPeers([
      { peerId: 'peer-guest', nickname: 'inv_GuestOne' }
    ]);

    const [guestPeer] = connected;
    let guestPlayer = host.getPlayers().find((p) => p.id === guestPeer.playerId)!;
    expect(guestPlayer.userId).toBeNull();
    expect(guestPlayer.isGuest).toBe(true);

    // Guest tries to promote themselves to a verified account via SET_PROFILE and UPDATE_PLAYER_PROFILE
    guestPeer.pc.channels.reliable.onmessage?.({
      data: JSON.stringify({
        type: 'SET_PROFILE',
        nickname: 'FakeVerified',
        userId: 'stolen-victim-uuid',
        isGuest: false,
        elo: 2500
      })
    });
    guestPeer.pc.channels.reliable.onmessage?.({
      data: JSON.stringify({
        type: 'UPDATE_PLAYER_PROFILE',
        userId: 'stolen-victim-uuid',
        isGuest: false,
        elo: 2500
      })
    });

    guestPlayer = host.getPlayers().find((p) => p.id === guestPeer.playerId)!;
    expect(guestPlayer.userId).toBeNull();
    expect(guestPlayer.isGuest).toBe(true);
    expect(guestPlayer.elo).toBeUndefined();
    expect(guestPeer.pc.close).not.toHaveBeenCalled();
  });

  it('preserves legitimate cosmetic self-updates and host-local updateHostProfile', async () => {
    const { host, connected } = await setupHostAndPeers([
      { peerId: 'peer-cosmetic', nickname: 'Striker', userId: 'uid-striker', isGuest: false }
    ]);
    const [peer] = connected;

    const customKit = { primary: '#ff0000', secondary: '#ffffff' };
    peer.pc.channels.reliable.onmessage?.({
      data: JSON.stringify({
        type: 'UPDATE_PLAYER_PROFILE',
        playerId: peer.playerId,
        nickname: 'StrikerPro',
        avatar: '⚡',
        avatarType: 'emoji',
        number: 9,
        kit: customKit,
        localKit: customKit,
        visitorKit: { primary: '#0000ff', secondary: '#ffffff' }
      })
    });

    const updatedPeer = host.getPlayers().find((p) => p.id === peer.playerId)!;
    expect(updatedPeer.nickname).toBe('StrikerPro');
    expect(updatedPeer.avatar).toBe('⚡');
    expect(updatedPeer.avatarType).toBe('emoji');
    expect(updatedPeer.number).toBe(9);
    expect(updatedPeer.kit).toEqual(customKit);
    expect(updatedPeer.localKit).toEqual(customKit);
    expect(updatedPeer.visitorKit).toEqual({ primary: '#0000ff', secondary: '#ffffff' });

    host.updateHostProfile({
      nickname: 'HostUpdated',
      avatar: '👑',
      avatarType: 'emoji',
      number: 7,
      elo: 1620
    });
    const updatedHost = host.getPlayers().find((p) => p.id === 1)!;
    expect(updatedHost.nickname).toBe('HostUpdated');
    expect(updatedHost.avatar).toBe('👑');
    expect(updatedHost.number).toBe(7);
    expect(updatedHost.elo).toBe(1620);
  });
});
