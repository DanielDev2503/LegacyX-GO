import { describe, it, expect } from 'vitest';
import {
  BinaryProtocol,
  type PlayerInput,
  type GameStateSnapshot,
  MatchPhase,
  SOUND_KICK,
  SOUND_POST_HIT,
  INPUT_FLAG_UP,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_KICK,
  INPUT_FLAG_MAGNUS_LEFT
} from '../src/index';

describe('BinaryProtocol Serialization & Quantization', () => {
  it('serializa y deserializa comandos de input manteniendo banderas y direcciones', () => {
    const input: PlayerInput = {
      dirX: 0.7071,
      dirY: -0.7071,
      kick: true,
      dash: false,
      magnusLeft: true,
      magnusRight: false
    };

    const buffer = BinaryProtocol.encodeInput(input);
    expect(buffer).toBeInstanceOf(ArrayBuffer);
    expect(buffer.byteLength).toBe(BinaryProtocol.INPUT_SIZE); // 9 bytes: opcode (1) + seq (4) + mask (2) + timestamp (2)

    const view = new DataView(buffer);
    const decoded = BinaryProtocol.decodeInput(view);
    expect(decoded).not.toBeNull();

    expect(decoded!.kick).toBe(true);
    expect(decoded!.magnusLeft).toBe(true);
    expect(decoded!.dash).toBe(false);
    expect(decoded!.magnusRight).toBe(false);

    // Precisión de dirección cuantizada en int8 (-127 a 127)
    expect(decoded!.dirX).toBeCloseTo(0.7071, 1);
    expect(decoded!.dirY).toBeCloseTo(-0.7071, 1);
  });

  it('preserva máscaras binarias de input directo con todas las combinaciones de botones', () => {
    const mask = INPUT_FLAG_UP | INPUT_FLAG_RIGHT | INPUT_FLAG_KICK | INPUT_FLAG_MAGNUS_LEFT;
    const input: PlayerInput = { inputMask: mask };

    const buffer = BinaryProtocol.encodeInput(input);
    const decoded = BinaryProtocol.decodeInput(new DataView(buffer));
    expect(decoded).not.toBeNull();

    expect(decoded!.inputMask).toBe(mask);
    expect(decoded!.kick).toBe(true);
    expect(decoded!.magnusLeft).toBe(true);
  });

  it('serializa y deserializa GameStateSnapshot sin truncar coordenadas del estadio AF', () => {
    const originalSnapshot: GameStateSnapshot = {
      tick: 3600,
      phase: MatchPhase.PLAYING,
      matchTimer: 180,
      redScore: 3,
      blueScore: 2,
      soundMask: SOUND_KICK | SOUND_POST_HIT,
      discs: [
        {
          id: 0,
          team: 0,
          x: 420.75,
          y: -180.25,
          vx: 15.6,
          vy: -8.4,
          flags: 6,
          spin: 1.2
        },
        {
          id: 1,
          team: 1, // Red
          x: -550.0,
          y: 75.5,
          vx: 2.4,
          vy: -1.2,
          flags: 2
        },
        {
          id: 2,
          team: 2, // Blue
          x: 610.2,
          y: -45.0,
          vx: -3.1,
          vy: 0.8,
          flags: 0
        }
      ]
    };

    const encoded = BinaryProtocol.encodeSnapshot(originalSnapshot);
    expect(encoded).toBeInstanceOf(ArrayBuffer);

    const decoded = BinaryProtocol.decodeSnapshot(encoded);
    expect(decoded).not.toBeNull();

    expect(decoded!.tick).toBe(originalSnapshot.tick);
    expect(decoded!.phase).toBe(originalSnapshot.phase);
    expect(decoded!.matchTimer).toBe(originalSnapshot.matchTimer);
    expect(decoded!.redScore).toBe(originalSnapshot.redScore);
    expect(decoded!.blueScore).toBe(originalSnapshot.blueScore);
    expect(decoded!.soundMask).toBe(originalSnapshot.soundMask);
    expect(decoded!.discs.length).toBe(3);

    // Verificación de coordenadas con tolerancia de cuantización fija (< 0.1 px)
    for (let i = 0; i < originalSnapshot.discs.length; i++) {
      const orig = originalSnapshot.discs[i];
      const dec = decoded!.discs[i];

      expect(dec.id).toBe(orig.id);
      expect(dec.team).toBe(orig.team);
      expect(dec.x).toBeCloseTo(orig.x, 1);
      expect(dec.y).toBeCloseTo(orig.y, 1);
      expect(dec.vx).toBeCloseTo(orig.vx, 1);
      expect(dec.vy).toBeCloseTo(orig.vy, 1);
      expect(dec.flags).toBe(orig.flags);

      if (orig.spin !== undefined && dec.spin !== undefined) {
        expect(dec.spin).toBeCloseTo(orig.spin, 1);
      }
    }
  });

  it('preserves valid discCount === 0 snapshots and valid 32/18/16-byte legacy snapshots', () => {
    const emptySnap: GameStateSnapshot = {
      tick: 42,
      phase: MatchPhase.PLAYING,
      matchTimer: 90,
      redScore: 1,
      blueScore: 0,
      soundMask: 0,
      discs: []
    };
    const emptyDecoded = BinaryProtocol.decodeSnapshot(BinaryProtocol.encodeSnapshot(emptySnap));
    expect(emptyDecoded).not.toBeNull();
    expect(emptyDecoded!.tick).toBe(42);
    expect(emptyDecoded!.discs).toHaveLength(0);

    // Legacy 32-byte record format (2 discs)
    const legacy32 = new ArrayBuffer(12 + 2 * 32);
    const v32 = new DataView(legacy32);
    v32.setUint8(0, 0x02);
    v32.setUint32(1, 100, false);
    v32.setUint8(5, 2);
    v32.setUint16(6, 120, false);
    v32.setUint8(11, 2);
    for (let i = 0; i < 2; i++) {
      const o = 12 + i * 32;
      v32.setUint16(o, i, true);
      v32.setUint8(o + 2, i);
      v32.setFloat32(o + 4, 10 + i, true);
      v32.setFloat32(o + 8, -20 - i, true);
      v32.setFloat32(o + 12, 1.5, true);
      v32.setFloat32(o + 16, -2.5, true);
      v32.setFloat32(o + 20, 80, true);
    }
    const dec32 = BinaryProtocol.decodeSnapshot(legacy32);
    expect(dec32).not.toBeNull();
    expect(dec32!.discs).toHaveLength(2);
    expect(dec32!.discs[1]!.x).toBeCloseTo(11, 4);
    expect(dec32!.discs[1]!.stamina).toBeCloseTo(80, 4);

    // Legacy 18-byte record format (2 discs)
    const legacy18 = new ArrayBuffer(12 + 2 * 18);
    const v18 = new DataView(legacy18);
    v18.setUint8(0, 0x02);
    v18.setUint32(1, 101, false);
    v18.setUint8(11, 2);
    for (let i = 0; i < 2; i++) {
      const o = 12 + i * 18;
      v18.setUint16(o, i + 1, false);
      v18.setFloat32(o + 4, 50 + i * 10, false);
      v18.setFloat32(o + 8, -30, false);
      v18.setInt16(o + 12, 40, false);
      v18.setInt16(o + 14, -20, false);
      v18.setUint8(o + 16, 75);
      v18.setInt8(o + 17, 25);
    }
    const dec18 = BinaryProtocol.decodeSnapshot(legacy18);
    expect(dec18).not.toBeNull();
    expect(dec18!.discs).toHaveLength(2);
    expect(dec18!.discs[0]!.x).toBeCloseTo(50, 4);
    expect(dec18!.discs[1]!.x).toBeCloseTo(60, 4);
    expect(dec18!.discs[0]!.stamina).toBe(75);

    // Legacy 16-byte record format (2 discs) without overlapping reads
    const legacy16 = new ArrayBuffer(12 + 2 * 16);
    const v16 = new DataView(legacy16);
    v16.setUint8(0, 0x02);
    v16.setUint32(1, 102, false);
    v16.setUint8(11, 2);
    for (let i = 0; i < 2; i++) {
      const o = 12 + i * 16;
      v16.setUint16(o, i + 10, false);
      v16.setFloat32(o + 4, 100 + i * 25, false);
      v16.setFloat32(o + 8, -40, false);
      v16.setInt16(o + 12, 20, false);
      v16.setInt16(o + 14, -40, false);
    }
    const dec16 = BinaryProtocol.decodeSnapshot(legacy16);
    expect(dec16).not.toBeNull();
    expect(dec16!.discs).toHaveLength(2);
    expect(dec16!.discs[0]!.id).toBe(10);
    expect(dec16!.discs[0]!.stamina).toBe(100);
    expect(dec16!.discs[1]!.id).toBe(11);
    expect(dec16!.discs[1]!.x).toBeCloseTo(125, 4);
  });

  it('rejects truncated payloads with 1 <= discStride < 16 or unsupported strides without mutating target', () => {
    const target: GameStateSnapshot = {
      tick: 777,
      phase: MatchPhase.PLAYING,
      matchTimer: 60,
      redScore: 2,
      blueScore: 1,
      soundMask: 0,
      discs: [{ id: 9, team: 1, x: 12, y: 34, vx: 1, vy: 2, flags: 0 }]
    };

    // 1 <= discStride < 16 (e.g., 2 discs with 20 payload bytes -> stride 10)
    const shortStrideBuf = new ArrayBuffer(12 + 20);
    const shortView = new DataView(shortStrideBuf);
    shortView.setUint8(0, 0x02);
    shortView.setUint32(1, 800, false);
    shortView.setUint8(11, 2);
    expect(BinaryProtocol.decodeSnapshotInto(shortStrideBuf, target)).toBe(false);
    expect(target.tick).toBe(777);
    expect(target.discs).toHaveLength(1);
    expect(target.discs[0]!.x).toBe(12);

    // Unsupported stride (e.g., 1 disc with 24 payload bytes)
    const unsupportedStrideBuf = new ArrayBuffer(12 + 24);
    const unsupportedView = new DataView(unsupportedStrideBuf);
    unsupportedView.setUint8(0, 0x02);
    unsupportedView.setUint32(1, 801, false);
    unsupportedView.setUint8(11, 1);
    expect(BinaryProtocol.decodeSnapshotInto(unsupportedStrideBuf, target)).toBe(false);

    // Short tail on 2-disc 35-byte packet (missing 5 bytes: 65 payload bytes)
    const truncatedTailBuf = new ArrayBuffer(12 + 65);
    const truncatedView = new DataView(truncatedTailBuf);
    truncatedView.setUint8(0, 0x02);
    truncatedView.setUint32(1, 802, false);
    truncatedView.setUint8(11, 2);
    expect(BinaryProtocol.decodeSnapshotInto(truncatedTailBuf, target)).toBe(false);
    expect(target.tick).toBe(777);
    expect(target.discs).toHaveLength(1);
  });

  it('rejects snapshots containing NaN or Infinity in Float32 fields without mutating target', () => {
    const validSnap: GameStateSnapshot = {
      tick: 500,
      phase: MatchPhase.PLAYING,
      matchTimer: 120,
      redScore: 0,
      blueScore: 0,
      soundMask: 0,
      discs: [
        { id: 0, team: 0, x: 10, y: 20, vx: 3, vy: -4, flags: 0, stamina: 100 },
        { id: 1, team: 1, x: -50, y: 15, vx: 1, vy: 2, flags: 0, stamina: 90 }
      ]
    };
    const baseBuf = BinaryProtocol.encodeSnapshot(validSnap);
    const floatFieldOffsets = [4, 8, 12, 16, 20]; // x, y, vx, vy, stamina
    const badValues = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

    for (const fieldOffset of floatFieldOffsets) {
      for (const badValue of badValues) {
        const corrupted = baseBuf.slice(0);
        const view = new DataView(corrupted);
        // Corrupt second disc to also verify target is not partially mutated
        view.setFloat32(12 + BinaryProtocol.DISC_RECORD_SIZE + fieldOffset, badValue, true);

        const target: GameStateSnapshot = {
          tick: 123,
          phase: MatchPhase.KICKOFF,
          matchTimer: 50,
          redScore: 1,
          blueScore: 1,
          soundMask: 0,
          discs: [{ id: 7, team: 2, x: 99, y: -99, vx: 0, vy: 0, flags: 0 }]
        };
        expect(BinaryProtocol.decodeSnapshotInto(corrupted, target)).toBe(false);
        expect(target.tick).toBe(123);
        expect(target.discs).toHaveLength(1);
        expect(target.discs[0]!.x).toBe(99);
      }
    }

    // Legacy 16-byte record with NaN y coordinate
    const legacy16Bad = new ArrayBuffer(12 + 16);
    const v16Bad = new DataView(legacy16Bad);
    v16Bad.setUint8(0, 0x02);
    v16Bad.setUint32(1, 501, false);
    v16Bad.setUint8(11, 1);
    v16Bad.setFloat32(12 + 4, 10, false);
    v16Bad.setFloat32(12 + 8, Number.NaN, false);
    expect(BinaryProtocol.decodeSnapshot(legacy16Bad)).toBeNull();
  });
});
