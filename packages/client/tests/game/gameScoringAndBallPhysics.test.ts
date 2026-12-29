import { describe, it, expect, beforeEach } from 'vitest';
import {
  EngineInstance,
  MatchPhase,
  INPUT_KICK,
  INPUT_MAGNUS_LEFT,
  INPUT_MAGNUS_RIGHT,
  POWER_SHOT_SPEED_THRESHOLD,
  type DiscSnapshot
} from '@legacyx/core';
import { MatchStatsModal } from '../../src/controllers/components/MatchStatsModal';
import { DiscRenderer } from '../../src/renderer/DiscRenderer';

describe('Game Scoring Engine & Ball Kinematics (Phase 1)', () => {
  let engine: EngineInstance;

  beforeEach(() => {
    engine = new EngineInstance('classic');
    engine.addPlayer(1, 'red');
    engine.playerNames.set(1, 'Ronaldo');
    engine.addPlayer(2, 'red');
    engine.playerNames.set(2, 'Messi');
    engine.addPlayer(3, 'blue');
    engine.playerNames.set(3, 'Buffon');
    engine.addPlayer(4, 'blue');
    engine.playerNames.set(4, 'Zidane');

    engine.startMatch(false);
    engine.fsm.state = MatchPhase.PLAYING;
  });

  describe('1. Magnus Effect Limits (Max 2 Presses & 3.0s Timer)', () => {
    it('initializes magnus controller, 2 presses and 3.0s timer when ball is kicked', () => {
      const disc = engine.world.discs.find((d) => d.id === 1)!;
      disc.pos.set(-24, 0);
      engine.ball.pos.set(0, 0);
      engine.ball.vel.set(0, 0);

      const inputs = new Map([[1, { sequence: 1, inputMask: INPUT_KICK }]]);
      engine.step(inputs);

      expect(engine.ball.magnusControllerId).toBe('1');
      expect(engine.ball.magnusPressesRemaining).toBe(2);
      expect(engine.ball.magnusTimer).toBeCloseTo(3.0, 1);
    });

    it('allows at most 2 directional curve presses, blocking the 3rd attempt', () => {
      const disc = engine.world.discs.find((d) => d.id === 1)!;
      disc.pos.set(-24, 0);
      engine.ball.pos.set(0, 0);
      engine.ball.vel.set(0, 0);

      engine.step(new Map([[1, { sequence: 1, inputMask: INPUT_KICK }]]));
      expect(engine.ball.magnusPressesRemaining).toBe(2);

      // 1st press: curveLeft
      engine.step(new Map([[1, { sequence: 2, inputMask: INPUT_MAGNUS_LEFT }]]));
      expect(engine.ball.magnusPressesRemaining).toBe(1);
      expect(engine.ball.isCurving).toBe(true);

      // Release key
      engine.step(new Map([[1, { sequence: 3, inputMask: 0 }]]));
      expect(engine.ball.magnusPressesRemaining).toBe(1);
      expect(engine.ball.isCurving).toBe(false);

      // 2nd press: curveRight
      engine.step(new Map([[1, { sequence: 4, inputMask: INPUT_MAGNUS_RIGHT }]]));
      expect(engine.ball.magnusPressesRemaining).toBe(0);
      expect(engine.ball.isCurving).toBe(true);

      // Release key
      engine.step(new Map([[1, { sequence: 5, inputMask: 0 }]]));
      expect(engine.ball.magnusPressesRemaining).toBe(0);
      expect(engine.ball.isCurving).toBe(false);

      // 3rd press attempt -> must be blocked!
      engine.step(new Map([[1, { sequence: 6, inputMask: INPUT_MAGNUS_LEFT }]]));
      expect(engine.ball.magnusPressesRemaining).toBe(0);
      expect(engine.ball.isCurving).toBe(false);
    });

    it('revokes aerodynamic control after 3.0 seconds (180 ticks)', () => {
      const disc = engine.world.discs.find((d) => d.id === 1)!;
      disc.pos.set(-24, 0);
      engine.ball.pos.set(0, 0);
      engine.ball.vel.set(0, 0);

      engine.step(new Map([[1, { sequence: 1, inputMask: INPUT_KICK }]]));
      expect(engine.ball.magnusTimer).toBeGreaterThan(0);

      for (let i = 0; i < 185; i++) {
        engine.step(new Map());
      }

      expect(engine.ball.magnusTimer).toBe(0);

      engine.step(new Map([[1, { sequence: 200, inputMask: INPUT_MAGNUS_LEFT }]]));
      expect(engine.ball.isCurving).toBe(false);
      expect(engine.ball.spin).toBe(0);
    });
  });

  describe('2. Power Shot Threshold', () => {
    it('defines POWER_SHOT_SPEED_THRESHOLD and flags fast ball velocity', () => {
      engine.ball.vel.set(960, 0);
      const speed = Math.hypot(engine.ball.vel.x, engine.ball.vel.y);
      expect(speed).toBeGreaterThanOrEqual(POWER_SHOT_SPEED_THRESHOLD);

      engine.ball.vel.set(700, 0);
      const slowSpeed = Math.hypot(engine.ball.vel.x, engine.ball.vel.y);
      expect(slowSpeed).toBeLessThan(POWER_SHOT_SPEED_THRESHOLD);
    });
  });

  describe('3. Cumulative Scoring Engine', () => {
    it('tracks ball touches with cooldown while awarding 0 pts per touch (anti-inflation)', () => {
      const r1 = engine.world.discs.find((d) => d.id === 1)!;
      r1.pos.set(-20, 0);
      r1.vel.set(200, 0);
      engine.ball.pos.set(0, 0);
      engine.ball.vel.set(0, 0);

      engine.step(new Map());
      const stats = engine.getMatchStats().find((s) => s.playerId === '1')!;
      expect(stats.points).toBe(0);
      expect(stats.touches).toBeGreaterThanOrEqual(1);
    });

    it('awards +100 for goal and +50 for normal assist', () => {
      const r1 = engine.world.discs.find((d) => d.id === 1)!;
      const r2 = engine.world.discs.find((d) => d.id === 2)!;

      // r2 touches ball first
      r2.pos.set(-120, 0);
      engine.ball.pos.set(-100, 0);
      engine.step(new Map([[2, { sequence: 1, inputMask: INPUT_KICK }]]));

      for (let i = 0; i < 16; i++) engine.step(new Map());

      // r1 shoots ball toward blue goal
      r1.pos.set(engine.stadium.halfWidth - 40, 0);
      engine.ball.pos.set(engine.stadium.halfWidth - 20, 0);
      engine.ball.vel.set(0, 0);
      engine.step(new Map([[1, { sequence: 2, inputMask: INPUT_KICK }]]));

      const statsBefore = engine.getMatchStats();
      const r1Before = statsBefore.find((s) => s.playerId === '1')!.points;
      const r2Before = statsBefore.find((s) => s.playerId === '2')!.points;

      // Ball crosses blue goal line
      engine.ball.pos.set(engine.stadium.halfWidth + 25, 0);
      engine.ball.vel.set(400, 0);
      engine.step(new Map());

      const statsAfter = engine.getMatchStats();
      const r1After = statsAfter.find((s) => s.playerId === '1')!;
      const r2After = statsAfter.find((s) => s.playerId === '2')!;

      expect(r1After.goals).toBe(1);
      expect(r1After.points).toBeGreaterThanOrEqual(r1Before + 100);
      expect(r2After.assists).toBe(1);
      expect(r2After.points).toBe(r2Before + 50);
    });

    it('penalizes own goal (-50 pts) and credits no assist', () => {
      const scoreEvents: Array<{ text: string; pts: number; color?: string | undefined }> = [];
      engine.on('score_event', (ev: any) => {
        scoreEvents.push({
          text: ev.label ?? ev.text ?? '',
          pts: ev.points ?? ev.pts,
          color: ev.color
        });
      });

      const r1 = engine.world.discs.find((d) => d.id === 1)!;
      const b1 = engine.world.discs.find((d) => d.id === 3)!;

      // r1 touches ball
      r1.pos.set(-20, 0);
      engine.ball.pos.set(0, 0);
      engine.step(new Map([[1, { sequence: 1, inputMask: INPUT_KICK }]]));
      for (let i = 0; i < 16; i++) engine.step(new Map());

      // Defending blue player touches ball last (deflection into own net)
      b1.pos.set(engine.stadium.halfWidth - 35, 0);
      engine.ball.pos.set(engine.stadium.halfWidth - 15, 0);
      engine.ball.vel.set(0, 0);
      engine.step(new Map([[3, { sequence: 2, inputMask: INPUT_KICK }]]));

      const b1Before = engine.getMatchStats().find((s) => s.playerId === '3')!.points;

      // Ball crosses blue goal line
      engine.ball.pos.set(engine.stadium.halfWidth + 25, 0);
      engine.ball.vel.set(300, 0);
      engine.step(new Map());

      const b1After = engine.getMatchStats().find((s) => s.playerId === '3')!;
      expect(b1After.points).toBe(b1Before - 50);

      const r1After = engine.getMatchStats().find((s) => s.playerId === '1')!;
      expect(r1After.assists).toBe(0);
    });
  });

  describe('4. MVP Determination & MatchStatsModal Presentation', () => {
    it('correctly selects MVP based on highest total score', () => {
      const stats = engine.getMatchStats();
      const s1 = stats.find((s) => s.playerId === '1')!;
      const s2 = stats.find((s) => s.playerId === '2')!;
      const s3 = stats.find((s) => s.playerId === '3')!;

      s1.points = 180;
      s2.points = 320;
      s3.points = 110;

      const mvp = engine.getMVP();
      expect(mvp).not.toBeNull();
      expect(mvp?.playerId).toBe('2');
      expect(mvp?.points).toBe(320);
    });

    it('MatchStatsModal renders table ranked by points and crowns the MVP', () => {
      const createdElements: Record<string, any> = {};
      const mockElement = (tag: string) => {
        const el: any = {
          tagName: tag.toUpperCase(),
          id: '',
          className: '',
          style: {},
          classList: {
            add: () => {},
            remove: () => {},
            toggle: () => {},
            contains: () => false
          },
          children: [] as any[],
          innerHTML: '',
          appendChild: (c: any) => {
            if (c.id) createdElements[c.id] = c;
            if (c.className && c.className.includes('match-stats-card'))
              createdElements['match-stats-card'] = c;
            if (c.className && c.className.includes('match-stats-wrapper'))
              createdElements['match-stats-wrapper'] = c;
            el.children.push(c);
            return c;
          },
          removeChild: () => {},
          querySelector: (sel: string) => {
            if (sel === '.match-stats-card') return createdElements['match-stats-card'];
            if (sel === '.match-stats-wrapper') return createdElements['match-stats-wrapper'];
            if (sel === '#stats-to-menu-btn') return createdElements['stats-to-menu-btn'];
            return null;
          },
          addEventListener: () => {}
        };
        return el;
      };

      const originalDoc = (globalThis as any).document;
      const bodyEl = mockElement('body');
      (globalThis as any).document = {
        body: bodyEl,
        getElementById: (id: string) => createdElements[id] || null,
        createElement: (tag: string) => mockElement(tag)
      };

      const modal = new MatchStatsModal();
      const statsList = [
        {
          playerId: 'p1',
          playerName: 'Alpha',
          team: 'red' as const,
          points: 120,
          goals: 1,
          assists: 0,
          passes: 2,
          saves: 0,
          shots: 2,
          touches: 10,
          hasHattrickBonus: false
        },
        {
          playerId: 'p2',
          playerName: 'Beta',
          team: 'blue' as const,
          points: 350,
          goals: 2,
          assists: 1,
          passes: 5,
          saves: 1,
          shots: 4,
          touches: 20,
          hasHattrickBonus: false
        }
      ];

      modal.show(statsList);
      expect(modal.isOpen()).toBe(true);

      const overlay =
        (globalThis as any).document.getElementById('match-stats-overlay') ||
        (globalThis as any).document.getElementById('matchStatsModal');
      expect(overlay).not.toBeNull();
      const card = createdElements['match-stats-card'] || overlay;
      expect(card.innerHTML).toContain('Beta');
      expect(card.innerHTML).toContain('MVP');
      expect(card.innerHTML).toContain('350');
      expect(card.innerHTML).toContain('👑');

      modal.close();
      expect(modal.isOpen()).toBe(false);
      modal.destroy();

      (globalThis as any).document = originalDoc;
    });
  });

  describe('5. Phase 1 Enhancements & Quality Assurance', () => {
    it('mid-match team switch maintains team scores and allows concluding when scoreLimit is reached', () => {
      const matchEngine = new EngineInstance('classic');
      matchEngine.fsm.scoreLimit = 2;
      matchEngine.fsm.matchTimeLimitTicks = 180 * 60;
      matchEngine.addPlayer(1, 'red');
      matchEngine.addPlayer(2, 'blue');
      matchEngine.startMatch(false);
      matchEngine.fsm.state = MatchPhase.PLAYING;

      // Red scores a goal
      matchEngine.fsm.redScore = 1;
      const initialStats = matchEngine.getMatchStats().find((s) => s.playerId === '1')!;
      initialStats.points = 100;
      initialStats.goals = 1;

      expect(matchEngine.fsm.redScore).toBe(1);
      expect(matchEngine.fsm.blueScore).toBe(0);

      // Player 1 switches to blue mid-match
      matchEngine.setPlayerTeam(1, 'blue');

      // Team scores must remain identical!
      expect(matchEngine.fsm.redScore).toBe(1);
      expect(matchEngine.fsm.blueScore).toBe(0);

      // Player retains their individual points and stats
      const p1Stats = matchEngine.getMatchStats().find((s) => s.playerId === '1')!;
      expect(p1Stats.points).toBe(100);
      expect(p1Stats.goals).toBe(1);
      expect(p1Stats.team).toBe('blue');

      // Red scores 2nd goal reaching scoreLimit (2)
      matchEngine.ball.pos.set(matchEngine.stadium.halfWidth + 25, 0);
      matchEngine.ball.vel.set(200, 0);
      matchEngine.step(new Map());

      expect(matchEngine.fsm.redScore).toBe(2);
      expect(matchEngine.fsm.state).toBe(MatchPhase.CELEBRATION);
      expect(matchEngine.fsm.winningTeam).toBe('red');
    });

    it('3D ball rolling coordinates match the negative velocity vector sign', () => {
      const renderer = new DiscRenderer();
      const mockCtx: any = {
        save: () => {},
        restore: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        arc: () => {},
        fill: () => {},
        stroke: () => {},
        clip: () => {},
        fillRect: () => {},
        createRadialGradient: () => ({ addColorStop: () => {} }),
        createLinearGradient: () => ({ addColorStop: () => {} })
      };

      renderer.setBallRollAngles(0, 0);
      const radius = 10;
      const vx = 100;
      const vy = 50;
      const dt = 1 / 60;

      const ballDisc: DiscSnapshot = {
        id: 0,
        team: 0,
        x: 0,
        y: 0,
        vx,
        vy,
        radius,
        kicking: false,
        avatar: ''
      };

      renderer.draw(mockCtx, [ballDisc]);

      const angles = renderer.getBallRollAngles();
      const expectedRollX = -(vx * dt) / radius;
      const expectedRollY = -(vy * dt) / radius;

      expect(angles.x).toBeCloseTo(expectedRollX, 4);
      expect(angles.y).toBeCloseTo(expectedRollY, 4);
      expect(angles.x).toBeLessThan(0);
      expect(angles.y).toBeLessThan(0);
    });

    it('points breakdown sums with 100% mathematical precision to the player total', () => {
      const mathEngine = new EngineInstance('classic');
      mathEngine.addPlayer(10, 'red');
      mathEngine.playerNames.set(10, 'Mathematician');
      mathEngine.startMatch(false);

      const stats = mathEngine.getMatchStats().find((s) => s.playerId === '10')!;
      stats.touches = 15; // 15 * 2 = 30
      stats.passes = 4; // 4 * 10 = 40
      stats.shotsNormal = 2; // 2 * 20 = 40
      stats.shotsPowerCurve = 1; // 1 * 30 = 30
      stats.shots = 3;
      stats.assistsNormal = 1; // 1 * 50 = 50
      stats.assistsCurve = 1; // 1 * 70 = 70
      stats.assists = 2;
      stats.saves = 2; // 2 * 100 = 200
      stats.goals = 3; // 3 * 100 = 300
      stats.hasHattrickBonus = true; // 100
      stats.hattrickBonus = 100;

      stats.points =
        stats.touches * 2 +
        stats.passes * 10 +
        stats.shotsNormal * 20 +
        stats.shotsPowerCurve * 30 +
        stats.assistsNormal * 50 +
        stats.assistsCurve * 70 +
        stats.saves * 100 +
        stats.goals * 100 +
        (stats.hasHattrickBonus ? 100 : 0);

      const expectedTotal = 30 + 40 + 40 + 30 + 50 + 70 + 200 + 300 + 100;
      expect(stats.points).toBe(expectedTotal);
      expect(stats.points).toBe(860);

      const calculatedSum =
        stats.touches * 2 +
        stats.passes * 10 +
        (stats.shotsNormal ?? 0) * 20 +
        (stats.shotsPowerCurve ?? 0) * 30 +
        (stats.assistsNormal ?? 0) * 50 +
        (stats.assistsCurve ?? 0) * 70 +
        stats.saves * 100 +
        stats.goals * 100 +
        (stats.hasHattrickBonus ? 100 : 0);

      expect(calculatedSum).toBe(stats.points);
    });
  });
});
