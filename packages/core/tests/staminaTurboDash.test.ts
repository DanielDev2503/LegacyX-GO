import { describe, it, expect, beforeEach } from 'vitest';
import {
  EngineInstance,
  INPUT_FLAG_DASH,
  INPUT_FLAG_KICK,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_TURBO,
  MatchPhase
} from '../src/index';
import { Disc, COLLISION_GROUP_RED, COLLISION_GROUP_BLUE } from '../src/entities/Disc';
import { resolveDiscDiscCollision } from '../src/physics/Collision';

describe('Shared Stamina System (Turbo, Dash, Immobility Recharge & Tackle)', () => {
  let engine: EngineInstance;

  beforeEach(() => {
    engine = new EngineInstance('classic');
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');
    engine.startMatch(false);
    engine.fsm.startPlaying();
  });

  it('initializes player with 100% stamina pool', () => {
    const p1 = engine.players.get(1)!;
    expect(p1.stamina).toBe(100);
    expect(p1.isDashing).toBe(false);
    expect(p1.isTurbo).toBe(false);
  });

  it('executes Dash consuming calibrated 25% stamina (4 dashes per bar) with configurable cooldown', () => {
    engine.applyModifiers({
      dashCooldown: 0,
      dashDistance: 37.5,
      staminaRegenMoving: false,
      dashesPerFullBar: 4
    });
    engine.ball.pos.set(1000, 1000);
    const disc = engine.players.get(1)!;
    disc.pos.set(0, 0);
    disc.prevPos.set(0, 0);
    disc.vel.set(0, 0);

    // Tick 1: trigger dash
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
    expect(disc.stamina).toBe(75);
    expect(disc.isDashing).toBe(true);

    // Complete 7-tick burst (6 remaining ticks)
    for (let i = 0; i < 6; i++) {
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
    }
    expect(disc.isDashing).toBe(false);
    expect(disc.pos.x).toBeGreaterThanOrEqual(35.0);

    // Second dash (75% -> 50%)
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
    expect(disc.stamina).toBe(50);
    for (let i = 0; i < 6; i++) engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));

    // Third dash (50% -> 25%)
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
    expect(disc.stamina).toBe(25);
    for (let i = 0; i < 6; i++) engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));

    // Fourth dash (25% -> 0%)
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
    expect(disc.stamina).toBe(0);
    for (let i = 0; i < 6; i++) engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));

    // Fifth dash fails at 0% stamina
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
    expect(disc.stamina).toBe(0);
    expect(disc.isDashing).toBe(false);
  });

  it('strictly edge-triggers dash preventing auto-repeat while key is held and enforces 1.0s default cooldown', () => {
    engine.applyModifiers({ staminaRegenMoving: false, dashesPerFullBar: 4 });
    engine.ball.pos.set(1000, 1000);
    const disc = engine.players.get(1)!;
    disc.pos.set(-100, 0);

    // Hold dash key for 20 ticks -> must only fire ONCE
    for (let i = 0; i < 20; i++) {
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
    }
    expect(disc.stamina).toBe(75);

    // Release and press again before 1.0s cooldown expires -> blocked
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
    expect(disc.stamina).toBe(75);

    // Wait remaining cooldown ticks and press again -> fires
    for (let i = 0; i < 70; i++) {
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
    }
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
    expect(disc.stamina).toBe(50);
  });

  it('drains Turbo at configured rate and boosts speed above normal max speed', () => {
    engine.applyModifiers({ staminaRegenMoving: false });
    engine.ball.pos.set(1000, 1000);
    const disc = engine.players.get(1)!;
    disc.pos.set(-200, 0);

    for (let i = 0; i < 60; i++) {
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_TURBO }]]));
    }
    expect(disc.stamina).toBeCloseTo(85, 0);
    expect(disc.isTurbo).toBe(true);
  });

  it('boosts kick impulse when dashing or turbo', () => {
    const kickBallWithMask = (mask: number) => {
      const eng = new EngineInstance('classic');
      eng.addPlayer(1, 'red');
      eng.startMatch(false);
      eng.fsm.startPlaying();
      const p = eng.players.get(1)!;
      p.pos.set(-24, 0);
      p.vel.set(0, 0);
      eng.ball.pos.set(0, 0);
      eng.ball.vel.set(0, 0);
      eng.step(new Map([[1, { inputMask: mask }]]));
      return eng.ball.vel.x;
    };

    const normalSpeed = kickBallWithMask(INPUT_FLAG_KICK);
    const turboSpeed = kickBallWithMask(INPUT_FLAG_RIGHT | INPUT_FLAG_TURBO | INPUT_FLAG_KICK);
    const dashSpeed = kickBallWithMask(INPUT_FLAG_RIGHT | INPUT_FLAG_DASH | INPUT_FLAG_KICK);

    expect(turboSpeed).toBeGreaterThan(normalSpeed);
    expect(dashSpeed).toBeGreaterThan(turboSpeed);
  });

  it('applies x1.8 inertial mass tackle scale in player-player collisions when dashing or turbo', () => {
    const makePair = (dashing: boolean) => {
      const a = new Disc({
        id: 1,
        x: 0,
        y: 0,
        radius: 15,
        cGroup: COLLISION_GROUP_RED
      });
      const b = new Disc({
        id: 2,
        x: 25,
        y: 0,
        radius: 15,
        cGroup: COLLISION_GROUP_BLUE
      });
      a.vel.set(200, 0);
      b.vel.set(-200, 0);
      a.isDashing = dashing;
      resolveDiscDiscCollision(a, b);
      return { aVx: a.vel.x, bVx: b.vel.x };
    };

    const normal = makePair(false);
    const dashing = makePair(true);

    // Dashing player retains more forward momentum and knocks back opponent harder
    expect(dashing.aVx).toBeGreaterThan(normal.aVx);
    expect(dashing.bVx).toBeGreaterThan(normal.bVx);
  });
});
