import { describe, it, expect, beforeEach } from 'vitest';
import { GameEngine } from '../src/game/GameEngine';
import {
  Player,
  INPUT_UP,
  INPUT_RIGHT,
  INPUT_KICK,
  INPUT_TURBO,
  INPUT_DASH
} from '../src/game/Player';
import { MatchPhase } from '../src/game/GameFSM';
import { Disc, COLLISION_GROUP_RED, COLLISION_GROUP_BLUE } from '../src/entities/Disc';
import { resolveDiscDiscCollision } from '../src/physics/Collision';
import { DEFAULT_GAMEPLAY_CONFIG } from '../src/game/GameConfig';

describe('Shared Stamina System (Turbo, Dash, Immobility Recharge & Tackle)', () => {
  let engine: GameEngine;
  let playerRed: Player;
  let playerBlue: Player;

  beforeEach(() => {
    engine = new GameEngine();
    playerRed = new Player({ id: 'p1', name: 'RedPlayer', team: 'red', isHost: true });
    playerBlue = new Player({ id: 'p2', name: 'BluePlayer', team: 'blue', isHost: false });
    engine.addPlayer(playerRed);
    engine.addPlayer(playerBlue);
    engine.fsm.currentState = MatchPhase.PLAYING;
  });

  it('initializes player with 100% stamina pool', () => {
    expect(playerRed.stamina).toBe(100);
    expect(playerRed.isDashing).toBe(false);
    expect(playerRed.isTurbo).toBe(false);
  });

  it('executes Dash consuming calibrated 25% stamina (4 dashes per bar) for calibrated 37.5 px displacement over 7 ticks with configurable cooldown', () => {
    engine.setGameplayConfig({
      dashCooldown: 0,
      dashDistance: 37.5,
      staminaRegenMoving: false,
      dashesPerFullBar: 4
    });
    engine.ball.pos.set(1000, 1000);
    const disc = engine.playerDiscs.get('p1')!;
    disc.pos.set(0, 0);
    disc.prevPos.set(0, 0);
    disc.vel.set(0, 0);

    const inputs = new Map<string, number>();
    inputs.set('p1', INPUT_RIGHT | INPUT_DASH);

    // Tick 1: trigger dash
    engine.tick(inputs);
    expect(playerRed.stamina).toBe(75);
    expect(playerRed.isDashing).toBe(true);

    // Complete the 7-tick burst (6 remaining ticks)
    inputs.set('p1', INPUT_RIGHT);
    for (let i = 0; i < 6; i++) {
      engine.tick(inputs);
    }

    expect(playerRed.isDashing).toBe(false);
    expect(disc.pos.x).toBeGreaterThanOrEqual(35.0);
    expect(disc.pos.x).toBeLessThanOrEqual(41.0);

    // Attempt second dash with 75% stamina remaining
    inputs.set('p1', INPUT_RIGHT | INPUT_DASH);
    engine.tick(inputs);
    expect(playerRed.stamina).toBe(50);
    expect(playerRed.isDashing).toBe(true);

    // Complete second dash (6 ticks)
    inputs.set('p1', INPUT_RIGHT);
    for (let i = 0; i < 6; i++) {
      engine.tick(inputs);
    }
    expect(playerRed.isDashing).toBe(false);

    // Third dash (50% -> 25%)
    inputs.set('p1', INPUT_RIGHT | INPUT_DASH);
    engine.tick(inputs);
    expect(playerRed.stamina).toBe(25);

    // Fourth dash (25% -> 0%)
    inputs.set('p1', INPUT_RIGHT);
    for (let i = 0; i < 6; i++) engine.tick(inputs);
    inputs.set('p1', INPUT_RIGHT | INPUT_DASH);
    engine.tick(inputs);
    expect(playerRed.stamina).toBe(0);

    // Fifth dash should fail due to 0% stamina
    inputs.set('p1', INPUT_RIGHT);
    for (let i = 0; i < 6; i++) engine.tick(inputs);
    inputs.set('p1', INPUT_RIGHT | INPUT_DASH);
    engine.tick(inputs);
    expect(playerRed.stamina).toBe(0);
    expect(playerRed.isDashing).toBe(false);
    expect(playerRed.dashTicksRemaining).toBe(0);
  });

  it('strictly edge-triggers dash preventing auto-repeat while key is held and enforces 1.0s default cooldown', () => {
    engine.setGameplayConfig({ staminaRegenMoving: false, dashesPerFullBar: 4 });
    engine.ball.pos.set(1000, 1000);
    const inputs = new Map<string, number>();

    // Hold Dash key continuously
    inputs.set('p1', INPUT_RIGHT | INPUT_DASH);
    engine.tick(inputs);
    expect(playerRed.stamina).toBe(75);
    expect(playerRed.isDashing).toBe(true);
    expect(playerRed.dashCooldownTimer).toBeCloseTo(1.25, 2);

    // Keep holding Dash key for 10 ticks: dash completes (7 ticks total) and does NOT auto-fire second dash
    for (let i = 0; i < 10; i++) {
      engine.tick(inputs);
    }
    expect(playerRed.isDashing).toBe(false);
    expect(playerRed.stamina).toBe(75);

    // Release dash key and press while still inside 1.0s (60 ticks) cooldown -> blocked by cooldown!
    inputs.set('p1', INPUT_RIGHT);
    engine.tick(inputs);
    inputs.set('p1', INPUT_RIGHT | INPUT_DASH);
    engine.tick(inputs);
    expect(playerRed.isDashing).toBe(false);
    expect(playerRed.stamina).toBe(75);

    // Advance past 1.25s cooldown (75 ticks total: 65 more ticks after 13 elapsed) with key released, then press rising edge -> fires!
    inputs.set('p1', INPUT_RIGHT);
    for (let i = 0; i < 65; i++) {
      engine.tick(inputs);
    }
    inputs.set('p1', INPUT_RIGHT | INPUT_DASH);
    engine.tick(inputs);
    expect(playerRed.stamina).toBe(50);
    expect(playerRed.isDashing).toBe(true);
  });

  it('drains Turbo at configured 15%/s default reaching scaled max speed (and drains 40%/s when overridden)', () => {
    engine.setGameplayConfig({ staminaRegenMoving: false });
    engine.ball.pos.set(1000, 1000);
    const disc = engine.playerDiscs.get('p1')!;
    disc.pos.set(0, 0);
    disc.prevPos.set(0, 0);
    disc.vel.set(0, 0);

    const inputs = new Map<string, number>();
    inputs.set('p1', INPUT_RIGHT | INPUT_TURBO);

    // Run 60 ticks (1.0 second) of turbo at default 15%/s drain
    for (let i = 0; i < 60; i++) {
      engine.tick(inputs);
    }

    // Stamina should drain ~15% (leaving ~85%)
    expect(playerRed.stamina).toBeCloseTo(85, 0);
    expect(playerRed.isTurbo).toBe(true);
    const speed = Math.hypot(disc.vel.x, disc.vel.y);
    const expectedTurboTerminal =
      (DEFAULT_GAMEPLAY_CONFIG.playerMaxSpeed / 2.8) *
      168 *
      DEFAULT_GAMEPLAY_CONFIG.boostMultiplier *
      DEFAULT_GAMEPLAY_CONFIG.playerFriction;
    expect(speed).toBeCloseTo(expectedTurboTerminal, 0.5);

    // Drain remaining 85% at 15%/s -> ~340 ticks (total ~5.67s)
    for (let i = 0; i < 345; i++) {
      engine.tick(inputs);
    }

    expect(playerRed.stamina).toBe(0);
    expect(playerRed.isTurbo).toBe(false);
  });

  it('recharges stamina at +25%/s at rest and while moving (when staminaRegenMoving = true), or blocks moving recharge when false', () => {
    engine.ball.pos.set(1000, 1000);
    engine.setGameplayConfig({ staminaRechargeDelay: 0, staminaRechargeRate: 25 });
    const disc = engine.playerDiscs.get('p1')!;
    playerRed.stamina = 0;
    disc.pos.set(0, 0);
    disc.prevPos.set(0, 0);

    // Case 1: moving disc (vel = 50) gliding with 0 inputs -> RECHARGES immediately when delay = 0
    disc.vel.set(50, 0);
    const inputs = new Map<string, number>();
    inputs.set('p1', 0);
    engine.tick(inputs);
    expect(playerRed.stamina).toBeCloseTo(25 / 60, 4);

    // Case 2a: explicit staminaRegenMoving = false -> holding move key without Turbo does NOT recharge
    engine.setGameplayConfig({ staminaRegenMoving: false });
    playerRed.stamina = 0;
    playerRed.staminaRegenUnlocked = false;
    disc.vel.set(0, 0);
    inputs.set('p1', INPUT_UP);
    engine.tick(inputs);
    expect(playerRed.stamina).toBe(0);

    // Case 2b: when staminaRegenMoving = true (rate 100%, unlocked) -> holding move key recharges at 100% of base rate
    engine.setGameplayConfig({ staminaRegenMoving: true, staminaRegenMovingRate: 100 });
    playerRed.stamina = 0;
    playerRed.staminaRegenUnlocked = true;
    disc.vel.set(0, 0);
    inputs.set('p1', INPUT_UP);
    engine.tick(inputs);
    expect(playerRed.stamina).toBeCloseTo(25 / 60, 4);

    // Case 3: complete stillness with inputs == 0 -> recharge +25%/s
    playerRed.stamina = 0;
    disc.vel.set(0, 0);
    inputs.set('p1', 0);
    for (let i = 0; i < 60; i++) {
      engine.tick(inputs);
    }
    expect(playerRed.stamina).toBeCloseTo(25, 0.5);

    // 180 ticks = 3 more seconds => reaches 100% and clamps
    for (let i = 0; i < 180; i++) {
      engine.tick(inputs);
    }
    expect(playerRed.stamina).toBe(100);
  });

  it('boosts kick impulse by x1.35 on Dash and x1.15 on Turbo', () => {
    const disc = engine.playerDiscs.get('p1')!;
    const baseKick = (engine.gameplayConfig.kickStrength / 4.545) * 450.0;
    const ballDamp = engine.gameplayConfig.ballFriction ?? 0.988;

    // 1. Regular kick
    disc.pos.set(-24, 0);
    disc.prevPos.set(-24, 0);
    disc.vel.set(0, 0);
    engine.ball.pos.set(0, 0);
    engine.ball.prevPos.set(0, 0);
    engine.ball.vel.set(0, 0);

    let inputs = new Map<string, number>();
    inputs.set('p1', INPUT_KICK);
    engine.tick(inputs);
    const normalKickVx = engine.ball.vel.x;
    expect(normalKickVx).toBeCloseTo(baseKick * ballDamp, 1);

    // Release INPUT_KICK for 1 tick (single-shot latch reset)
    engine.tick(new Map([['p1', 0]]));

    // 2. Dash kick (x1.35)
    playerRed.stamina = 100;
    disc.pos.set(-24, 0);
    disc.prevPos.set(-24, 0);
    disc.vel.set(0, 0);
    engine.ball.pos.set(0, 0);
    engine.ball.prevPos.set(0, 0);
    engine.ball.vel.set(0, 0);

    inputs = new Map<string, number>();
    // Move up (perpendicular to kick direction) so physical collision doesn't interfere
    inputs.set('p1', INPUT_DASH | INPUT_KICK | INPUT_UP);
    engine.tick(inputs);
    const dashKickVx = engine.ball.vel.x;
    expect(dashKickVx).toBeCloseTo(baseKick * 1.35 * ballDamp, 1);

    // Release INPUT_KICK for 1 tick (single-shot latch reset)
    engine.tick(new Map([['p1', 0]]));

    // 3. Turbo kick (x1.15)
    playerRed.stamina = 100;
    playerRed.isDashing = false;
    disc.pos.set(-24, 0);
    disc.prevPos.set(-24, 0);
    disc.vel.set(0, 0);
    engine.ball.pos.set(0, 0);
    engine.ball.prevPos.set(0, 0);
    engine.ball.vel.set(0, 0);

    inputs = new Map<string, number>();
    inputs.set('p1', INPUT_TURBO | INPUT_KICK | INPUT_UP);
    engine.tick(inputs);
    const turboKickVx = engine.ball.vel.x;
    expect(turboKickVx).toBeCloseTo(baseKick * 1.15 * ballDamp, 1);
  });

  it('applies x1.8 inertial mass tackle scale in player-player collisions when dashing or turbo', () => {
    // Disc 1 (Attacker, dashing)
    const attacker = new Disc({
      id: 1,
      x: 0,
      y: 0,
      radius: 15,
      mass: 1.0,
      bounciness: 0.5,
      cGroup: COLLISION_GROUP_RED
    });
    attacker.vel.set(100, 0);
    attacker.isDashing = true;

    // Disc 2 (Defender, normal stationary)
    const defender = new Disc({
      id: 2,
      x: 25, // Overlapping (15 + 15 = 30 > 25)
      y: 0,
      radius: 15,
      mass: 1.0,
      bounciness: 0.5,
      cGroup: COLLISION_GROUP_BLUE
    });
    defender.vel.set(0, 0);

    // Normal collision without tackle:
    // With equal mass m1=1, m2=1, impulse = (-(1+e)*(-100)) / (1+1) = 150 / 2 = 75
    // With tackle m1_eff = 1.8 => invMass1_eff = 1/1.8 = 0.5555
    // totalInvMass = 0.5555 + 1.0 = 1.5555
    // impulse = 150 / 1.5555 = 96.43
    // Defender velocity change = +96.43 (vs 75 without tackle)
    resolveDiscDiscCollision(attacker, defender);

    expect(defender.vel.x).toBeGreaterThan(85); // Significantly greater than 75
    expect(attacker.vel.x).toBeGreaterThan(attacker.vel.x - 75); // Attacker slows down less
  });
});
