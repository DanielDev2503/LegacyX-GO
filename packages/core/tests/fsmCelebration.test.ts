import { describe, it, expect } from 'vitest';
import { EngineInstance, INPUT_FLAG_KICK, INPUT_FLAG_UP, MatchPhase } from '../src/index';
import {
  RoomSettingsRequestMessage,
  RoomSettingsSyncMessage
} from '../src/protocol/ControlMessages';

describe('Goal Celebration and Match Ended Lifecycle (FSM & EngineInstance)', () => {
  it('manages 180-tick active goal celebration: physics steps, goals suppressed, resets to kickoff', () => {
    const engine = new EngineInstance('classic');
    engine.setScoreLimit(3);
    engine.setTimeLimit(180);
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');

    engine.startMatch(false);
    engine.fsm.startPlaying();
    expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);

    let goalEventFired = false;
    engine.on('goal', () => {
      goalEventFired = true;
    });

    // Place ball inside blue goal to trigger red goal
    engine.ball.pos.set(engine.stadium.halfWidth + 20, 0);
    engine.ball.vel.set(50, 10);

    const emptyInputs = new Map();
    engine.step(emptyInputs);

    expect(goalEventFired).toBe(true);
    expect(engine.fsm.redScore).toBe(1);
    expect(engine.fsm.currentState).toBe(MatchPhase.GOAL);

    // During celebration, physics remains active: player moves on input
    const prevDiscY = engine.players.get(1)!.pos.y;
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_UP }]]));
    expect(engine.players.get(1)!.pos.y).not.toBe(prevDiscY);

    // Goal detection is suppressed: score does not increase again
    engine.ball.pos.set(engine.stadium.halfWidth + 30, 0);
    engine.step(emptyInputs);
    expect(engine.fsm.redScore).toBe(1);

    // Advance through GOAL celebration + GOAL_REPLAY until KICKOFF
    for (let i = 0; i < 600 && engine.fsm.currentState !== MatchPhase.KICKOFF; i++) {
      engine.step(emptyInputs);
    }

    // After celebration & replay, positions reset and FSM transitions to KICKOFF
    expect(engine.fsm.currentState).toBe(MatchPhase.KICKOFF);
    expect(engine.ball.pos.x).toBe(0);
    expect(engine.ball.pos.y).toBe(0);
    expect(engine.ball.vel.x).toBe(0);
    expect(engine.ball.vel.y).toBe(0);
  });

  it('manages victory celebration: active physics, movement and score lock before transitioning to STOP', () => {
    const engine = new EngineInstance('classic');
    engine.setScoreLimit(1);
    engine.setTimeLimit(180);
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');

    let matchEndedWinner: string | undefined = undefined;
    engine.on('match_end', (payload: { winner: string }) => {
      matchEndedWinner = payload.winner;
    });

    engine.startMatch(false);
    engine.fsm.startPlaying();
    expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);

    const emptyInputs = new Map();
    // Red scores the game-winning goal (scoreLimit = 1)
    engine.ball.pos.set(engine.stadium.halfWidth + 20, 0);
    engine.step(emptyInputs);

    expect(engine.fsm.redScore).toBe(1);
    expect(engine.fsm.currentState).toBe(MatchPhase.CELEBRATION);
    expect(matchEndedWinner).toBeUndefined();

    // Players retain movement during celebration
    const prevY = engine.players.get(1)!.pos.y;
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_UP }]]));
    expect(engine.players.get(1)!.pos.y).not.toBe(prevY);

    // Score Lock: ball pushed into goal does NOT increase score or emit new goal events
    let extraGoalFired = false;
    engine.on('goal', () => {
      extraGoalFired = true;
    });
    engine.ball.pos.set(engine.stadium.halfWidth + 30, 0);
    engine.step(emptyInputs);
    expect(engine.fsm.redScore).toBe(1);
    expect(extraGoalFired).toBe(false);

    // Advance until celebration completes and match ends cleanly (STATS)
    for (let i = 0; i < 360; i++) {
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_KICK }]]));
      if (engine.fsm.currentState === MatchPhase.STATS) break;
    }

    expect(engine.fsm.currentState).toBe(MatchPhase.STATS);
    expect(matchEndedWinner).toBe('red');
  });

  it('validates protocol control messages for room settings', () => {
    const req: RoomSettingsRequestMessage = {
      type: 'ROOM_SETTINGS_REQUEST',
      timeLimit: 5,
      goalLimit: 3,
      teamsLocked: false
    };
    expect(req.type).toBe('ROOM_SETTINGS_REQUEST');
    expect(req.timeLimit).toBe(5);
    expect(req.goalLimit).toBe(3);

    const sync: RoomSettingsSyncMessage = {
      type: 'ROOM_SETTINGS_SYNC',
      timeLimit: 5,
      goalLimit: 3,
      teamsLocked: false
    };
    expect(sync.type).toBe('ROOM_SETTINGS_SYNC');
    expect(sync.teamsLocked).toBe(false);
  });
});
