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
    expect((misalignedOut.inputMask ?? 0) & INPUT_KICK).toBe(0);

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
    expect((alignedOut.inputMask ?? 0) & INPUT_KICK).toBeTruthy();
    expect(
      ((alignedOut.inputMask ?? 0) & INPUT_MAGNUS_LEFT) !== 0 ||
        ((alignedOut.inputMask ?? 0) & INPUT_MAGNUS_RIGHT) !== 0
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
    expect((kickBottomOut.inputMask ?? 0) & INPUT_KICK).toBeTruthy();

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
    expect((reAimTopOut.inputMask ?? 0) & INPUT_KICK).toBe(0);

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
    expect((easyOut.inputMask ?? 0) & INPUT_TURBO).toBe(0);
    expect((hardOut.inputMask ?? 0) & INPUT_TURBO).toBeTruthy();
  });

  it('produces deterministic, scratch-isolated outputs across all roles, difficulties, and near/far ball positions', () => {
    const roles = ['GK', 'DFC', 'MC', 'ST'] as const;
    const difficulties = ['easy', 'medium', 'hard'] as const;
    const teams = ['red', 'blue'] as const;

    const fullRoster = [
      {
        id: 1,
        team: 'red' as const,
        x: -490,
        y: 10,
        vx: 0,
        vy: 0,
        radius: 15,
        position: 'GK' as const
      },
      {
        id: 2,
        team: 'red' as const,
        x: -280,
        y: -80,
        vx: 10,
        vy: -5,
        radius: 15,
        position: 'DFC' as const
      },
      {
        id: 3,
        team: 'red' as const,
        x: -40,
        y: 40,
        vx: 15,
        vy: 10,
        radius: 15,
        position: 'MC' as const
      },
      {
        id: 4,
        team: 'red' as const,
        x: 240,
        y: -30,
        vx: 20,
        vy: 0,
        radius: 15,
        position: 'ST' as const
      },
      {
        id: 5,
        team: 'blue' as const,
        x: 490,
        y: -15,
        vx: 0,
        vy: 0,
        radius: 15,
        position: 'GK' as const
      },
      {
        id: 6,
        team: 'blue' as const,
        x: 290,
        y: 70,
        vx: -10,
        vy: 5,
        radius: 15,
        position: 'DFC' as const
      },
      {
        id: 7,
        team: 'blue' as const,
        x: 50,
        y: -60,
        vx: -15,
        vy: -10,
        radius: 15,
        position: 'MC' as const
      },
      {
        id: 8,
        team: 'blue' as const,
        x: -230,
        y: 20,
        vx: -20,
        vy: 0,
        radius: 15,
        position: 'ST' as const
      }
    ];

    const ballStates = [
      { ballX: -460, ballY: 12, ballVx: -10, ballVy: 5, isKickoff: false, currentTick: 14 },
      { ballX: -20, ballY: 35, ballVx: 45, ballVy: -20, isKickoff: false, currentTick: 32 },
      { ballX: 260, ballY: -25, ballVx: 20, ballVy: 15, isKickoff: false, currentTick: 64 },
      { ballX: 390, ballY: 140, ballVx: 10, ballVy: 10, isKickoff: false, currentTick: 96 },
      { ballX: 0, ballY: 0, ballVx: 0, ballVy: 0, isKickoff: true, currentTick: 1 }
    ];

    // Verify deterministic repeatability across the entire role x difficulty x team x ball-position matrix
    for (const ball of ballStates) {
      const ctx = makeBaseCtx({ ...ball, players: fullRoster });
      for (const team of teams) {
        const teamPlayers = fullRoster.filter((p) => p.team === team);
        for (const p of teamPlayers) {
          for (const role of roles) {
            for (const difficulty of difficulties) {
              const cfg = { id: p.id, team, position: role, difficulty };
              const first = computeBotInput(p, cfg, 80, ctx);
              const second = computeBotInput(p, cfg, 80, ctx);
              expect(second).toEqual(first);
              expect(Number.isFinite(first.aimThrottle)).toBe(true);
              if (first.aimAngle !== null) {
                expect(Number.isFinite(first.aimAngle)).toBe(true);
              }
            }
          }
        }
      }
    }

    // Verify non-chasing GK still kicks when ball rolls into kick range (and suppresses kick on kickoff)
    const gkBot = {
      id: 1,
      team: 'red' as const,
      x: -489,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'GK' as const
    };
    const closerTeammate = {
      id: 2,
      team: 'red' as const,
      x: -450,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'DFC' as const
    };
    const openForward = {
      id: 3,
      team: 'red' as const,
      x: -100,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'ST' as const
    };
    // Fast ball moving away so GK emergencySweep is false (shouldChaseBall === false), yet ball is within kickRange
    const gkKickRangeCtx = makeBaseCtx({
      ballX: -463,
      ballY: 0,
      ballVx: 120,
      ballVy: 0,
      isKickoff: false,
      players: [gkBot, closerTeammate, openForward]
    });
    const gkKickOut = computeBotInput(
      gkBot,
      { id: 1, team: 'red', position: 'GK', difficulty: 'hard' },
      100,
      gkKickRangeCtx
    );
    expect((gkKickOut.inputMask ?? 0) & INPUT_KICK).toBeTruthy();

    const gkKickoffOut = computeBotInput(
      gkBot,
      { id: 1, team: 'red', position: 'GK', difficulty: 'hard' },
      100,
      { ...gkKickRangeCtx, isKickoff: true }
    );
    expect((gkKickoffOut.inputMask ?? 0) & INPUT_KICK).toBe(0);

    // Verify scratch arrays do not leak stale players between a large-roster call and a solo-player call
    const soloBot = {
      id: 99,
      team: 'red' as const,
      x: 220,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 15,
      position: 'ST' as const
    };
    const soloCtx = makeBaseCtx({ ballX: 250, ballY: 0, players: [soloBot] });
    const soloCfg = {
      id: 99,
      team: 'red' as const,
      position: 'ST' as const,
      difficulty: 'hard' as const
    };
    const beforeLargeRoster = computeBotInput(soloBot, soloCfg, 100, soloCtx);
    computeBotInput(
      fullRoster[3]!,
      { id: 4, team: 'red', position: 'ST', difficulty: 'hard' },
      100,
      makeBaseCtx({ ballX: 260, ballY: -25, players: fullRoster })
    );
    const afterLargeRoster = computeBotInput(soloBot, soloCfg, 100, soloCtx);
    expect(afterLargeRoster).toEqual(beforeLargeRoster);
  });

  it('runs deterministic 11v11 multi-tick bot evaluation efficiently with off-ball lazy gating', () => {
    const redFormation: Array<['GK' | 'DFC' | 'MC' | 'ST', number, number]> = [
      ['GK', -1290, 15],
      ['DFC', -900, -260],
      ['DFC', -860, -80],
      ['DFC', -860, 110],
      ['DFC', -910, 290],
      ['MC', -350, -300],
      ['MC', -260, -60],
      ['MC', -280, 140],
      ['MC', -340, 320],
      ['ST', 320, -140],
      ['ST', 410, 160]
    ];
    const blueFormation: Array<['GK' | 'DFC' | 'MC' | 'ST', number, number]> = [
      ['GK', 1290, -25],
      ['DFC', 900, -280],
      ['DFC', 850, -90],
      ['DFC', 860, 95],
      ['DFC', 910, 270],
      ['MC', 340, -310],
      ['MC', 250, -70],
      ['MC', 270, 130],
      ['MC', 350, 300],
      ['ST', -310, -150],
      ['ST', -420, 140]
    ];

    let nextId = 1;
    const players = [
      ...redFormation.map(([position, x, y]) => ({
        id: nextId++,
        team: 'red' as const,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 15,
        position
      })),
      ...blueFormation.map(([position, x, y]) => ({
        id: nextId++,
        team: 'blue' as const,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 15,
        position
      }))
    ];
    const configs = players.map((p) => ({
      id: p.id,
      team: p.team,
      position: p.position,
      difficulty: 'hard' as const
    }));

    const runMultiTick = (ticks: number) => {
      const ctx: BotDecisionContext = {
        ballX: 0,
        ballY: 0,
        ballVx: 35,
        ballVy: -18,
        ballRadius: 10,
        halfWidth: 1350,
        halfHeight: 600,
        goalHalfHeight: 142.5,
        kickMargin: 4,
        currentTick: 0,
        isKickoff: false,
        players
      };
      let maskChecksum = 0;
      let angleChecksum = 0;
      const start = performance.now();
      for (let t = 0; t < ticks; t++) {
        ctx.currentTick = t;
        ctx.ballX = Math.sin(t * 0.05) * 900;
        ctx.ballY = Math.cos(t * 0.07) * 350;
        for (let i = 0; i < players.length; i++) {
          const out = computeBotInput(players[i]!, configs[i]!, 80, ctx);
          maskChecksum += (out.inputMask ?? 0) * (i + 1);
          if (out.aimAngle != null) {
            angleChecksum += out.aimAngle;
          }
        }
      }
      return { maskChecksum, angleChecksum, elapsedMs: performance.now() - start };
    };

    const runA = runMultiTick(300);
    const runB = runMultiTick(300);
    expect(runA.maskChecksum).toBe(runB.maskChecksum);
    expect(runA.angleChecksum).toBe(runB.angleChecksum);
    expect(runA.elapsedMs).toBeLessThan(2000);
  });
});
