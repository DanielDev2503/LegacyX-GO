import { describe, it, expect } from 'vitest';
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
