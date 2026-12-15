import { describe, it, expect } from 'vitest';
import {
  DEFAULT_GAMEPLAY_CONFIG,
  GAMEPLAY_PRESETS,
  createStadium,
  STADIUM_PRESETS,
  computeBotInput,
  INPUT_KICK,
  INPUT_TURBO,
  INPUT_MAGNUS_LEFT,
  INPUT_MAGNUS_RIGHT,
  type BotDecisionContext
} from '../src/index';

describe('Haxball-Calibrated Default Physics, +35% Goals & 7v7/11v11 Stadiums', () => {
  it('uses Haxball-calibrated balanced defaults with Turbo/Dash/Magnus active', () => {
    expect(DEFAULT_GAMEPLAY_CONFIG.playerMaxSpeed).toBe(2.6);
    expect(DEFAULT_GAMEPLAY_CONFIG.playerSpeed).toBe(0.93);
    expect(DEFAULT_GAMEPLAY_CONFIG.playerAcceleration).toBe(0.09);
    expect(DEFAULT_GAMEPLAY_CONFIG.kickingAcceleration).toBe(0.09);
    expect(DEFAULT_GAMEPLAY_CONFIG.playerFriction).toBe(0.96);
    expect(DEFAULT_GAMEPLAY_CONFIG.ballRadius).toBe(10.0);
    expect(DEFAULT_GAMEPLAY_CONFIG.ballMass).toBe(3.0);
    expect(DEFAULT_GAMEPLAY_CONFIG.turboStaminaDrain).toBe(15);
    expect(DEFAULT_GAMEPLAY_CONFIG.staminaRechargeDelay).toBe(0.1);
    expect(DEFAULT_GAMEPLAY_CONFIG.staminaRegenMoving).toBe(true);
    expect(DEFAULT_GAMEPLAY_CONFIG.staminaRegenMovingRate).toBe(25);
    expect(DEFAULT_GAMEPLAY_CONFIG.playerMass).toBe(2.0);
    expect(DEFAULT_GAMEPLAY_CONFIG.ballRestitution).toBe(0.5);
    expect(DEFAULT_GAMEPLAY_CONFIG.ballFriction).toBe(0.99);
    expect(DEFAULT_GAMEPLAY_CONFIG.kickStrength).toBe(3.5);
    expect(DEFAULT_GAMEPLAY_CONFIG.kickMargin).toBe(4.0);
    expect(DEFAULT_GAMEPLAY_CONFIG.dashDistance).toBe(42.0);
    expect(DEFAULT_GAMEPLAY_CONFIG.turboEnabled).toBe(true);
    expect(DEFAULT_GAMEPLAY_CONFIG.dashEnabled).toBe(true);
    expect(DEFAULT_GAMEPLAY_CONFIG.magnusEnabled).toBe(true);
    expect(GAMEPLAY_PRESETS.competitive.config.playerMaxSpeed).toBe(2.6);
  });

  it('includes 7v7 and 11v11 stadiums and applies +35% goal widths across all presets', () => {
    expect(STADIUM_PRESETS['1v1']?.goalWidth).toBe(162);
    expect(STADIUM_PRESETS['2v2']?.goalWidth).toBe(176);
    expect(STADIUM_PRESETS['3v3']?.goalWidth).toBe(189);
    expect(STADIUM_PRESETS['4v4']?.goalWidth).toBe(216);
    expect(STADIUM_PRESETS['af3v3']?.goalWidth).toBe(176);

    const s7 = createStadium('7v7');
    expect(s7.width).toBe(2100);
    expect(s7.height).toBe(940);
    expect(s7.goalSize).toBe(245);
    expect(s7.goalDepth).toBe(40);

    const s11 = createStadium('11v11');
    expect(s11.width).toBe(2700);
    expect(s11.height).toBe(1200);
    expect(s11.goalSize).toBe(285);
    expect(s11.goalDepth).toBe(45);
  });
});

describe('BotAI Intelligence: Finishing Accuracy, Lane-Clear Passing & Difficulty Tiers', () => {
  function makeBaseCtx(overrides: Partial<BotDecisionContext> = {}): BotDecisionContext {
    return {
      ballX: 250,
      ballY: 0,
      ballVx: 0,
      ballVy: 0,
      ballRadius: 10,
      halfWidth: 520,
      halfHeight: 240,
      goalHalfHeight: 88,
      kickMargin: 4,
      currentTick: 10,
      isKickoff: false,
      players: [],
      ...overrides
    };
  }

  it('hard ST aligns strictly with the open goal mouth before kicking and applies Magnus on angled shots', () => {
    const misalignedBot = {
      id: 2,
      team: 'red' as const,
      x: 242,
      y: -15,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'ST' as const
    };
    const ctxMisaligned = makeBaseCtx({
      ballX: 252,
      ballY: 12,
      players: [
        misalignedBot,
        { id: 9, team: 'blue', x: 495, y: 10, vx: 0, vy: 0, radius: 15, position: 'GK' }
      ]
    });

    const misalignedOut = computeBotInput(
      misalignedBot,
      { id: 2, team: 'red', position: 'ST', difficulty: 'hard' },
      100,
      ctxMisaligned
    );
    expect(misalignedOut.inputMask & INPUT_KICK).toBe(0);

    const alignedBot = {
      id: 2,
      team: 'red' as const,
      x: 230,
      y: 78,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'ST' as const
    };
    const ctxAligned = makeBaseCtx({
      ballX: 250,
      ballY: 60,
      players: [
        alignedBot,
        { id: 9, team: 'blue', x: 495, y: 55, vx: 0, vy: 0, radius: 15, position: 'GK' }
      ]
    });
    const alignedOut = computeBotInput(
      alignedBot,
      { id: 2, team: 'red', position: 'ST', difficulty: 'hard' },
      100,
      ctxAligned
    );
    expect(alignedOut.inputMask & INPUT_KICK).toBeTruthy();
    expect(
      (alignedOut.inputMask & INPUT_MAGNUS_LEFT) !== 0 ||
        (alignedOut.inputMask & INPUT_MAGNUS_RIGHT) !== 0
    ).toBe(true);
  });

  it('prefers open teammate over opponent-blocked lane and scales Turbo across difficulties', () => {
    // mcBot is pre-aligned at (-208, -9) behind ball (-185, 0) along pass vector toward openMate (110, 120)
    const mcBot = {
      id: 3,
      team: 'red' as const,
      x: -208,
      y: -9,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'MC' as const
    };
    const topMate = {
      id: 4,
      team: 'red' as const,
      x: 50,
      y: -120,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'ST' as const
    };
    const bottomMate = {
      id: 5,
      team: 'red' as const,
      x: 110,
      y: 120,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'ST' as const
    };
    const oppBlockingTop = {
      id: 10,
      team: 'blue' as const,
      x: -70,
      y: -60,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'DFC' as const
    };
    const ctxClearBottom = makeBaseCtx({
      ballX: -185,
      ballY: 0,
      players: [mcBot, topMate, bottomMate, oppBlockingTop]
    });

    // Bottom lane is clear -> bot is aligned to bottomMate and kicks!
    const kickBottomOut = computeBotInput(
      mcBot,
      { id: 3, team: 'red', position: 'MC', difficulty: 'hard' },
      100,
      ctxClearBottom
    );
    expect(kickBottomOut.inputMask & INPUT_KICK).toBeTruthy();

    // Flip opponent onto bottom lane -> bot now selects topMate (-Y) so current alignment refuses kick & orbits
    const oppBlockingBottom = {
      id: 10,
      team: 'blue' as const,
      x: -35,
      y: 61,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'DFC' as const
    };
    const ctxClearTop = makeBaseCtx({
      ballX: -185,
      ballY: 0,
      players: [mcBot, topMate, bottomMate, oppBlockingBottom]
    });
    const reAimTopOut = computeBotInput(
      mcBot,
      { id: 3, team: 'red', position: 'MC', difficulty: 'hard' },
      100,
      ctxClearTop
    );
    expect(reAimTopOut.inputMask & INPUT_KICK).toBe(0);

    // Sprint chase comparison: easy never triggers turbo, hard does when stamina > 20
    const distantCtx = makeBaseCtx({
      ballX: 250,
      ballY: 0,
      players: [mcBot]
    });
    const easyOut = computeBotInput(
      mcBot,
      { id: 3, team: 'red', position: 'MC', difficulty: 'easy' },
      100,
      distantCtx
    );
    const hardOut = computeBotInput(
      mcBot,
      { id: 3, team: 'red', position: 'MC', difficulty: 'hard' },
      100,
      distantCtx
    );
    expect(easyOut.inputMask & INPUT_TURBO).toBe(0);
    expect(hardOut.inputMask & INPUT_TURBO).toBeTruthy();
  });
});
