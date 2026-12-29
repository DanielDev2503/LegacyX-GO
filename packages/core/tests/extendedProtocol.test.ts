import { describe, it, expect } from 'vitest';
import {
  AIM_ANGLE_BYTE_NONE,
  BinaryProtocol,
  INPUT_FLAG_DASH,
  INPUT_FLAG_KICK,
  INPUT_FLAG_MAGNUS_LEFT,
  INPUT_FLAG_TURBO,
  INPUT_FLAG_UP,
  MatchPhase,
  type GameStateSnapshot
} from '../src/index';

describe('Extended Binary Protocol Serialization (Magnus, Stamina, Turbo, Dash)', () => {
  it('encodes and decodes extended PlayerInput with directional curve, turbo, and dash', () => {
    const mask =
      INPUT_FLAG_UP | INPUT_FLAG_KICK | INPUT_FLAG_TURBO | INPUT_FLAG_DASH | INPUT_FLAG_MAGNUS_LEFT;
    const buffer = BinaryProtocol.encodeInput({
      inputMask: mask,
      sequence: 550
    });
    expect(buffer.byteLength).toBe(BinaryProtocol.INPUT_SIZE);

    const decoded = BinaryProtocol.decodeInput(new DataView(buffer));
    expect(decoded).not.toBeNull();
    expect(decoded!.sequence).toBe(550);
    expect(decoded!.inputMask).toBe(mask);
    expect(decoded!.dirY).toBe(-1);
    expect(decoded!.kick).toBe(true);
    expect(decoded!.dash).toBe(true);
    expect(decoded!.magnusLeft).toBe(true);
    expect(decoded!.magnusRight).toBe(false);
  });

  it('encodes and decodes extended GameStateSnapshot with Float32 velocities, inputMask, aimAngleByte, spin and stamina flags', () => {
    const snapshot: GameStateSnapshot = {
      tick: 100,
      phase: MatchPhase.PLAYING,
      matchTimer: 90,
      redScore: 1,
      blueScore: 0,
      soundMask: 0,
      discs: [
        {
          id: 0,
          team: 0,
          x: 50.5,
          y: -20.25,
          vx: 12.0,
          vy: -5.0,
          flags: 1 << 2,
          spin: -0.7
        },
        {
          id: 1001,
          team: 1,
          x: 40.0,
          y: -20.0,
          vx: 8.0,
          vy: 0.0,
          flags: (1 << 0) | (1 << 1),
          stamina: 65,
          inputMask: INPUT_FLAG_UP | INPUT_FLAG_KICK | INPUT_FLAG_DASH,
          aimAngleByte: 42
        },
        {
          id: 1002,
          team: 2,
          x: -100.0,
          y: 0.0,
          vx: 0.0,
          vy: 0.0,
          flags: 1 << 4,
          stamina: 100,
          inputMask: INPUT_FLAG_TURBO,
          aimAngleByte: AIM_ANGLE_BYTE_NONE
        }
      ]
    };

    const buffer = BinaryProtocol.encodeSnapshot(snapshot);
    const expectedBytes = BinaryProtocol.SNAPSHOT_HEADER_SIZE + 3 * BinaryProtocol.DISC_RECORD_SIZE;
    expect(BinaryProtocol.DISC_RECORD_SIZE).toBe(35);
    expect(buffer.byteLength).toBe(expectedBytes);

    const decoded = BinaryProtocol.decodeSnapshot(new DataView(buffer));
    expect(decoded).not.toBeNull();
    expect(decoded!.discs.length).toBe(3);

    // Disc 0: Ball
    const ball = decoded!.discs[0]!;
    expect(ball.id).toBe(0);
    expect((ball.flags & (1 << 2)) !== 0).toBe(true);
    expect(ball.spin).toBeCloseTo(-0.7, 2);

    // Disc 1: Red Player (Dashing, stamina 65, inputMask + aimAngleByte)
    const p1 = decoded!.discs[1]!;
    expect(p1.id).toBe(1001);
    expect(p1.stamina).toBe(65);
    expect((p1.flags & (1 << 1)) !== 0).toBe(true);
    expect((p1.flags & (1 << 4)) !== 0).toBe(false);
    expect(p1.inputMask).toBe(INPUT_FLAG_UP | INPUT_FLAG_KICK | INPUT_FLAG_DASH);
    expect(p1.aimAngleByte).toBe(42);

    // Disc 2: Blue Player (Turbo, stamina 100, keyboard aim 0xff)
    const p2 = decoded!.discs[2]!;
    expect(p2.id).toBe(1002);
    expect(p2.stamina).toBe(100);
    expect((p2.flags & (1 << 1)) !== 0).toBe(false);
    expect((p2.flags & (1 << 4)) !== 0).toBe(true);
    expect(p2.inputMask).toBe(INPUT_FLAG_TURBO);
    expect(p2.aimAngleByte).toBe(AIM_ANGLE_BYTE_NONE);
  });
});
