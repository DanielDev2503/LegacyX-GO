import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MatchState, MatchPhase } from '../../../core/src/game/GameFSM';
import { TeamSelectModal } from '../../src/controllers/components/TeamSelectModal';
import { EngineInstance, MatchPhase as CoreMatchPhase } from '@legacyx/core';
import { SharedSimSync } from '../../src/net/SharedSimSync';

describe('Match Conclusion Flow and Menu Synchronization', () => {
  describe('EngineInstance state propagation on match end', () => {
    it('transitions to STOP when stopMatch is called', () => {
      const engine = new EngineInstance('classic');
      engine.fsm.scoreLimit = 3;
      engine.fsm.matchTimeLimitTicks = 60 * 60;

      engine.startMatch(false);
      expect(engine.fsm.state).toBe(CoreMatchPhase.PLAYING);

      engine.stopMatch();
      expect(engine.fsm.state).toBe(CoreMatchPhase.STOP);
    });

    it('triggers match conclusion when score limit is reached', () => {
      const engine = new EngineInstance('classic');
      engine.fsm.scoreLimit = 1;
      engine.fsm.matchTimeLimitTicks = 60 * 60;
      let winnerResult: 'red' | 'blue' | 'draw' | null = null;

      engine.on('match_end', (payload: { winner: 'red' | 'blue' | 'draw' }) => {
        winnerResult = payload.winner;
      });

      engine.startMatch(false);
      engine.fsm.state = CoreMatchPhase.PLAYING;

      // Score a goal for red team
      engine.ball.pos.set(engine.stadium.halfWidth + 25, 0);
      engine.ball.vel.set(200, 0);
      engine.step(new Map());

      expect(engine.fsm.state).toBe(CoreMatchPhase.CELEBRATION);
      expect(winnerResult).toBeNull();

      // Advance past celebration into STATS
      for (let i = 0; i < 600; i++) {
        engine.step(new Map());
        if ((engine.fsm.state as CoreMatchPhase) === CoreMatchPhase.STATS) break;
      }

      expect(winnerResult).toBe('red');
      expect(engine.fsm.state).toBe(CoreMatchPhase.STATS);
    });
  });

  describe('TeamSelectModal outcome banner and mandatory display on match conclusion', () => {
    let ingameMenuEl: any;
    let outcomeBannerEl: any;
    let returnGameBtnEl: any;
    let classSet: Set<string>;

    beforeEach(() => {
      classSet = new Set<string>(['hidden']);
      ingameMenuEl = {
        classList: {
          add: vi.fn((...cls: string[]) => cls.forEach((c) => classSet.add(c))),
          remove: vi.fn((...cls: string[]) => cls.forEach((c) => classSet.delete(c))),
          contains: vi.fn((cls: string) => classSet.has(cls))
        },
        style: {
          display: 'none',
          pointerEvents: 'none'
        }
      };

      outcomeBannerEl = {
        style: { display: 'none' },
        textContent: ''
      };

      returnGameBtnEl = {
        style: { display: 'none' },
        addEventListener: vi.fn()
      };

      const closeBtnEl = {
        style: { display: '' },
        addEventListener: vi.fn()
      };

      (globalThis as any).document = {
        getElementById: (id: string) => {
          if (id === 'ingame-menu') return ingameMenuEl;
          if (id === 'match-outcome-banner') return outcomeBannerEl;
          if (id === 'btn-return-game') return returnGameBtnEl;
          if (id === 'menu-close-btn') return closeBtnEl;
          return null;
        },
        querySelectorAll: () => [],
        querySelector: () => null,
        createElement: () => ({
          className: '',
          appendChild: vi.fn(),
          setAttribute: vi.fn(),
          addEventListener: vi.fn()
        })
      };
    });

    it('displays outcome banner and forces menu open on STOPPED state with winner', () => {
      const modal = new TeamSelectModal();

      modal.updateMatchState(MatchState.STOPPED, '¡Victoria del Equipo Rojo!');

      expect(ingameMenuEl.classList.remove).toHaveBeenCalledWith(
        'hidden',
        'u-hidden',
        'ui-screen-hidden'
      );
      expect(ingameMenuEl.classList.add).toHaveBeenCalledWith('is-forced-open');
      expect(ingameMenuEl.style.display).toBe('flex');
      expect(outcomeBannerEl.style.display).toBe('block');
      expect(outcomeBannerEl.textContent).toBe('¡Victoria del Equipo Rojo!');

      // Escape or regular close is blocked during STOPPED
      modal.close(false);
      expect(ingameMenuEl.style.display).toBe('flex');
    });

    it('hides outcome banner and auto-closes menu when transitioning to PLAYING or COUNTDOWN', () => {
      const modal = new TeamSelectModal();

      // First stop with outcome
      modal.updateMatchState(MatchState.STOPPED, '¡Empate!');
      expect(outcomeBannerEl.style.display).toBe('block');

      // Then transition to COUNTDOWN
      modal.updateMatchState(MatchState.COUNTDOWN);
      expect(outcomeBannerEl.style.display).toBe('none');
      expect(ingameMenuEl.style.display).toBe('none');
    });

    it('hides closeBtn and returnGameBtn when state is STOPPED', () => {
      const modal = new TeamSelectModal();
      const closeBtn = (globalThis as any).document.getElementById('menu-close-btn');
      const returnBtn = (globalThis as any).document.getElementById('btn-return-game');

      modal.updateMatchState(MatchPhase.STOPPED);
      expect(closeBtn.style.display).toBe('none');
      expect(returnBtn.style.display).toBe('none');

      modal.updateMatchState(MatchPhase.PLAYING);
      expect(closeBtn.style.display).toBe('');
      expect(returnBtn.style.display).toBe('none'); // Return button permanently eliminated in favor of 'X' close button
    });
  });

  describe('Immediate Physical Hard-Reset on stopMatch', () => {
    it('resets ball to (0,0) with zero velocity, zeroes player velocities and kicking, and resets scores/timer', () => {
      const engine = new EngineInstance('classic');
      engine.fsm.scoreLimit = 3;
      engine.fsm.matchTimeLimitTicks = 180 * 60;
      const d1 = engine.addPlayer(1, 'red');
      engine.addPlayer(2, 'blue');

      engine.startMatch(false);
      engine.fsm.state = CoreMatchPhase.PLAYING;

      // Mutate ball, players, scores and timer
      engine.ball.pos.set(250, -80);
      engine.ball.vel.set(12.5, -4.2);
      engine.ball.prevPos.set(237.5, -75.8);
      engine.fsm.redScore = 2;
      engine.fsm.blueScore = 1;
      engine.fsm.matchTicksElapsed = 120 * 60;

      d1.pos.set(100, 50);
      d1.vel.set(5, 3);
      d1.kicking = true;

      // Call stopMatch
      engine.stopMatch();

      expect(engine.fsm.state).toBe(CoreMatchPhase.STOP);
      expect(engine.fsm.redScore).toBe(0);
      expect(engine.fsm.blueScore).toBe(0);
      expect(engine.fsm.matchTicksElapsed).toBe(0);

      // Ball hard-reset
      expect(engine.ball.pos.x).toBe(0);
      expect(engine.ball.pos.y).toBe(0);
      expect(engine.ball.vel.x).toBe(0);
      expect(engine.ball.vel.y).toBe(0);
      expect(engine.ball.prevPos.x).toBe(0);
      expect(engine.ball.prevPos.y).toBe(0);

      // Player hard-reset
      expect(d1.vel.x).toBe(0);
      expect(d1.vel.y).toBe(0);
      expect(d1.pos.x).toBeLessThan(0);
    });
  });

  describe('SharedSimSync immediate hard-sync on STOPPED', () => {
    it('hard-resets simWorld and clears visualOffset when STOPPED snapshot arrives', () => {
      const sync = new SharedSimSync('mediano');

      sync.onSnapshot(
        {
          tick: 100,
          phase: CoreMatchPhase.PLAYING,
          matchTimer: 100,
          redScore: 1,
          blueScore: 0,
          soundMask: 0,
          discs: [{ id: 0, team: 0, x: 200, y: 100, vx: 300, vy: 120, flags: 0 }]
        },
        1000
      );

      sync.onSnapshot(
        {
          tick: 102,
          phase: CoreMatchPhase.STOP,
          matchTimer: 0,
          redScore: 0,
          blueScore: 0,
          soundMask: 0,
          discs: [{ id: 0, team: 0, x: 0, y: 0, vx: 0, vy: 0, flags: 0 }]
        },
        1032
      );

      const snap = sync.buildRenderSnapshot(60, 1032);
      expect(snap).not.toBeNull();
      expect(snap!.phase).toBe(CoreMatchPhase.STOP);
      expect(snap!.discs[0]!.x).toBe(0);
      expect(snap!.discs[0]!.y).toBe(0);
      expect(snap!.discs[0]!.vx).toBe(0);
      expect(snap!.discs[0]!.vy).toBe(0);
    });
  });
});
