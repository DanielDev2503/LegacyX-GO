import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PeerConnection } from '../../src/net/PeerConnection';

describe('PeerConnection ICE Candidate Queue and DataChannel', () => {
  let mockPc: any;
  let mockDataChannel: any;

  beforeEach(() => {
    mockDataChannel = {
      label: 'game',
      readyState: 'open',
      binaryType: '',
      send: vi.fn(),
      close: vi.fn(),
      onopen: null,
      onclose: null,
      onmessage: null
    };

    mockPc = {
      remoteDescription: null,
      localDescription: null,
      iceConnectionState: 'new',
      connectionState: 'new',
      createDataChannel: vi.fn((label: string) => {
        const dc = {
          label,
          readyState: 'open',
          binaryType: '',
          send: vi.fn(),
          close: vi.fn(),
          onopen: null,
          onclose: null,
          onmessage: null
        };
        if (label === 'game') mockDataChannel = dc;
        return dc;
      }),
      createOffer: vi.fn(async () => ({ type: 'offer', sdp: 'dummy-offer-sdp' })),
      createAnswer: vi.fn(async () => ({ type: 'answer', sdp: 'dummy-answer-sdp' })),
      setLocalDescription: vi.fn(async (desc) => {
        mockPc.localDescription = desc;
      }),
      setRemoteDescription: vi.fn(async (desc) => {
        mockPc.remoteDescription = desc;
      }),
      addIceCandidate: vi.fn(async () => {}),
      close: vi.fn(),
      onicecandidate: null,
      oniceconnectionstatechange: null,
      onconnectionstatechange: null,
      ondatachannel: null
    };

    (globalThis as any).RTCPeerConnection = vi.fn(() => mockPc);
    (globalThis as any).RTCSessionDescription = vi.fn((desc) => desc);
    (globalThis as any).RTCIceCandidate = vi.fn((cand) => cand);
  });

  it('queues remote candidates if remoteDescription is not yet set', async () => {
    const peer = new PeerConnection('peer_guest', false);

    const candidate1 = { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 };
    const candidate2 = { candidate: 'candidate:2', sdpMid: '0', sdpMLineIndex: 0 };

    // Received before remoteDescription
    await peer.handleRemoteCandidate(candidate1);
    await peer.handleRemoteCandidate(candidate2);

    expect(mockPc.addIceCandidate).not.toHaveBeenCalled();

    // Now offer arrives and is handled
    await peer.handleOffer({ type: 'offer', sdp: 'dummy-offer-sdp' });

    // Both candidates must have been flushed and added
    expect(mockPc.addIceCandidate).toHaveBeenCalledTimes(2);
    expect(mockPc.addIceCandidate).toHaveBeenNthCalledWith(1, candidate1);
    expect(mockPc.addIceCandidate).toHaveBeenNthCalledWith(2, candidate2);
  });

  it('adds candidate directly if remoteDescription is already set', async () => {
    const peer = new PeerConnection('peer_guest', false);

    await peer.handleOffer({ type: 'offer', sdp: 'dummy-offer-sdp' });

    const candidate = { candidate: 'candidate:live', sdpMid: '0', sdpMLineIndex: 0 };
    await peer.handleRemoteCandidate(candidate);

    expect(mockPc.addIceCandidate).toHaveBeenCalledWith(candidate);
  });

  it('initiator creates dataChannel with label "game" and unordered non-retransmit config', () => {
    const peer = new PeerConnection('peer_client', true);

    expect(mockPc.createDataChannel).toHaveBeenCalledWith('game', {
      ordered: false,
      maxRetransmits: 0
    });
    expect(peer.dataChannel).toBe(mockDataChannel);
  });

  it('guest sets up dataChannel received via ondatachannel', () => {
    const peer = new PeerConnection('peer_host', false);

    expect(mockPc.createDataChannel).not.toHaveBeenCalled();
    expect(mockPc.ondatachannel).toBeDefined();

    mockPc.ondatachannel({ channel: mockDataChannel });
    expect(peer.dataChannel).toBe(mockDataChannel);
  });

  it('dispatches string messages to onReliableMessage and ArrayBuffer to onUnreliableMessage', () => {
    const peer = new PeerConnection('peer_test', true);
    const reliableSpy = vi.fn();
    const unreliableSpy = vi.fn();

    peer.onReliableMessage = reliableSpy;
    peer.onUnreliableMessage = unreliableSpy;

    // String message
    mockDataChannel.onmessage({ data: '{"type":"CLIENT_HELLO"}' });
    expect(reliableSpy).toHaveBeenCalledWith('{"type":"CLIENT_HELLO"}');
    expect(unreliableSpy).not.toHaveBeenCalled();

    // Binary message
    const buffer = new Uint8Array([1, 2, 3, 4]).buffer;
    mockDataChannel.onmessage({ data: buffer });
    expect(unreliableSpy).toHaveBeenCalledWith(buffer);
  });

  it('flushes pending candidates upon receiving answer in handleAnswer', async () => {
    const peer = new PeerConnection('peer_guest', true);
    mockPc.signalingState = 'have-local-offer';

    const candidate = { candidate: 'candidate:answer-cand', sdpMid: '0', sdpMLineIndex: 0 };
    await peer.handleCandidate(candidate);

    expect(mockPc.addIceCandidate).not.toHaveBeenCalled();

    await peer.handleAnswer({ type: 'answer', sdp: 'dummy-answer-sdp' });

    expect(mockPc.addIceCandidate).toHaveBeenCalledWith(candidate);
  });

  it('marks hasEverConnected true strictly when reliableChannel emits onopen', () => {
    const peer = new PeerConnection('peer_guest', true);
    expect(peer.hasEverConnected).toBe(false);

    // Opening unreliable game channel does not set hasEverConnected
    (peer.unreliableChannel as any)?.onopen?.();
    expect(peer.hasEverConnected).toBe(false);

    // Opening reliable channel sets hasEverConnected to true
    (peer.reliableChannel as any)?.onopen?.();
    expect(peer.hasEverConnected).toBe(true);
  });

  it('fires onDisconnected once on unexpected DataChannel close even if both channels close', () => {
    const peer = new PeerConnection('peer_guest', true);
    const onDisconnectedSpy = vi.fn();
    peer.onDisconnected = onDisconnectedSpy;

    (peer.reliableChannel as any)?.onclose?.();
    (peer.unreliableChannel as any)?.onclose?.();

    expect(onDisconnectedSpy).toHaveBeenCalledTimes(1);
  });

  it('fires onDisconnected once on unexpected DataChannel error and suppresses duplicate onclose', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const peer = new PeerConnection('peer_guest', true);
      const onDisconnectedSpy = vi.fn();
      peer.onDisconnected = onDisconnectedSpy;

      (peer.unreliableChannel as any)?.onerror?.(new Event('error'));
      (peer.unreliableChannel as any)?.onclose?.();
      (peer.reliableChannel as any)?.onerror?.(new Event('error'));
      (peer.reliableChannel as any)?.onclose?.();

      expect(onDisconnectedSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('suppresses onDisconnected and clears channel callbacks during intentional close()', () => {
    const peer = new PeerConnection('peer_guest', true);
    const onDisconnectedSpy = vi.fn();
    peer.onDisconnected = onDisconnectedSpy;

    const reliable = peer.reliableChannel as any;
    const unreliable = peer.unreliableChannel as any;

    reliable.close.mockImplementation(() => {
      reliable.onclose?.();
    });
    unreliable.close.mockImplementation(() => {
      unreliable.onclose?.();
    });
    mockPc.close.mockImplementation(() => {
      mockPc.iceConnectionState = 'closed';
      mockPc.connectionState = 'closed';
      mockPc.oniceconnectionstatechange?.();
      mockPc.onconnectionstatechange?.();
    });

    peer.close();

    expect(reliable.onopen).toBeNull();
    expect(reliable.onclose).toBeNull();
    expect(reliable.onerror).toBeNull();
    expect(reliable.onmessage).toBeNull();
    expect(unreliable.onopen).toBeNull();
    expect(unreliable.onclose).toBeNull();
    expect(unreliable.onerror).toBeNull();
    expect(unreliable.onmessage).toBeNull();
    expect(onDisconnectedSpy).not.toHaveBeenCalled();
    expect(mockPc.close).toHaveBeenCalledTimes(1);
    expect(peer.linkState).toBe('closed');
  });
});
