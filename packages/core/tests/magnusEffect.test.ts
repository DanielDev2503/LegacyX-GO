import { describe, it, expect, beforeEach } from 'vitest';
import { EngineInstance, INPUT_FLAG_KICK, INPUT_FLAG_MAGNUS_LEFT, MatchPhase } from '../src/index';
import { Segment } from '../src/entities/Segment';
import { resolveDiscDiscCollision, resolveDiscSegmentCollision } from '../src/physics/Collision';
import { Disc, COLLISION_GROUP_BALL, COLLISION_GROUP_RED } from '../src/entities/Disc';

describe('Directed 2D Magnus Effect', () => {
  let engine: EngineInstance;

  beforeEach(() => {
    engine = new EngineInstance('classic');
    engine.addPlayer(1, 'red');
    engine.startMatch(false);
    engine.fsm.startPlaying();
  });

  it('applies aggressive lateral curvature while curve key is actively held, and extinguishes immediately when released', () => {
    const disc = engine.players.get(1)!;
    // Place player right behind the ball at (-24, 0) kicking forward (+X)
    disc.pos.set(-24, 0);
    disc.prevPos.set(-24, 0);
    disc.vel.set(0, 0);

    engine.ball.pos.set(0, 0);
    engine.ball.prevPos.set(0, 0);
    engine.ball.vel.set(0, 0);

    // Initial kick
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_KICK }]]));
    expect(engine.ball.isCurvingAllowed).toBe(true);

    // Apply active left curve key for 10 ticks
    for (let i = 0; i < 10; i++) {
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_MAGNUS_LEFT }]]));
    }

    expect(engine.ball.isCurving).toBe(true);
    expect(engine.ball.curvePerp).toBe(-1);
    expect(engine.ball.vel.y).toBeLessThan(-0.05);

    // Release curve key
    engine.step(new Map([[1, { inputMask: 0 }]]));

    expect(engine.ball.isCurving).toBe(false);
    expect(engine.ball.curvePerp).toBe(0);

    // Subsequent tick applies only standard damping without lateral steering
    const vyAfterRelease = engine.ball.vel.y;
    engine.step(new Map([[1, { inputMask: 0 }]]));

    expect(engine.ball.vel.y).toBeCloseTo(vyAfterRelease * engine.ball.damping, 3);
    expect(engine.ball.isCurving).toBe(false);
    expect(engine.ball.curvePerp).toBe(0);
  });

  it('extinguishes Magnus curve immediately on collision with another disc or segment', () => {
    const ball = new Disc({
      id: 0,
      x: 100,
      y: 0,
      radius: 10,
      isBall: true,
      cGroup: COLLISION_GROUP_BALL
    });
    ball.vel.set(100, 0);
    ball.isCurving = true;
    ball.curvePerp = 1.0;
    ball.curveBrake = 0.5;

    const playerDisc = new Disc({
      id: 1001,
      x: 115,
      y: 0,
      radius: 15,
      isBall: false,
      cGroup: COLLISION_GROUP_RED
    });

    resolveDiscDiscCollision(ball, playerDisc);

    expect(ball.isCurving).toBe(false);
    expect(ball.curvePerp).toBe(0);
    expect(ball.curveBrake).toBe(0);

    // Test segment collision extinction
    ball.pos.set(100, 0);
    ball.vel.set(50, 0);
    ball.isCurving = true;
    ball.curvePerp = -0.8;
    const seg = new Segment({
      id: 1,
      x0: 105,
      y0: -50,
      x1: 105,
      y1: 50
    });

    resolveDiscSegmentCollision(ball, seg);

    expect(ball.isCurving).toBe(false);
    expect(ball.curvePerp).toBe(0);
  });
});
