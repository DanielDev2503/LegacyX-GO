/**
 * Binary framing and JSON signaling types for the WebSocket relay fallback transport.
 * Isomorphic (no DOM/Node dependencies) so both @legacyx/client and @legacyx/server share it.
 */

export const RELAY_BINARY_MAGIC_0 = 0x52; // 'R'
export const RELAY_BINARY_MAGIC_1 = 0x4c; // 'L'
export const RELAY_BINARY_HEADER_MIN_BYTES = 3;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export type RelayClientSignalMessage<Base extends object = Record<string, never>> =
  | (Base & {
      type: 'RELAY_OPEN';
      roomId?: string;
      targetPeerId: string;
    })
  | (Base & {
      type: 'RELAY_ACK';
      roomId?: string;
      targetPeerId: string;
    })
  | (Base & {
      type: 'RELAY_CLOSE';
      roomId?: string;
      targetPeerId: string;
    })
  | (Base & {
      type: 'RELAY_RELIABLE';
      roomId?: string;
      targetPeerId: string;
      data: unknown;
    })
  | (Base & {
      type: 'RELAY_UNRELIABLE';
      roomId?: string;
      targetPeerId: string;
      data: string;
    });

export type RelayServerSignalMessage =
  | {
      type: 'RELAY_OPEN';
      roomId: string;
      fromPeerId: string;
      targetPeerId: string;
    }
  | {
      type: 'RELAY_ACK';
      roomId: string;
      fromPeerId: string;
      targetPeerId: string;
    }
  | {
      type: 'RELAY_CLOSE';
      roomId: string;
      fromPeerId: string;
      targetPeerId: string;
    }
  | {
      type: 'RELAY_RELIABLE';
      roomId: string;
      fromPeerId: string;
      targetPeerId: string;
      data: unknown;
    }
  | {
      type: 'RELAY_UNRELIABLE';
      roomId: string;
      fromPeerId: string;
      targetPeerId: string;
      data: string;
    };

export const RELAY_CLIENT_SIGNAL_TYPES = [
  'RELAY_OPEN',
  'RELAY_ACK',
  'RELAY_CLOSE',
  'RELAY_RELIABLE',
  'RELAY_UNRELIABLE'
] as const;

export function isRelayBinaryFrame(data: ArrayBuffer | Uint8Array): boolean {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  return (
    bytes.byteLength >= RELAY_BINARY_HEADER_MIN_BYTES &&
    bytes[0] === RELAY_BINARY_MAGIC_0 &&
    bytes[1] === RELAY_BINARY_MAGIC_1
  );
}

/**
 * Encodes a binary relay frame:
 * [0x52, 0x4C, peerIdByteLen (u8), ...peerIdUtf8Bytes, ...payloadBytes]
 */
export function encodeRelayBinaryFrame(
  peerId: string,
  payload: ArrayBuffer | Uint8Array
): Uint8Array {
  const peerBytes = textEncoder.encode(peerId);
  if (peerBytes.byteLength === 0 || peerBytes.byteLength > 255) {
    throw new Error(`Invalid relay peerId length: ${peerBytes.byteLength}`);
  }
  const payloadBytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
  const out = new Uint8Array(
    RELAY_BINARY_HEADER_MIN_BYTES + peerBytes.byteLength + payloadBytes.byteLength
  );
  out[0] = RELAY_BINARY_MAGIC_0;
  out[1] = RELAY_BINARY_MAGIC_1;
  out[2] = peerBytes.byteLength;
  out.set(peerBytes, RELAY_BINARY_HEADER_MIN_BYTES);
  out.set(payloadBytes, RELAY_BINARY_HEADER_MIN_BYTES + peerBytes.byteLength);
  return out;
}

/**
 * Decodes a binary relay frame into `{ peerId, payload }`, or `null` if invalid.
 */
export function decodeRelayBinaryFrame(
  data: ArrayBuffer | Uint8Array
): { peerId: string; payload: ArrayBuffer } | null {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (!isRelayBinaryFrame(bytes)) return null;
  const peerLen = bytes[2]!;
  const payloadOffset = RELAY_BINARY_HEADER_MIN_BYTES + peerLen;
  if (peerLen === 0 || bytes.byteLength <= payloadOffset) return null;
  const peerId = textDecoder.decode(bytes.subarray(RELAY_BINARY_HEADER_MIN_BYTES, payloadOffset));
  if (!peerId) return null;
  const payloadCopy = new Uint8Array(bytes.byteLength - payloadOffset);
  payloadCopy.set(bytes.subarray(payloadOffset));
  return { peerId, payload: payloadCopy.buffer };
}
