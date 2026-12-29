import { describe, it, expect, vi } from 'vitest';
import { SignalingClient } from '../../src/net/SignalingClient';

describe('SignalingClient leaveRoom Protocol', () => {
  it('sends leave_room message with roomId and peerId over WebSocket', () => {
    const client = new SignalingClient('ws://localhost:9999');
    const sendSpy = vi.fn();

    (client as any).ws = {
      readyState: 1, // WebSocket.OPEN
      send: sendSpy
    };
    (client as any).connected = true;

    client.leaveRoom('room-test-123');

    expect(sendSpy).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(sendSpy.mock.calls[0][0]);
    expect(payload.type).toBe('leave_room');
    expect(payload.roomId).toBe('room-test-123');
    expect(payload.peerId).toBe(client.peerId);
  });
});
