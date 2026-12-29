import { describe, expect, it } from 'vitest';
import {
  EngineInstance,
  MatchPhase,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_KICK,
  type GoalExplosionPhysicsType,
  type PlayerInput
} from '../src/index';

function runCelebrationScenario(
  physicsType: GoalExplosionPhysicsType,
  explosionId: string,
  ticksToSimulate: number = 180
) {
  const engine = new EngineInstance('AF 3v3');
  const p1 = engine.addPlayer(1, 'red');
  const p2 = engine.addPlayer(2, 'blue');
  const p3 = engine.addPlayer(3, 'blue');

  engine.setPlayerLoadout(1, {
    turboSkinId: 'turbo_lightning',
    magnusSkinId: 'magnus_helix',
    goalExplosionId: explosionId,
    goalExplosionPhysics: physicsType
  });

  engine.startMatch(false);
  p1.pos.set(-18, 0);
  engine.step(
    new Map<number, PlayerInput>([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_KICK }]])
  );
  expect(engine.fsm.state).toBe(MatchPhase.PLAYING);

  // Place players symmetrically near right goal before triggering GOAL
  p1.pos.set(engine.stadium.halfWidth - 95, -24);
  p1.vel.set(0, 0);
  p2.pos.set(engine.stadium.halfWidth - 65, 18);
  p2.vel.set(0, 0);
  p3.pos.set(engine.stadium.halfWidth - 180, 0);
  p3.vel.set(0, 0);

  engine.ball.pos.set(engine.stadium.halfWidth - 2, 0);
  engine.ball.vel.set(700, 0);

  const empty = new Map<number, PlayerInput>();
  for (let i = 0; i < 6 && engine.fsm.state !== MatchPhase.GOAL; i++) {
    engine.step(empty);
  }
  expect(engine.fsm.state).toBe(MatchPhase.GOAL);

  const trace: Array<{
    tick: number;
    p1x: number;
    p1y: number;
    p1vx: number;
    p1vy: number;
    p2x: number;
    p2vx: number;
    p3x: number;
    p3vx: number;
  }> = [];

  for (let i = 0; i < ticksToSimulate; i++) {
    engine.step(empty);
    trace.push({
      tick: i,
      p1x: p1.pos.x,
      p1y: p1.pos.y,
      p1vx: p1.vel.x,
      p1vy: p1.vel.y,
      p2x: p2.pos.x,
      p2vx: p2.vel.x,
      p3x: p3.pos.x,
      p3vx: p3.vel.x
    });
  }

  return trace;
}

describe('GoalExplosionPhysics Determinism & Zero Pay-to-Win Guarantee', () => {
  it('runs bit-for-bit identical 180-tick GOAL_CELEBRATION simulations for radial_push, black_hole, and seismic_pulse', () => {
    const radialA = runCelebrationScenario('radial_push', 'explosion_storm');
    const radialB = runCelebrationScenario('radial_push', 'explosion_storm');
    expect(radialA).toEqual(radialB);
    // Immediate outward impulse away from right goal
    expect(radialA[0]!.p1vx).toBeLessThan(0);

    const blackHoleA = runCelebrationScenario('black_hole', 'explosion_supernova');
    const blackHoleB = runCelebrationScenario('black_hole', 'explosion_supernova');
    expect(blackHoleA).toEqual(blackHoleB);
    // Early ticks pull centripetally toward right goal (+X), tick 90 blasts outward (-X)
    expect(blackHoleA[5]!.p3vx).toBeGreaterThan(0);
    expect(blackHoleA[91]!.p1vx).toBeLessThan(blackHoleA[89]!.p1vx);

    const seismicA = runCelebrationScenario('seismic_pulse', 'explosion_holo_emblem');
    const seismicB = runCelebrationScenario('seismic_pulse', 'explosion_holo_emblem');
    expect(seismicA).toEqual(seismicB);
    // Pulse at tick 0 and second seismic pulse at tick 35
    expect(seismicA[0]!.p1vx).toBeLessThan(0);
    expect(seismicA[36]!.p3vx).toBeLessThan(seismicA[34]!.p3vx);
  });

  it('keeps MatchPhase.PLAYING 100% unaltered regardless of equipped cosmetic goal explosion physics', () => {
    const runPlaying = (physicsType: GoalExplosionPhysicsType, explosionId: string) => {
      const engine = new EngineInstance('AF 3v3');
      const p1 = engine.addPlayer(1, 'red');
      const p2 = engine.addPlayer(2, 'blue');
      engine.setPlayerLoadout(1, {
        turboSkinId: 'turbo_prismatic',
        magnusSkinId: 'magnus_violet_flame',
        goalExplosionId: explosionId,
        goalExplosionPhysics: physicsType
      });
      engine.startMatch(false);
      p1.pos.set(-18, 0);
      const stepInputs = new Map<number, PlayerInput>([
        [1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_KICK }]
      ]);
      for (let i = 0; i < 60; i++) {
        engine.step(stepInputs);
      }
      return {
        phase: engine.fsm.state,
        p1Pos: { x: p1.pos.x, y: p1.pos.y },
        p1Vel: { x: p1.vel.x, y: p1.vel.y },
        p2Pos: { x: p2.pos.x, y: p2.pos.y },
        ballPos: { x: engine.ball.pos.x, y: engine.ball.pos.y },
        ballVel: { x: engine.ball.vel.x, y: engine.ball.vel.y }
      };
    };

    const baseline = runPlaying('radial_push', 'explosion_cyber_wave');
    const supernova = runPlaying('black_hole', 'explosion_supernova');
    const seismic = runPlaying('seismic_pulse', 'explosion_holo_emblem');

    expect(baseline.phase).toBe(MatchPhase.PLAYING);
    expect(supernova).toEqual(baseline);
    expect(seismic).toEqual(baseline);
  });
});
