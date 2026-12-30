import { WebSocket } from 'ws';
import {
  BinaryProtocol,
  decodeRelayBinaryFrame,
  encodeRelayBinaryFrame,
  type ServerSignalMessage
} from '@legacyx/core';
import type { RoomRegistry, Room } from '../rooms/RoomRegistry.js';

export const DEFAULT_RELAY_MAX_BYTES_PER_SEC_PER_PEER = 128 * 1024; // 128 KB/s
export const DEFAULT_RELAY_SNAPSHOT_MIN_INTERVAL_MS = 25; // <= 40 Hz snapshots
export const DEFAULT_RELAY_SOFT_BUFFERED_AMOUNT_BYTES = 32 * 1024; // 32 KB strict cap for snapshots
const RELAY_WINDOW_MS = 1000;
const RELAY_MAX_RELIABLE_JSON_BYTES = 32 * 1024;

export interface WsRelayRouterOptions {
  registry: RoomRegistry;
  peerSockets: Map<string, WebSocket>;
  sendSignal: (ws: WebSocket, data: ServerSignalMessage, opts?: { droppable?: boolean }) => boolean;
  relayMaxBytesPerSecPerPeer?: number;
  relaySnapshotMinIntervalMs?: number;
  relaySoftBufferedAmountBytes?: number;
}

interface PeerBandwidthWindow {
  windowStartMs: number;
  bytesUsed: number;
}

export interface WsRelayRouter {
  handleJsonRelayMessage: (
    senderPeerId: string,
    msg: {
      type: 'RELAY_OPEN' | 'RELAY_ACK' | 'RELAY_CLOSE' | 'RELAY_RELIABLE' | 'RELAY_UNRELIABLE';
      roomId?: string;
      targetPeerId?: string;
      data?: unknown;
    }
  ) => boolean;
  handleBinaryRelayFrame: (senderPeerId: string, raw: Buffer | Uint8Array) => boolean;
  cleanupPeer: (peerId: string) => void;
}

export function createWsRelayRouter(options: WsRelayRouterOptions): WsRelayRouter {
  const { registry, peerSockets, sendSignal } = options;
  const maxBytesPerSec =
    typeof options.relayMaxBytesPerSecPerPeer === 'number' && options.relayMaxBytesPerSecPerPeer > 0
      ? Math.floor(options.relayMaxBytesPerSecPerPeer)
      : DEFAULT_RELAY_MAX_BYTES_PER_SEC_PER_PEER;
  const snapshotMinIntervalMs =
    typeof options.relaySnapshotMinIntervalMs === 'number' &&
    options.relaySnapshotMinIntervalMs >= 0
      ? Math.floor(options.relaySnapshotMinIntervalMs)
      : DEFAULT_RELAY_SNAPSHOT_MIN_INTERVAL_MS;
  const softBufferedBytes =
    typeof options.relaySoftBufferedAmountBytes === 'number' &&
    options.relaySoftBufferedAmountBytes > 0
      ? Math.floor(options.relaySoftBufferedAmountBytes)
      : DEFAULT_RELAY_SOFT_BUFFERED_AMOUNT_BYTES;

  const senderBandwidth = new Map<string, PeerBandwidthWindow>();
  const lastSnapshotToTarget = new Map<string, number>();

  function validateRoomMembership(
    senderPeerId: string,
    targetPeerId: string,
    requestedRoomId?: string
  ): { room: Room; targetSocket: WebSocket } | null {
    if (!senderPeerId || !targetPeerId || senderPeerId === targetPeerId) {
      return null;
    }
    const senderRoom = registry.getRoomOfPeer(senderPeerId);
    const targetRoom = registry.getRoomOfPeer(targetPeerId);
    if (!senderRoom || !targetRoom || senderRoom.id !== targetRoom.id) {
      return null;
    }
    if (requestedRoomId && requestedRoomId.trim() && requestedRoomId.trim() !== senderRoom.id) {
      return null;
    }
    // Only allow host <-> guest relay within the same active room
    const senderIsHost = senderRoom.hostPeerId === senderPeerId;
    const targetIsHost = senderRoom.hostPeerId === targetPeerId;
    const validPair =
      (senderIsHost && senderRoom.guests.has(targetPeerId)) ||
      (targetIsHost && senderRoom.guests.has(senderPeerId));
    if (!validPair) {
      return null;
    }
    if (
      registry.isBannedFromRoom(senderRoom.id, senderPeerId) ||
      registry.isBannedFromRoom(senderRoom.id, targetPeerId)
    ) {
      return null;
    }
    const targetSocket = peerSockets.get(targetPeerId);
    if (!targetSocket || targetSocket.readyState !== WebSocket.OPEN) {
      return null;
    }
    return { room: senderRoom, targetSocket };
  }

  function tryConsumeBandwidth(senderPeerId: string, byteLength: number, now: number): boolean {
    let win = senderBandwidth.get(senderPeerId);
    if (!win || now - win.windowStartMs >= RELAY_WINDOW_MS) {
      win = { windowStartMs: now, bytesUsed: 0 };
      senderBandwidth.set(senderPeerId, win);
    }
    if (win.bytesUsed + byteLength > maxBytesPerSec) {
      return false;
    }
    win.bytesUsed += byteLength;
    return true;
  }

  function handleJsonRelayMessage(
    senderPeerId: string,
    msg: {
      type: 'RELAY_OPEN' | 'RELAY_ACK' | 'RELAY_CLOSE' | 'RELAY_RELIABLE' | 'RELAY_UNRELIABLE';
      roomId?: string;
      targetPeerId?: string;
      data?: unknown;
    }
  ): boolean {
    const targetPeerId = typeof msg.targetPeerId === 'string' ? msg.targetPeerId.trim() : '';
    const validated = validateRoomMembership(senderPeerId, targetPeerId, msg.roomId);
    if (!validated) {
      return false;
    }
    const { room, targetSocket } = validated;

    if (msg.type === 'RELAY_OPEN' || msg.type === 'RELAY_ACK' || msg.type === 'RELAY_CLOSE') {
      return sendSignal(targetSocket, {
        type: msg.type,
        roomId: room.id,
        fromPeerId: senderPeerId,
        targetPeerId
      });
    }

    const now = Date.now();
    if (msg.type === 'RELAY_UNRELIABLE') {
      const text = typeof msg.data === 'string' ? msg.data : JSON.stringify(msg.data ?? '');
      const byteLen = Buffer.byteLength(text, 'utf8');
      if (byteLen > RELAY_MAX_RELIABLE_JSON_BYTES) return false;
      if ((targetSocket.bufferedAmount ?? 0) >= softBufferedBytes) return false;
      if (!tryConsumeBandwidth(senderPeerId, byteLen, now)) return false;
      return sendSignal(
        targetSocket,
        {
          type: 'RELAY_UNRELIABLE',
          roomId: room.id,
          fromPeerId: senderPeerId,
          targetPeerId,
          data: text
        },
        { droppable: true }
      );
    }

    // RELAY_RELIABLE
    const serialized = JSON.stringify(msg.data ?? null);
    const byteLen = Buffer.byteLength(serialized, 'utf8');
    if (byteLen > RELAY_MAX_RELIABLE_JSON_BYTES) return false;
    if (!tryConsumeBandwidth(senderPeerId, byteLen, now)) return false;
    return sendSignal(targetSocket, {
      type: 'RELAY_RELIABLE',
      roomId: room.id,
      fromPeerId: senderPeerId,
      targetPeerId,
      data: msg.data
    });
  }

  function handleBinaryRelayFrame(senderPeerId: string, raw: Buffer | Uint8Array): boolean {
    const decoded = decodeRelayBinaryFrame(raw);
    if (!decoded) return false;
    const { peerId: targetPeerId, payload } = decoded;
    const validated = validateRoomMembership(senderPeerId, targetPeerId);
    if (!validated) return false;

    const { targetSocket } = validated;
    const now = Date.now();
    const packetType = BinaryProtocol.peekPacketType(payload);
    const isSnapshot = packetType === BinaryProtocol.PKT_SNAPSHOT;

    if (isSnapshot) {
      // Drop snapshots early under backpressure so relayed traffic never starves signaling or grows memory
      if ((targetSocket.bufferedAmount ?? 0) >= softBufferedBytes) {
        return false;
      }
      const pairKey = `${senderPeerId}->${targetPeerId}`;
      const lastSentAt = lastSnapshotToTarget.get(pairKey) ?? 0;
      if (snapshotMinIntervalMs > 0 && now - lastSentAt < snapshotMinIntervalMs) {
        return false;
      }
      if (!tryConsumeBandwidth(senderPeerId, payload.byteLength, now)) {
        return false;
      }
      lastSnapshotToTarget.set(pairKey, now);
    } else {
      if ((targetSocket.bufferedAmount ?? 0) >= softBufferedBytes * 2) {
        return false;
      }
      if (!tryConsumeBandwidth(senderPeerId, payload.byteLength, now)) {
        return false;
      }
    }

    const outbound = encodeRelayBinaryFrame(senderPeerId, payload);
    try {
      targetSocket.send(outbound, { binary: true });
      return true;
    } catch {
      return false;
    }
  }

  function cleanupPeer(peerId: string): void {
    senderBandwidth.delete(peerId);
    for (const key of [...lastSnapshotToTarget.keys()]) {
      if (key.startsWith(`${peerId}->`) || key.endsWith(`->${peerId}`)) {
        lastSnapshotToTarget.delete(key);
      }
    }
  }

  return {
    handleJsonRelayMessage,
    handleBinaryRelayFrame,
    cleanupPeer
  };
}
