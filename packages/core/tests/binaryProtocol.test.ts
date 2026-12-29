import { describe, it, expect } from 'vitest';
import {
  BinaryProtocol,
  MatchPhase,
  SOUND_POST_HIT,
  SOUND_KICK,
  type GameStateSnapshot
} from '../src/index';

describe('Binary Protocol Serialization', () => {
  it('correctly encodes and decodes a PlayerInput via BinaryProtocol', () => {
    const buffer = BinaryProtocol.encodeInput({
      dirX: 0,
      dirY: -1,
      kick: true,
      sequence: 4289
    });
    expect(buffer.byteLength).toBe(BinaryProtocol.INPUT_SIZE);

    const decoded = BinaryProtocol.decodeInput(new DataView(buffer));
    expect(decoded).not.toBeNull();
    expect(decoded!.sequence).toBe(4289);
    expect(decoded!.dirY).toBe(-1);
    expect(decoded!.kick).toBe(true);
  });

  it('correctly encodes and decodes a complex GameStateSnapshot via BinaryProtocol', () => {
    const snapshot: GameStateSnapshot = {
      tick: 12054,
      phase: MatchPhase.PLAYING,
      matchTimer: 165,
      redScore: 2,
      blueScore: 1,
      soundMask: SOUND_POST_HIT | SOUND_KICK,
      discs: [
        {
          id: 0,
          team: 0,
          x: 45.25,
          y: -12.5,
          vx: 3.12,
          vy: -1.84,
          flags: 0
        },
        {
          id: 1001,
          team: 1,
          x: -120.75,
          y: 35.1,
          vx: 1.5,
          vy: 0.2,
          flags: 1 << 0
        },
        {
          id: 1002,
          team: 2,
          x: 140.0,
          y: -50.0,
          vx: -2.0,
          vy: 0.0,
          flags: 0
        }
      ]
    };

    const buffer = BinaryProtocol.encodeSnapshot(snapshot);
    const expectedBytes = BinaryProtocol.SNAPSHOT_HEADER_SIZE + 3 * BinaryProtocol.DISC_RECORD_SIZE;
    expect(buffer.byteLength).toBe(expectedBytes);

    const decoded = BinaryProtocol.decodeSnapshot(new DataView(buffer));
    expect(decoded).not.toBeNull();
    expect(decoded!.soundMask).toBe(SOUND_POST_HIT | SOUND_KICK);
    expect(decoded!.tick).toBe(12054);
    expect(decoded!.phase).toBe(MatchPhase.PLAYING);
    expect(decoded!.matchTimer).toBe(165);
    expect(decoded!.redScore).toBe(2);
    expect(decoded!.blueScore).toBe(1);
    expect(decoded!.discs.length).toBe(3);

    // Ball
    expect(decoded!.discs[0]!.id).toBe(0);
    expect(decoded!.discs[0]!.team).toBe(0);
    expect(decoded!.discs[0]!.x).toBeCloseTo(45.25, 2);
    expect(decoded!.discs[0]!.y).toBeCloseTo(-12.5, 2);

    // Red Player
    expect(decoded!.discs[1]!.id).toBe(1001);
    expect(decoded!.discs[1]!.team).toBe(1);
    expect((decoded!.discs[1]!.flags & (1 << 0)) !== 0).toBe(true);
    expect(decoded!.discs[1]!.x).toBeCloseTo(-120.75, 2);

    // Blue Player
    expect(decoded!.discs[2]!.id).toBe(1002);
    expect(decoded!.discs[2]!.team).toBe(2);
    expect((decoded!.discs[2]!.flags & (1 << 0)) !== 0).toBe(false);
  });

  it('correctly encodes and decodes the isGoldenGoal flag in BinaryProtocol snapshot header', () => {
    const snapGolden: GameStateSnapshot = {
      tick: 500,
      phase: MatchPhase.PLAYING,
      matchTimer: 45,
      redScore: 1,
      blueScore: 1,
      soundMask: 0,
      isGoldenGoal: true,
      discs: []
    };

    const buf = BinaryProtocol.encodeSnapshot(snapGolden);
    expect(buf.byteLength).toBe(BinaryProtocol.SNAPSHOT_HEADER_SIZE);
    const decoded = BinaryProtocol.decodeSnapshot(new DataView(buf));
    expect(decoded).not.toBeNull();
    expect(decoded!.isGoldenGoal).toBe(true);

    snapGolden.isGoldenGoal = false;
    const buf2 = BinaryProtocol.encodeSnapshot(snapGolden);
    const decoded2 = BinaryProtocol.decodeSnapshot(new DataView(buf2));
    expect(decoded2!.isGoldenGoal).toBe(false);
  });

  it('rejects truncated or wrong-opcode buffers in BinaryProtocol.decodeSnapshotInto without mutating target', () => {
    const target: GameStateSnapshot = {
      tick: 111,
      phase: MatchPhase.KICKOFF,
      matchTimer: 10,
      redScore: 0,
      blueScore: 0,
      soundMask: 0,
      discs: [{ id: 99, team: 1, x: 55, y: 66, vx: 0, vy: 0, flags: 0 }]
    };

    const shortBuf = new ArrayBuffer(4);
    expect(BinaryProtocol.decodeSnapshotInto(shortBuf, target)).toBe(false);
    expect(target.tick).toBe(111);
    expect(target.discs).toHaveLength(1);
    expect(target.discs[0]!.x).toBe(55);

    const wrongOpcode = new ArrayBuffer(BinaryProtocol.SNAPSHOT_HEADER_SIZE);
    new DataView(wrongOpcode).setUint8(0, 0x00);
    expect(BinaryProtocol.decodeSnapshotInto(wrongOpcode, target)).toBe(false);
    expect(target.tick).toBe(111);
  });
});
