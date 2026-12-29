import { describe, it, expect } from 'vitest';
import { BinaryProtocol, EngineInstance, MatchPhase } from '../src/index';

describe('Golden Goal (Sudden Death) Overtime Mechanics', () => {
  it('activates Golden Goal on time expiration when scores are tied', () => {
    const engine = new EngineInstance('classic');
    engine.setScoreLimit(5);
    engine.setTimeLimit(60);
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');

    engine.startMatch(false);
    engine.fsm.startPlaying();
    expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);
    expect(engine.fsm.isOvertime).toBe(false);

    // Fast-forward match timer to 1 second remaining
    engine.fsm.matchTicksElapsed = engine.fsm.matchTimeLimitTicks - 60;
    expect(engine.fsm.redScore).toBe(0);
    expect(engine.fsm.blueScore).toBe(0);

    // Advance 61 ticks to cross 0
    for (let i = 0; i < 61; i++) {
      engine.step(new Map());
    }

    // Tied 0-0 -> Golden Goal (overtime) activated
    expect(engine.fsm.isOvertime).toBe(true);
    expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);

    // Verify BinaryProtocol snapshot reflects golden goal
    const decoded = BinaryProtocol.decodeSnapshot(new DataView(engine.getSnapshot()));
    expect(decoded?.isGoldenGoal).toBe(true);
  });

  it('increments overtime timer continuously during Golden Goal', () => {
    const engine = new EngineInstance('classic');
    engine.setScoreLimit(5);
    engine.setTimeLimit(60);
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');
    engine.startMatch(false);
    engine.fsm.startPlaying();

    engine.fsm.matchTicksElapsed = engine.fsm.matchTimeLimitTicks - 60;
    for (let i = 0; i < 61; i++) engine.step(new Map());

    expect(engine.fsm.isOvertime).toBe(true);
    const ticksAtStartOfOT = engine.fsm.matchTicksElapsed;

    // Run for 3 simulated seconds in overtime (180 ticks)
    for (let i = 0; i < 180; i++) {
      engine.step(new Map());
    }

    expect(engine.fsm.matchTicksElapsed).toBe(ticksAtStartOfOT + 180);
    expect(engine.fsm.isOvertime).toBe(true);
    expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);
  });

  it('ends match immediately upon first goal scored during Golden Goal (Sudden Death)', () => {
    const engine = new EngineInstance('classic');
    engine.setScoreLimit(5);
    engine.setTimeLimit(60);
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');

    let matchEndWinner: string | undefined = undefined;
    engine.on('match_end', (payload: { winner: string }) => {
      matchEndWinner = payload.winner;
    });

    engine.startMatch(false);
    engine.fsm.startPlaying();

    engine.fsm.matchTicksElapsed = engine.fsm.matchTimeLimitTicks - 60;
    for (let i = 0; i < 61; i++) engine.step(new Map());
    expect(engine.fsm.isOvertime).toBe(true);

    // Blue scores into red goal (x < -halfWidth)
    engine.ball.pos.set(-engine.stadium.halfWidth - 20, 0);
    engine.step(new Map());

    expect(engine.fsm.blueScore).toBe(1);
    expect(engine.fsm.currentState).toBe(MatchPhase.CELEBRATION);
    expect(engine.fsm.winningTeam).toBe('blue');

    for (let i = 0; i < 360; i++) {
      engine.step(new Map());
      if (engine.fsm.currentState === MatchPhase.STATS) break;
    }

    expect(engine.fsm.currentState).toBe(MatchPhase.STATS);
    expect(matchEndWinner).toBe('blue');
  });

  it('declares winner normally at time expiration if scores are not tied (no Golden Goal)', () => {
    const engine = new EngineInstance('classic');
    engine.setScoreLimit(5);
    engine.setTimeLimit(60);
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');
    engine.startMatch(false);
    engine.fsm.startPlaying();

    // Red leads 1 - 0
    engine.fsm.redScore = 1;
    engine.fsm.blueScore = 0;
    engine.fsm.matchTicksElapsed = engine.fsm.matchTimeLimitTicks - 60;

    for (let i = 0; i < 61; i++) engine.step(new Map());

    expect(engine.fsm.isOvertime).toBe(false);
    expect(engine.fsm.currentState).toBe(MatchPhase.CELEBRATION);
    expect(engine.fsm.winningTeam).toBe('red');
  });

  it('resets isOvertime to false when startMatch() or stopMatch() is called', () => {
    const engine = new EngineInstance('classic');
    engine.fsm.isOvertime = true;

    engine.stopMatch();
    expect(engine.fsm.isOvertime).toBe(false);

    engine.fsm.isOvertime = true;
    engine.startMatch(false);
    expect(engine.fsm.isOvertime).toBe(false);
  });
});
