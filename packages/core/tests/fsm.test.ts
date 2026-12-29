import { describe, it, expect } from 'vitest';
import { EngineInstance, MatchPhase } from '../src/index';

describe('Match Finite State Machine (GameFSM) - Lifecycle & Spawns', () => {
  it('manages match lifecycle: STOP -> INTRO_COUNTDOWN (3s) -> KICKOFF/PLAYING, PAUSE and STOP reset', () => {
    const engine = new EngineInstance('classic');
    engine.setScoreLimit(1);
    engine.setTimeLimit(180);
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');

    // Initial state: STOP
    expect(engine.fsm.currentState).toBe(MatchPhase.STOP);

    // Start match with intro: enters START_COUNTDOWN / PRE_MATCH_VS
    engine.startMatch(true);
    expect([MatchPhase.PRE_MATCH_VS, MatchPhase.START_COUNTDOWN]).toContain(
      engine.fsm.currentState
    );

    const inputs = new Map();
    for (let i = 0; i < 400 && engine.fsm.currentState !== MatchPhase.KICKOFF; i++) {
      engine.step(inputs);
    }
    expect(engine.fsm.currentState).toBe(MatchPhase.KICKOFF);

    // Transition to PLAYING
    engine.fsm.startPlaying();
    expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);

    // Test PAUSE: physics freezes, positions and velocities preserved
    engine.ball.pos.set(50, 10);
    engine.ball.vel.set(100, -50);
    engine.togglePause();
    expect(engine.fsm.currentState).toBe(MatchPhase.PAUSE);

    // Advance ticks while paused: nothing moves
    engine.step(inputs);
    expect(engine.ball.pos.x).toBe(50);
    expect(engine.ball.pos.y).toBe(10);
    expect(engine.ball.vel.x).toBe(100);
    expect(engine.ball.vel.y).toBe(-50);

    // Resume from pause: enters RESUME_COUNTDOWN (3s) before physics resumes
    engine.togglePause();
    expect(engine.fsm.currentState).toBe(MatchPhase.RESUME_COUNTDOWN);
    expect(engine.fsm.countdownSeconds).toBe(3);
    expect(engine.ball.vel.x).toBe(100);

    // Advance countdown to PLAYING
    for (let i = 0; i < 180; i++) {
      engine.step(inputs);
    }
    expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);

    // Test STOP: resets time, score to 0 - 0, ball to center (0, 0)
    engine.fsm.redScore = 2;
    engine.fsm.blueScore = 1;
    engine.stopMatch();
    expect(engine.fsm.currentState).toBe(MatchPhase.STOP);
    expect(engine.fsm.redScore).toBe(0);
    expect(engine.fsm.blueScore).toBe(0);
    expect(engine.ball.pos.x).toBe(0);
    expect(engine.ball.pos.y).toBe(0);
  });

  it('places players on kickoff spawn in STOP/KICKOFF and on goal line during live PLAYING', () => {
    const engine = new EngineInstance('classic');
    engine.addPlayer(1, 'spec');

    // In STOP state (not live): spawns on red half at kickoff distance
    engine.setPlayerTeam(1, 'red');
    const redDisc = engine.players.get(1);
    expect(redDisc).toBeDefined();
    expect(redDisc!.pos.x).toBeLessThan(0);
    expect(redDisc!.vel.x).toBe(0);
    expect(redDisc!.vel.y).toBe(0);

    // Start match and enter active live play (PLAYING)
    engine.startMatch(false);
    engine.fsm.startPlaying();

    // A spectator joins Red mid-game: spawns inside red half near goal line
    engine.addPlayer(2, 'spec');
    engine.setPlayerTeam(2, 'red');
    const liveRed = engine.players.get(2);
    expect(liveRed).toBeDefined();
    expect(liveRed!.pos.x).toBeLessThan(0);
    expect(liveRed!.vel.x).toBe(0);
    expect(liveRed!.vel.y).toBe(0);

    // Player 1 changes team to blue during live match: placed on blue side
    engine.setPlayerTeam(1, 'blue');
    const blueDisc = engine.players.get(1);
    expect(blueDisc).toBeDefined();
    expect(blueDisc!.pos.x).toBeGreaterThan(0);
    expect(blueDisc!.vel.x).toBe(0);
    expect(blueDisc!.vel.y).toBe(0);
  });
});
