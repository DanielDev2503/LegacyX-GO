import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SignalingClient } from '../../src/net/SignalingClient.js';
import { NetworkHost } from '../../src/net/NetworkHost.js';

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
  public onclose: ((ev?: any) => void) | null = null;
  public onerror: (() => void) | null = null;

  constructor(public readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  public send(data: string): void {
    this.sentMessages.push(JSON.parse(data));
  }

  public close(): void {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({});
  }

  public simulateOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  public simulateMessage(payload: Record<string, unknown>): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

describe('SignalingClient — Server-Assigned WELCOME Peer ID Adoption', () => {
  const originalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
    (globalThis as any).WebSocket = MockWebSocket;
  });

  afterEach(() => {
    (globalThis as any).WebSocket = originalWebSocket;
    vi.restoreAllMocks();
  });

  it('adopts msg.peerId on WELCOME and uses it for subsequent signaling and WebRTC frames', async () => {
    const client = new SignalingClient('ws://localhost:8080', false);
    const initialLocalPeerId = client.peerId;
    expect(initialLocalPeerId).toMatch(/^peer_/);

    const connectPromise = client.connect();
    const ws = MockWebSocket.instances[0]!;
    ws.simulateOpen();
    await connectPromise;

    ws.sentMessages.length = 0;

    ws.simulateMessage({
      type: 'WELCOME',
      peerId: 'srv12345',
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });

    expect(client.peerId).toBe('srv12345');

    client.createRoom('Arena', 'mediano', 6);
    client.sendSignal('remote99', { type: 'offer', sdp: 'v=0' });

    expect(ws.sentMessages).toHaveLength(2);
    expect(ws.sentMessages[0]!.type).toBe('CREATE_ROOM');
    expect(ws.sentMessages[0]!.peerId).toBe('srv12345');
    expect(ws.sentMessages[1]!.type).toBe('SIGNAL');
    expect(ws.sentMessages[1]!.peerId).toBe('srv12345');
    expect(ws.sentMessages[1]!.targetPeerId).toBe('remote99');

    client.disconnect();
  });

  it('updates NetworkHost host player peerId when WELCOME provides a server-assigned peerId', async () => {
    const client = new SignalingClient('ws://localhost:8080', false);
    const host = new NetworkHost(client, 'HostNick');

    const connectPromise = client.connect();
    const ws = MockWebSocket.instances[0]!;
    ws.simulateOpen();
    await connectPromise;

    ws.simulateMessage({
      type: 'WELCOME',
      peerId: 'host9999',
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });

    expect(client.peerId).toBe('host9999');
    expect(host.getPlayers()[0]?.peerId).toBe('host9999');

    host.destroy();
    client.disconnect();
  });
});
