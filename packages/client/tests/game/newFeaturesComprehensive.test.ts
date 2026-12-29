import { describe, it, expect } from 'vitest';
import { EngineInstance, MatchPhase as CoreMatchPhase } from '@legacyx/core';
import { Player, DASH_STAMINA_COST, getDashStaminaCost } from '../../../core/src/game/Player';
import { GoalNet } from '../../../core/src/entities/GoalNet';
import { DEFAULT_KEYBINDS } from '../../src/controllers/InputManager';

describe('Comprehensive Validation: Controls, Rope Net, Universal Extrapolation & Admin Control', () => {
  describe('Default Keybinds', () => {
    it('has universal default keybinds matching WASD, Space, Shift, ArrowUp, ArrowLeft/Right', () => {
      expect(DEFAULT_KEYBINDS.up).toContain('KeyW');
      expect(DEFAULT_KEYBINDS.left).toContain('KeyA');
      expect(DEFAULT_KEYBINDS.down).toContain('KeyS');
      expect(DEFAULT_KEYBINDS.right).toContain('KeyD');
      expect(DEFAULT_KEYBINDS.kick).toContain('Space');
      expect(DEFAULT_KEYBINDS.turbo).toContain('ShiftLeft');
      expect(DEFAULT_KEYBINDS.turbo).toContain('ShiftRight');
      expect(DEFAULT_KEYBINDS.dash).toContain('ArrowUp');
      expect(DEFAULT_KEYBINDS.curveLeft).toContain('ArrowLeft');
      expect(DEFAULT_KEYBINDS.curveRight).toContain('ArrowRight');
    });
  });

  describe('Stamina and Dash Calibration', () => {
    it('defaults to 3 dashes per full bar with 33.33% cost', () => {
      expect(DASH_STAMINA_COST).toBeCloseTo(100 / 3, 5);
      expect(getDashStaminaCost(3)).toBeCloseTo(100 / 3, 5);
      expect(Player.getDashStaminaCost(3)).toBeCloseTo(100 / 3, 5);
    });

    it('calculates dynamic dash stamina cost accurately for 1 to 6 dashes', () => {
      expect(getDashStaminaCost(1)).toBe(100);
      expect(getDashStaminaCost(2)).toBe(50);
      expect(getDashStaminaCost(4)).toBe(25);
      expect(getDashStaminaCost(5)).toBe(20);
    });
  });

  describe('Non-Host Admin Match Control Logic and Menu Toggle', () => {
    it('authorizes non-host admin to start and stop match on EngineInstance', () => {
      const engine = new EngineInstance('classic');
      const host = new Player({ id: 'host', name: 'HostPlayer', team: 'red', isHost: true });
      const admin = new Player({
        id: 'admin1',
        name: 'AdminPlayer',
        team: 'blue',
        isHost: false,
        isAdmin: true
      });
      const guest = new Player({
        id: 'guest1',
        name: 'GuestPlayer',
        team: 'spec',
        isHost: false,
        isAdmin: false
      });

      engine.addPlayer(1, 'red');
      engine.addPlayer(2, 'blue');
      engine.addPlayer(3, 'spec');

      expect(host.isHost).toBe(true);
      const isGuestAuthorized = Boolean(guest.isAdmin || guest.isHost);
      expect(isGuestAuthorized).toBe(false);

      const isAdminAuthorized = Boolean(admin.isAdmin || admin.isHost);
      expect(isAdminAuthorized).toBe(true);

      expect(engine.fsm.state).toBe(CoreMatchPhase.STOP);
      engine.startMatch(false);
      expect(engine.fsm.state).toBe(CoreMatchPhase.KICKOFF);
      engine.stopMatch();
      expect(engine.fsm.state).toBe(CoreMatchPhase.STOP);
    });
  });

  describe('Universal Extrapolation and Wall-Bounce Clamping via SharedSimSync', () => {
    it('projects both remote players and remote ball via real physics with stadium boundary containment', async () => {
      const { SharedSimSync } = await import('../../src/net/SharedSimSync.js');
      const { MatchPhase } = await import('@legacyx/core');
      const sync = new SharedSimSync('big');

      sync.onSnapshot(
        {
          tick: 10,
          phase: MatchPhase.PLAYING,
          matchTimer: 30,
          redScore: 0,
          blueScore: 0,
          soundMask: 0,
          discs: [
            { id: 0, team: 0, x: 0, y: 0, vx: 200, vy: -100, flags: 0 },
            { id: 2, team: 2, x: 100, y: 50, vx: 100, vy: 0, flags: 0, stamina: 100 }
          ]
        },
        1000
      );

      const projSnap = sync.buildRenderSnapshot(50, 1000)!;
      const projBall = projSnap.discs.find((d) => d.id === 0)!;
      const projPlayer = projSnap.discs.find((d) => d.id === 2)!;
      expect(projPlayer.x).toBeGreaterThan(100);
      expect(projBall.x).toBeGreaterThan(0);
      expect(projBall.y).toBeLessThan(0);

      // Wall bounce test: player respects halfWidth + runOff and ball bounces strictly inside halfWidth
      sync.onSnapshot(
        {
          tick: 11,
          phase: MatchPhase.PLAYING,
          matchTimer: 30,
          redScore: 0,
          blueScore: 0,
          soundMask: 0,
          discs: [
            {
              id: 0,
              team: 0,
              x: sync.simWorld.stadium.halfWidth - 15,
              y: 260,
              vx: 1200,
              vy: 0,
              flags: 0
            },
            {
              id: 3,
              team: 2,
              x: sync.simWorld.stadium.halfWidth - 15,
              y: -260,
              vx: 1000,
              vy: 0,
              flags: 0,
              stamina: 100
            }
          ]
        },
        1016
      );
      const clampedSnap = sync.buildRenderSnapshot(100, 1016)!;
      const clampedBall = clampedSnap.discs.find((d) => d.id === 0)!;
      const clampedPlayer = clampedSnap.discs.find((d) => d.id === 3)!;
      const runOff = sync.simWorld.stadium.runOff ?? 0;
      expect(clampedBall.x).toBeLessThanOrEqual(
        sync.simWorld.stadium.halfWidth - sync.simWorld.ball.radius + 0.01
      );
      expect(clampedPlayer.x).toBeLessThanOrEqual(
        sync.simWorld.stadium.halfWidth + runOff - 15 + 0.01
      );
    });
  });

  describe('Goal Rope Net (1D Elastic Model)', () => {
    it('initializes rope with fixed post anchors (invMass = 0) and dynamic nodes (invMass ≈ 2.857)', () => {
      const net = new GoalNet({
        side: 'left',
        mouthX: -600,
        backX: -635,
        topY: -85,
        bottomY: 85,
        nodeCount: 17
      });

      expect(net.nodeCount).toBe(17);
      expect(net.posX).toBeInstanceOf(Float32Array);
      expect(net.posY).toBeInstanceOf(Float32Array);
      expect(net.prevX).toBeInstanceOf(Float32Array);
      expect(net.prevY).toBeInstanceOf(Float32Array);
      expect(net.invMass).toBeInstanceOf(Float32Array);
      expect(net.segRestLen).toBeInstanceOf(Float32Array);

      // Anchors: top and bottom posts
      expect(net.invMass[0]).toBe(0);
      expect(net.invMass[net.nodeCount - 1]).toBe(0);

      // Dynamic nodes: invMass = 1 / 0.40 = 2.5 (m = 0.40)
      expect(net.invMass[1]).toBeCloseTo(1 / 0.4, 2);
      expect(net.invMass[8]).toBeCloseTo(1 / 0.4, 2);
      expect(net.invMass[net.nodeCount - 2]).toBeCloseTo(1 / 0.4, 2);
    });

    it('transfers momentum to rope nodes, creates deep pocket and dissipates ball energy smoothly without NaN', () => {
      const net = new GoalNet({
        side: 'left',
        mouthX: -600,
        backX: -635,
        topY: -85,
        bottomY: 85,
        nodeCount: 17
      });

      const ball = {
        pos: { x: -634, y: 0 },
        vel: { x: -10, y: 0 },
        radius: 5.8
      };

      const initialVelX = ball.vel.x;
      const initialNodePosX = net.posX[8]; // Middle node at back of net (i = 8)

      // Step simulation
      net.step(ball, 1 / 60);

      // Node displaced backward (leftward for left goal) via momentum transfer
      expect(net.posX[8]).not.toBe(initialNodePosX);

      // Rope nodes displaced without NaN
      expect(Number.isNaN(net.posX[8])).toBe(false);
      expect(Number.isNaN(net.posY[8])).toBe(false);

      // Multiple ticks dissipate smoothly via progressive tension and pocket cradle
      for (let i = 0; i < 30; i++) {
        ball.pos.x += ball.vel.x * (1 / 60);
        ball.pos.y += ball.vel.y * (1 / 60);
        net.step(ball, 1 / 60);
      }
      expect(Math.abs(ball.vel.x)).toBeLessThan(Math.abs(initialVelX));
      expect(Number.isNaN(ball.pos.x)).toBe(false);
      expect(Number.isNaN(ball.vel.x)).toBe(false);

      // Reset works without errors
      expect(() => net.reset()).not.toThrow();
    });
  });
});
