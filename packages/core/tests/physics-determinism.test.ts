import { describe, it, expect } from 'vitest';
import {
  BinaryProtocol,
  EngineInstance,
  INPUT_FLAG_DOWN,
  INPUT_FLAG_KICK,
  INPUT_FLAG_LEFT,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_UP
} from '../src/index';

describe('Deterministic Physics Engine', () => {
  it('produces identical state across two isolated EngineInstance runs after 1800 ticks', () => {
    const engine1 = new EngineInstance('classic');
    const engine2 = new EngineInstance('classic');

    engine1.addPlayer(1, 'red');
    engine1.addPlayer(2, 'blue');
    engine1.startMatch(false);
    engine1.fsm.startPlaying();

    engine2.addPlayer(1, 'red');
    engine2.addPlayer(2, 'blue');
    engine2.startMatch(false);
    engine2.fsm.startPlaying();

    for (let tick = 0; tick < 1800; tick++) {
      let p1Mask = 0;
      let p2Mask = 0;

      if (tick % 4 === 0) p1Mask |= INPUT_FLAG_UP;
      if (tick % 6 === 0) p1Mask |= INPUT_FLAG_RIGHT;
      if (tick % 10 === 0) p1Mask |= INPUT_FLAG_KICK;

      if (tick % 3 === 0) p2Mask |= INPUT_FLAG_DOWN;
      if (tick % 5 === 0) p2Mask |= INPUT_FLAG_LEFT;
      if (tick % 8 === 0) p2Mask |= INPUT_FLAG_KICK;

      const inputs = new Map([
        [1, { inputMask: p1Mask }],
        [2, { inputMask: p2Mask }]
      ]);

      engine1.step(inputs);
      engine2.step(inputs);
    }

    const snap1 = BinaryProtocol.decodeSnapshot(new DataView(engine1.getSnapshot()))!;
    const snap2 = BinaryProtocol.decodeSnapshot(new DataView(engine2.getSnapshot()))!;

    expect(snap1.tick).toBe(snap2.tick);
    expect(snap1.redScore).toBe(snap2.redScore);
    expect(snap1.blueScore).toBe(snap2.blueScore);
    expect(snap1.phase).toBe(snap2.phase);
    expect(snap1.discs.length).toBe(snap2.discs.length);

    for (let i = 0; i < snap1.discs.length; i++) {
      const d1 = snap1.discs[i]!;
      const d2 = snap2.discs[i]!;

      expect(d1.id).toBe(d2.id);
      expect(d1.x).toBe(d2.x);
      expect(d1.y).toBe(d2.y);
      expect(d1.vx).toBe(d2.vx);
      expect(d1.vy).toBe(d2.vy);
    }
  });
});
