import { describe, it, expect, beforeEach } from 'vitest';
import {
  BinaryProtocol,
  EngineInstance,
  INPUT_FLAG_LEFT,
  INPUT_FLAG_RIGHT,
  MatchPhase
} from '../src/index';

describe('Regulatory Kickoff Barriers & Contact Deactivation', () => {
  let engine: EngineInstance;

  beforeEach(() => {
    engine = new EngineInstance('classic');
    engine.setScoreLimit(3);
    engine.setTimeLimit(180);
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');
  });

  it('activates red kickoff on match start with halfway line barrier at X = 0', () => {
    engine.startMatch(false);
    expect(engine.fsm.currentState).toBe(MatchPhase.KICKOFF);
    expect(engine.kickoffPossessingTeam).toBe('red');

    const redDisc = engine.players.get(1)!;
    const blueDisc = engine.players.get(2)!;

    // Position Red close to X = 0 (outside central circle at y=100) and attempt to cross into Blue territory
    redDisc.pos.set(-10, 100);
    redDisc.vel.set(100, 0);

    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));

    expect(redDisc.pos.x).toBeLessThanOrEqual(-redDisc.radius + 0.01);
    expect(redDisc.vel.x).toBeLessThanOrEqual(0);

    // Position Blue close to X = 0 (outside central circle at y=100) and attempt to cross into Red territory
    blueDisc.pos.set(10, 100);
    blueDisc.vel.set(-100, 0);
    engine.step(new Map([[2, { inputMask: INPUT_FLAG_LEFT }]]));

    expect(blueDisc.pos.x).toBeGreaterThanOrEqual(blueDisc.radius - 0.01);
    expect(blueDisc.vel.x).toBeGreaterThanOrEqual(0);
  });

  it('deactivates barriers immediately upon first ball touch in kickoff', () => {
    engine.startMatch(false);
    expect(engine.fsm.currentState).toBe(MatchPhase.KICKOFF);

    const redDisc = engine.players.get(1)!;
    redDisc.pos.set(-20, 0);
    redDisc.vel.set(60, 0);

    engine.step(new Map());

    expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);

    // Barriers dropped: Red can freely cross X = 0
    redDisc.pos.set(-5, 40);
    redDisc.vel.set(50, 0);
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
    expect(redDisc.pos.x).toBeGreaterThan(-15);
  });

  it('enforces TEAM_KICKOFF after goal: conceding team possesses ball, scoring team blocked from center circle', () => {
    engine.startMatch(false);
    engine.fsm.startPlaying();

    // Red scores a goal
    engine.ball.pos.set(engine.stadium.halfWidth + 20, 0);
    engine.step(new Map());
    expect(engine.fsm.currentState).toBe(MatchPhase.GOAL);

    // Fast-forward celebration + replay back to KICKOFF
    for (let i = 0; i < 600 && engine.fsm.currentState !== MatchPhase.KICKOFF; i++) {
      engine.step(new Map());
    }

    expect(engine.fsm.currentState).toBe(MatchPhase.KICKOFF);
    expect(engine.isNeutralKickoff).toBe(false);
    expect(engine.kickoffPossessingTeam).toBe('blue');

    const redDisc = engine.players.get(1)!;
    const blueDisc = engine.players.get(2)!;
    const centerR = engine.stadium.centerRadius ?? 80;

    // Red (non-possessing team) tries to enter center circle -> repelled radially outwards
    redDisc.pos.set(-60, 0);
    redDisc.vel.set(50, 0);
    engine.step(new Map());
    const redDist = Math.hypot(redDisc.pos.x, redDisc.pos.y);
    expect(redDist).toBeGreaterThanOrEqual(centerR + redDisc.radius - 0.05);

    // Blue (possessing team) can move freely inside center circle
    blueDisc.pos.set(20, 0);
    blueDisc.vel.set(0, 0);
    engine.step(new Map());
    expect(Math.hypot(blueDisc.pos.x, blueDisc.pos.y)).toBeLessThan(centerR);
  });

  it('keeps matchTicksElapsed frozen during KICKOFF and starts clock only after ball touch', () => {
    engine.startMatch(false);
    expect(engine.fsm.currentState).toBe(MatchPhase.KICKOFF);
    const initialTicks = engine.fsm.matchTicksElapsed;

    for (let i = 0; i < 120; i++) {
      engine.step(new Map());
    }
    expect(engine.fsm.matchTicksElapsed).toBe(initialTicks);

    // Touch ball to enter PLAYING
    const redDisc = engine.players.get(1)!;
    redDisc.pos.set(-20, 0);
    redDisc.vel.set(60, 0);
    engine.step(new Map());
    expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);

    for (let i = 0; i < 120; i++) {
      engine.step(new Map());
    }
    expect(engine.fsm.matchTicksElapsed).toBeGreaterThan(initialTicks);
  });

  it('allows possessing team access to center circle in rival half but blocks exiting circle into rival territory', () => {
    engine.startMatch(false);
    engine.isNeutralKickoff = false;
    engine.kickoffPossessingTeam = 'red';

    const redDisc = engine.players.get(1)!;
    const centerR = engine.stadium.centerRadius ?? 80;

    // Inside circle on rival half (dist <= R - r)
    redDisc.pos.set(30, 0);
    redDisc.vel.set(0, 0);
    engine.ball.pos.set(0, 400); // move ball away so touch doesn't end kickoff
    engine.step(new Map());
    expect(redDisc.pos.x).toBeGreaterThan(0);

    // Attempting to push outside circle into rival half
    redDisc.pos.set(centerR, 0);
    redDisc.vel.set(120, 0);
    engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
    expect(Math.hypot(redDisc.pos.x, redDisc.pos.y)).toBeLessThanOrEqual(
      centerR - redDisc.radius + 0.5
    );
  });

  it('serializes and deserializes kickoff flags in BinaryProtocol snapshot', () => {
    engine.startMatch(false);
    engine.isNeutralKickoff = false;
    engine.kickoffPossessingTeam = 'blue';

    const buf = engine.getSnapshot();
    const decoded = BinaryProtocol.decodeSnapshot(new DataView(buf));
    expect(decoded).not.toBeNull();
    expect(decoded!.kickoffActive).toBe(true);
    expect(decoded!.isNeutralKickoff).toBe(false);
    expect(decoded!.kickoffPossessingTeam).toBe('blue');
  });
});
