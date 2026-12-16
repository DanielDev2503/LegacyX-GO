import { describe, expect, it } from 'vitest';
import {
  EngineInstance,
  INPUT_FLAG_KICK,
  INPUT_FLAG_RIGHT,
  MatchPhase,
  Segment,
  type PlayerInput
} from '../src/index.js';

describe('Phase 4 Core: GOAL_REPLAY explosion replay & tutorial barrier segments', () => {
  it('emits goal_replay_explosion on the exact goal crossing frame during MatchPhase.GOAL_REPLAY', () => {
    const engine = new EngineInstance('mediano');
    const p1 = engine.addPlayer(1, 'red');
    engine.setPlayerLoadout(1, {
      goalExplosionId: 'explosion_supernova',
      goalExplosionPhysics: 'black_hole'
    });
    engine.startMatch(false);
    engine.fsm.startPlaying();

    // Place player just behind the ball and kick rightward into the blue goal cleanly
    p1.pos.set(engine.stadium.halfWidth - 95, 0);
    engine.ball.pos.set(engine.stadium.halfWidth - 65, 0);
    engine.ball.vel.set(0, 0);

    const replayExplosions: Array<{ goalExplosionId: string; goalX: number; goalY: number }> = [];
    engine.on('goal_replay_explosion', (payload) => {
      replayExplosions.push({
        goalExplosionId: payload.goalExplosionId,
        goalX: payload.goalX,
        goalY: payload.goalY
      });
    });

    let enteredReplay = false;
    for (let t = 0; t < 260; t++) {
      const inputs = new Map<number, PlayerInput>();
      if (t < 8) {
        inputs.set(1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_KICK });
      }
      engine.step(inputs);
      if (engine.fsm.state === MatchPhase.GOAL_REPLAY) {
        enteredReplay = true;
      }
      if (replayExplosions.length > 0 && enteredReplay) break;
    }

    expect(enteredReplay).toBe(true);
    expect(replayExplosions.length).toBeGreaterThanOrEqual(1);
    expect(replayExplosions[0]!.goalExplosionId).toBe('explosion_supernova');
    expect(replayExplosions[0]!.goalX).toBeGreaterThan(0);
  });

  it('adds physical Segment barriers via setTutorialSegments() and clears them via clearTutorialSegments() and loadStadium()', () => {
    const engine = new EngineInstance('mediano');
    engine.addPlayer(1, 'red');
    engine.isPracticeMode = true;
    engine.startMatch(false);
    engine.fsm.startPlaying();

    const wall = new Segment({
      id: 9001,
      x0: 195,
      y0: -120,
      x1: 195,
      y1: 120,
      bounciness: 0.78,
      color: '#fb923c',
      visible: true
    });
    engine.setTutorialSegments([wall]);
    expect(engine.getTutorialSegments().length).toBe(1);

    // Fire the ball straight horizontally into the barrier wall
    engine.ball.pos.set(170, 0);
    engine.ball.vel.set(450, 0);
    const emptyInputs = new Map<number, PlayerInput>();
    for (let i = 0; i < 15; i++) {
      engine.step(emptyInputs);
    }

    // Wall must bounce the ball backwards cleanly instead of letting it pass x = 195
    expect(engine.ball.vel.x).toBeLessThan(0);
    expect(engine.ball.pos.x).toBeLessThan(195);

    engine.clearTutorialSegments();
    expect(engine.getTutorialSegments().length).toBe(0);

    engine.setTutorialSegments([wall]);
    expect(engine.getTutorialSegments().length).toBe(1);
    engine.loadStadium('mediano');
    expect(engine.getTutorialSegments().length).toBe(0);
  });
});
