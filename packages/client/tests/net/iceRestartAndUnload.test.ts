import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  PeerConnection,
  getIceServers,
  setDynamicIceServers,
  parseIceUrls,
  DEFAULT_STUN_SERVERS
} from '../../src/net/PeerConnection';
import { SignalingClient } from '../../src/net/SignalingClient';
import { NetworkHost } from '../../src/net/NetworkHost';
import { getRuntimeIceServers } from '../../../server/src/signalingServer';

describe('ICE Servers Configuration & ExpressTURN', () => {
  it('returns default Google STUN servers when no env vars are defined', () => {
    setDynamicIceServers(null);
    const servers = getIceServers({});
    expect(servers).toHaveLength(1);
    expect(servers[0].urls).toEqual([
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302'
    ]);
  });

  it('returns default Google STUN servers and ignores static TURN env vars', () => {
    setDynamicIceServers(null);
    const servers = getIceServers();
    expect(servers).toHaveLength(1);
    expect(servers[0].urls).toEqual([
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302'
    ]);
  });

  it('parses comma-separated ICE URLs with trim and empty filtering', () => {
    expect(parseIceUrls(' stun:a.com , , stun:b.com ', DEFAULT_STUN_SERVERS)).toEqual([
      'stun:a.com',
      'stun:b.com'
    ]);
    expect(parseIceUrls('', DEFAULT_STUN_SERVERS)).toEqual(DEFAULT_STUN_SERVERS);
    expect(parseIceUrls(undefined, DEFAULT_STUN_SERVERS)).toEqual(DEFAULT_STUN_SERVERS);
  });

  it('prioritizes dynamic ICE servers from signaling over build-time env', () => {
    const customDynamic: RTCIceServer[] = [
      { urls: ['stun:dynamic.org:3478'] },
      { urls: ['turn:dynamic-relay.org:3478'], username: 'dyn-user', credential: 'dyn-pass' }
    ];
    setDynamicIceServers(customDynamic);
    expect(getIceServers()).toEqual(customDynamic);

    // Resetting dynamic servers returns to default config
    setDynamicIceServers(null);
    expect(getIceServers()[0].urls).toEqual(DEFAULT_STUN_SERVERS);
  });

  it('getRuntimeIceServers returns default STUN when no Metered credentials configured', async () => {
    const originalDomain = process.env.METERED_DOMAIN;
    const originalKey = process.env.METERED_API_KEY;

    delete process.env.METERED_DOMAIN;
    delete process.env.METERED_API_KEY;

    const runtimeServers = await getRuntimeIceServers();
    expect(runtimeServers).toHaveLength(1);
    expect(runtimeServers[0].urls).toEqual(DEFAULT_STUN_SERVERS);

    process.env.METERED_DOMAIN = originalDomain;
    process.env.METERED_API_KEY = originalKey;
  });
});

describe('SignalingClient status and reconnect', () => {
  it('reports isOpen() true only when connected and WebSocket is OPEN (1)', () => {
    const client = new SignalingClient('ws://localhost:9999');
    expect(client.isOpen()).toBe(false);

    (client as any).isConnected = true;
    (client as any).ws = { readyState: 1 };
    expect(client.isOpen()).toBe(true);

    (client as any).ws = { readyState: 3 }; // CLOSED
    expect(client.isOpen()).toBe(false);
  });

  it('triggers reconnect if not already open or connecting', async () => {
    const client = new SignalingClient('ws://localhost:9999');
    const connectSpy = vi.spyOn(client, 'connect').mockResolvedValue(undefined as any);

    client.reconnect();
    expect(connectSpy).toHaveBeenCalledTimes(1);

    // If already open, reconnect does not duplicate connect()
    (client as any).ws = { readyState: 1 };
    client.reconnect();
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });
});

describe('PeerConnection ICE Restart Debounce & Exponential Backoff', () => {
  let mockPc: any;
  let mockSignaling: any;

  beforeEach(() => {
    vi.useFakeTimers();

    mockPc = {
      remoteDescription: null,
      localDescription: null,
      iceConnectionState: 'connected',
      connectionState: 'connected',
      signalingState: 'stable',
      createDataChannel: vi.fn(() => ({
        label: 'game',
        readyState: 'open',
        send: vi.fn(),
        close: vi.fn()
      })),
      createOffer: vi.fn(async () => ({ type: 'offer', sdp: 'dummy-restart-offer' })),
      createAnswer: vi.fn(async () => ({ type: 'answer', sdp: 'dummy-answer' })),
      setLocalDescription: vi.fn(async (desc) => {
        mockPc.localDescription = desc;
      }),
      setRemoteDescription: vi.fn(async (desc) => {
        mockPc.remoteDescription = desc;
      }),
      addIceCandidate: vi.fn(async () => {}),
      restartIce: vi.fn(),
      close: vi.fn(),
      onicecandidate: null,
      oniceconnectionstatechange: null,
      onconnectionstatechange: null,
      ondatachannel: null
    };

    (globalThis as any).RTCPeerConnection = vi.fn(() => mockPc);
    (globalThis as any).RTCSessionDescription = vi.fn((desc) => desc);
    (globalThis as any).RTCIceCandidate = vi.fn((cand) => cand);

    mockSignaling = {
      isOpen: vi.fn(() => true),
      reconnect: vi.fn()
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('suppresses scheduleRecovery and ICE restarts if connection has never opened (hasEverConnected = false)', () => {
    const peer = new PeerConnection('peer_test', true, { signalingClient: mockSignaling });
    const onDisconnectedSpy = vi.fn();
    peer.onDisconnected = onDisconnectedSpy;
    expect(peer.hasEverConnected).toBe(false);

    mockPc.iceConnectionState = 'failed';
    mockPc.connectionState = 'failed';
    mockPc.oniceconnectionstatechange();
    mockPc.onconnectionstatechange();

    expect(peer.isRecoveryActive).toBe(false);
    expect(peer.currentRecoveryAttempts).toBe(0);
    expect(mockPc.restartIce).not.toHaveBeenCalled();
    expect(onDisconnectedSpy).toHaveBeenCalledTimes(1);
    expect(mockPc.close).toHaveBeenCalledTimes(1);
    expect(peer.linkState).toBe('closed');
  });

  it('fails fast and closes peer on initial connectionState failure when hasEverConnected is false', () => {
    const peer = new PeerConnection('peer_test_conn', true, { signalingClient: mockSignaling });
    const onDisconnectedSpy = vi.fn();
    peer.onDisconnected = onDisconnectedSpy;

    mockPc.connectionState = 'failed';
    mockPc.onconnectionstatechange();

    expect(peer.isRecoveryActive).toBe(false);
    expect(mockPc.restartIce).not.toHaveBeenCalled();
    expect(onDisconnectedSpy).toHaveBeenCalledTimes(1);
    expect(mockPc.close).toHaveBeenCalledTimes(1);
    expect(peer.linkState).toBe('closed');
  });

  it('applies 2000ms grace period on disconnected and aborts recovery if reconnected', () => {
    const peer = new PeerConnection('peer_test', true, { signalingClient: mockSignaling });
    (peer.reliableChannel as any)?.onopen?.();
    expect(peer.hasEverConnected).toBe(true);

    // Connection starts connected
    mockPc.iceConnectionState = 'connected';
    mockPc.connectionState = 'connected';
    mockPc.onconnectionstatechange();

    // Sudden disconnected state
    mockPc.iceConnectionState = 'disconnected';
    mockPc.connectionState = 'disconnected';
    mockPc.oniceconnectionstatechange();

    expect(peer.isRecoveryActive).toBe(false);
    expect(mockPc.restartIce).not.toHaveBeenCalled();

    // Advance 1000ms (< 2000ms grace period) and reconnect
    vi.advanceTimersByTime(1000);
    mockPc.iceConnectionState = 'connected';
    mockPc.connectionState = 'connected';
    mockPc.oniceconnectionstatechange();

    // Advance remaining time; recovery should not run
    vi.advanceTimersByTime(3000);
    expect(mockPc.restartIce).not.toHaveBeenCalled();
    expect(peer.currentRecoveryAttempts).toBe(0);
    expect(peer.isRecoveryActive).toBe(false);
  });

  it('debounces rapid cascading events and executes ICE restart with backoff', async () => {
    const peer = new PeerConnection('peer_test', true, { signalingClient: mockSignaling });
    (peer.reliableChannel as any)?.onopen?.();

    // Network fails
    mockPc.iceConnectionState = 'failed';
    mockPc.connectionState = 'failed';
    mockPc.oniceconnectionstatechange();

    // Simulate multiple cascading event fires in milliseconds
    mockPc.onconnectionstatechange();
    mockPc.oniceconnectionstatechange();
    mockPc.onconnectionstatechange();

    expect(peer.isRecoveryActive).toBe(true);
    expect(peer.currentRecoveryAttempts).toBe(1);
    // Should NOT have called restartIce synchronously (must wait delay)
    expect(mockPc.restartIce).not.toHaveBeenCalled();

    // Attempt 1 delay is 2000ms
    await vi.advanceTimersByTimeAsync(2000);
    expect(mockPc.restartIce).toHaveBeenCalledTimes(1);
    expect(mockPc.createOffer).toHaveBeenCalledWith({ iceRestart: true });

    // Negotiation window (4000ms) with no recovery -> triggers Attempt 2
    await vi.advanceTimersByTimeAsync(4000);
    expect(peer.currentRecoveryAttempts).toBe(2);

    // Attempt 2 delay is Math.min(2000 * 2^1, 6000) = 4000ms
    await vi.advanceTimersByTimeAsync(3999);
    expect(mockPc.restartIce).toHaveBeenCalledTimes(1); // not yet
    await vi.advanceTimersByTimeAsync(1);
    expect(mockPc.restartIce).toHaveBeenCalledTimes(2); // attempt 2 executed

    // Negotiation window (4000ms) -> triggers Attempt 3
    await vi.advanceTimersByTimeAsync(4000);
    expect(peer.currentRecoveryAttempts).toBe(3);

    // Attempt 3 delay is Math.min(2000 * 2^2, 6000) = 6000ms
    await vi.advanceTimersByTimeAsync(6000);
    expect(mockPc.restartIce).toHaveBeenCalledTimes(3);

    // Negotiation window (4000ms) expires with attempts exhausted (>= 3)
    const onDisconnectedSpy = vi.fn();
    peer.onDisconnected = onDisconnectedSpy;

    await vi.advanceTimersByTimeAsync(4000);
    expect(onDisconnectedSpy).toHaveBeenCalledTimes(1);
    expect(peer.linkState).toBe('failed');
  });

  it('checks signaling client readiness before executing ICE restart', async () => {
    mockSignaling.isOpen.mockReturnValue(false);
    const peer = new PeerConnection('peer_test', true, { signalingClient: mockSignaling });
    (peer.reliableChannel as any)?.onopen?.();

    mockPc.iceConnectionState = 'failed';
    mockPc.connectionState = 'failed';
    mockPc.oniceconnectionstatechange();

    // Advance attempt 1 delay
    await vi.advanceTimersByTimeAsync(2000);

    // Should NOT restart ICE because signaling is down; must call signalingClient.reconnect()
    expect(mockPc.restartIce).not.toHaveBeenCalled();
    expect(mockSignaling.reconnect).toHaveBeenCalledTimes(1);
  });
});

describe('NetworkHost join deduplication, peer cleanup, and signal serialization', () => {
  let createdPcs: any[];
  let listeners: Map<string, Set<(msg: any) => void>>;
  let mockSignaling: any;
  let resolveIceReady: (() => void) | null;

  beforeEach(() => {
    createdPcs = [];
    listeners = new Map();
    resolveIceReady = null;

    const makeMockPc = () => {
      const pc: any = {
        remoteDescription: null,
        localDescription: null,
        iceConnectionState: 'new',
        connectionState: 'new',
        signalingState: 'have-local-offer',
        createDataChannel: vi.fn((label: string) => ({
          label,
          readyState: 'connecting',
          send: vi.fn(),
          close: vi.fn(),
          onopen: null,
          onclose: null,
          onerror: null,
          onmessage: null
        })),
        createOffer: vi.fn(async () => ({ type: 'offer', sdp: 'host-offer' })),
        createAnswer: vi.fn(async () => ({ type: 'answer', sdp: 'host-answer' })),
        setLocalDescription: vi.fn(async (desc) => {
          pc.localDescription = desc;
        }),
        setRemoteDescription: vi.fn(async (desc) => {
          pc.remoteDescription = desc;
        }),
        addIceCandidate: vi.fn(async () => {}),
        restartIce: vi.fn(),
        close: vi.fn(),
        onicecandidate: null,
        oniceconnectionstatechange: null,
        onconnectionstatechange: null,
        ondatachannel: null
      };
      createdPcs.push(pc);
      return pc;
    };

    (globalThis as any).RTCPeerConnection = vi.fn(() => makeMockPc());
    (globalThis as any).RTCSessionDescription = vi.fn((desc) => desc);
    (globalThis as any).RTCIceCandidate = vi.fn((cand) => cand);

    mockSignaling = {
      peerId: 'host_1',
      isOpen: vi.fn(() => true),
      reconnect: vi.fn(),
      sendSignal: vi.fn(),
      sendRtcPingSignal: vi.fn(),
      send: vi.fn(),
      whenIceReady: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveIceReady = resolve;
          })
      ),
      on: vi.fn((event: string, cb: (msg: any) => void) => {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(cb);
      }),
      off: vi.fn((event: string, cb: (msg: any) => void) => {
        listeners.get(event)?.delete(cb);
      })
    };
  });

  const emitEvent = (event: string, payload: any) => {
    for (const cb of listeners.get(event) ?? []) {
      void cb(payload);
    }
  };

  it('deduplicates concurrent PEER_JOINED events across whenIceReady()', async () => {
    const host = new NetworkHost(mockSignaling as unknown as SignalingClient, 'Host');

    emitEvent('PEER_JOINED', { peerId: 'guest_1', nickname: 'Guest1' });
    emitEvent('PEER_JOINED', { peerId: 'guest_1', nickname: 'Guest1' });

    expect(createdPcs).toHaveLength(0);
    resolveIceReady?.();
    await vi.waitFor(() => expect((host as any).pendingPeerJoins.size).toBe(0));

    expect(createdPcs).toHaveLength(1);
    host.destroy();
  });

  it('aborts peer creation if destroy() is called while awaiting whenIceReady()', async () => {
    const host = new NetworkHost(mockSignaling as unknown as SignalingClient, 'Host');

    emitEvent('PEER_JOINED', { peerId: 'guest_2', nickname: 'Guest2' });
    host.destroy();

    resolveIceReady?.();
    await Promise.resolve();
    await Promise.resolve();

    expect(createdPcs).toHaveLength(0);
    expect((host as any).pendingPeerJoins.size).toBe(0);
  });

  it('closes overwritten failed peer before creating a replacement peer', async () => {
    mockSignaling.whenIceReady.mockResolvedValue(undefined);
    const host = new NetworkHost(mockSignaling as unknown as SignalingClient, 'Host');

    emitEvent('PEER_JOINED', { peerId: 'guest_3', nickname: 'Guest3' });
    await vi.waitFor(() => expect(createdPcs).toHaveLength(1));

    const firstPeer: PeerConnection = (host as any).peers.get('guest_3');
    const firstCloseSpy = vi.spyOn(firstPeer, 'close');
    firstPeer.linkState = 'failed';

    emitEvent('PEER_JOINED', { peerId: 'guest_3', nickname: 'Guest3' });
    await vi.waitFor(() => expect(createdPcs).toHaveLength(2));

    expect(firstCloseSpy).toHaveBeenCalledTimes(1);
    expect(createdPcs[0].close).toHaveBeenCalledTimes(1);
    expect((host as any).peers.get('guest_3')).not.toBe(firstPeer);
    host.destroy();
  });

  it('closes and removes peer when createOffer() rejects', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      mockSignaling.whenIceReady.mockResolvedValue(undefined);
      (globalThis as any).RTCPeerConnection = vi.fn(() => {
        const pc: any = {
          remoteDescription: null,
          localDescription: null,
          iceConnectionState: 'new',
          connectionState: 'new',
          signalingState: 'stable',
          createDataChannel: vi.fn((label: string) => ({
            label,
            readyState: 'connecting',
            send: vi.fn(),
            close: vi.fn(),
            onopen: null,
            onclose: null,
            onerror: null,
            onmessage: null
          })),
          createOffer: vi.fn(async () => {
            throw new Error('offer failed');
          }),
          setLocalDescription: vi.fn(),
          close: vi.fn(),
          onicecandidate: null,
          oniceconnectionstatechange: null,
          onconnectionstatechange: null,
          ondatachannel: null
        };
        createdPcs.push(pc);
        return pc;
      });

      const host = new NetworkHost(mockSignaling as unknown as SignalingClient, 'Host');
      emitEvent('PEER_JOINED', { peerId: 'guest_err', nickname: 'GuestErr' });

      await vi.waitFor(() => expect(createdPcs).toHaveLength(1));
      await vi.waitFor(() => expect(createdPcs[0].close).toHaveBeenCalledTimes(1));

      expect((host as any).peers.has('guest_err')).toBe(false);
      expect(warnSpy).toHaveBeenCalled();
      host.destroy();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('serializes incoming signals per peer and isolates signal errors', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      mockSignaling.whenIceReady.mockResolvedValue(undefined);
      const host = new NetworkHost(mockSignaling as unknown as SignalingClient, 'Host');

      emitEvent('PEER_JOINED', { peerId: 'guest_sig', nickname: 'GuestSig' });
      await vi.waitFor(() => expect(createdPcs).toHaveLength(1));

      const peer: PeerConnection = (host as any).peers.get('guest_sig');
      const order: string[] = [];
      let releaseFirst!: () => void;

      vi.spyOn(peer, 'handleSignal').mockImplementation(async (signal: any) => {
        if (signal.seq === 1) {
          order.push('start-1');
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
          order.push('end-1');
        } else if (signal.seq === 2) {
          order.push('fail-2');
          throw new Error('malformed signal');
        } else if (signal.seq === 3) {
          order.push('run-3');
        }
      });

      emitEvent('SIGNAL', { fromPeerId: 'guest_sig', data: { seq: 1 } });
      emitEvent('SIGNAL', { fromPeerId: 'guest_sig', data: { seq: 2 } });
      emitEvent('SIGNAL', { fromPeerId: 'guest_sig', data: { seq: 3 } });

      await vi.waitFor(() => expect(order).toEqual(['start-1']));
      releaseFirst();

      await vi.waitFor(() => expect(order).toEqual(['start-1', 'end-1', 'fail-2', 'run-3']));
      expect(warnSpy).toHaveBeenCalled();
      host.destroy();
    } finally {
      warnSpy.mockRestore();
    }
  });
});
