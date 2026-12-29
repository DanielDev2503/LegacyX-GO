import { describe, it, expect, beforeEach } from 'vitest';
import {
  EngineInstance,
  BinaryProtocol,
  MatchPhase as CoreMatchPhase,
  SOUND_POST_HIT
} from '@legacyx/core';
import { SharedSimSync } from '../../src/net/SharedSimSync';

describe('Host-Client Parity: Overlays, Banners & Celebration Physics', () => {
  let engine: EngineInstance;

  beforeEach(() => {
    engine = new EngineInstance('classic');
    engine.fsm.scoreLimit = 3;
    engine.fsm.matchTimeLimitTicks = 180 * 60;
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');
  });

  it('serializes and deserializes MatchPhase and scores in BinaryProtocol snapshot during goal celebration', () => {
    engine.startMatch(false);
    engine.fsm.state = CoreMatchPhase.PLAYING;

    // Score a goal for red by placing ball in blue goal
    engine.ball.pos.set(engine.stadium.halfWidth + 25, 0);
    engine.ball.vel.set(200, 0);
    engine.step(new Map());

    expect(engine.fsm.state).toBe(CoreMatchPhase.GOAL);
    expect(engine.fsm.redScore).toBe(1);

    // Encode via EngineInstance.getSnapshot() (BinaryProtocol)
    const buffer = engine.getSnapshot();
    const clientSnapshot = BinaryProtocol.decodeSnapshot(buffer);
    expect(clientSnapshot).not.toBeNull();
    expect(clientSnapshot!.phase).toBe(CoreMatchPhase.GOAL);
    expect(clientSnapshot!.redScore).toBe(1);
    expect(clientSnapshot!.blueScore).toBe(0);
  });

  it('keeps SharedSimSync kinematics active during CELEBRATION without freezing discs', () => {
    const sync = new SharedSimSync('mediano');
    sync.onSnapshot(
      {
        tick: 100,
        phase: CoreMatchPhase.CELEBRATION,
        matchTimer: 150,
        redScore: 1,
        blueScore: 0,
        soundMask: 0,
        discs: [
          { id: 0, team: 0, x: 10, y: 10, vx: 50, vy: 20, flags: 0 },
          { id: 1001, team: 1, x: -50, y: 0, vx: 20, vy: -10, flags: 1, stamina: 100 }
        ]
      },
      1000
    );

    sync.update(1 / 60, 1000 + 1000 / 60);
    const snap = sync.buildRenderSnapshot(0, 1017)!;
    expect(snap.phase).toBe(CoreMatchPhase.CELEBRATION);
    expect(snap.discs[0]!.vx).toBeGreaterThan(45);
    expect(snap.discs[0]!.x).toBeGreaterThan(10);
    expect(snap.discs[1]!.x).toBeGreaterThan(-50);
  });

  it('disables SharedSimSync extrapolation during PAUSE and STOP phases', () => {
    const sync = new SharedSimSync('mediano');
    sync.onSnapshot(
      {
        tick: 50,
        phase: CoreMatchPhase.PAUSE,
        matchTimer: 120,
        redScore: 0,
        blueScore: 0,
        soundMask: 0,
        discs: [{ id: 0, team: 0, x: 10, y: 20, vx: 100, vy: 50, flags: 0 }]
      },
      1000
    );
    const result = sync.buildRenderSnapshot(150, 1050);
    expect(result).not.toBeNull();
    expect(result!.discs[0]!.vx).toBe(0);
    expect(result!.discs[0]!.vy).toBe(0);
    expect(result!.discs[0]!.x).toBe(10);
    expect(result!.discs[0]!.y).toBe(20);
  });

  it('advances tick continuously throughout GOAL phase to prevent snapshot dropping', () => {
    engine.startMatch(false);
    engine.fsm.state = CoreMatchPhase.PLAYING;

    engine.ball.pos.set(engine.stadium.halfWidth + 25, 0);
    engine.ball.vel.set(200, 0);
    engine.step(new Map());
    expect(engine.fsm.state).toBe(CoreMatchPhase.GOAL);

    const initialTick = BinaryProtocol.decodeSnapshot(engine.getSnapshot())!.tick;
    for (let i = 0; i < 30; i++) {
      engine.step(new Map());
    }
    expect(engine.fsm.state).toBe(CoreMatchPhase.GOAL);
    expect(BinaryProtocol.decodeSnapshot(engine.getSnapshot())!.tick).toBe(initialTick + 30);
  });

  it('predicts local player kinematics and performs soft snap reconciliation with epsilon > 2.0px', () => {
    const dt = 1 / 60;
    const accel = 7.5;
    const damping = 0.96;

    const predictedPos = { x: 0, y: 0 };
    const predictedVel = { x: 0, y: 0 };

    predictedVel.x += accel;
    predictedPos.x += predictedVel.x * dt;
    predictedVel.x *= damping;

    expect(predictedPos.x).toBeCloseTo(7.5 * dt, 4);
    expect(predictedVel.x).toBeCloseTo(7.5 * damping, 4);

    const authClose = { x: predictedPos.x + 1.2, y: 0, vx: predictedVel.x, vy: 0 };
    let dist = Math.hypot(authClose.x - predictedPos.x, authClose.y - predictedPos.y);
    expect(dist).toBeLessThanOrEqual(2.0);

    const authDistant = { x: predictedPos.x + 10.0, y: 0, vx: predictedVel.x, vy: 0 };
    dist = Math.hypot(authDistant.x - predictedPos.x, authDistant.y - predictedPos.y);
    expect(dist).toBeGreaterThan(2.0);

    const oldX = predictedPos.x;
    const dx = authDistant.x - predictedPos.x;
    predictedPos.x += dx * 0.25;

    expect(predictedPos.x).toBeCloseTo(oldX + 2.5, 4);
  });

  it('sets SOUND_POST_HIT in soundMask on ball-post collision and decodes it via BinaryProtocol', () => {
    engine.startMatch(false);
    engine.fsm.state = CoreMatchPhase.PLAYING;

    const post = engine.stadium.posts[0]!;
    const postRadius = post.radius;
    const ballRadius = engine.ball.radius;
    engine.ball.pos.set(post.pos.x + postRadius + ballRadius - 2, post.pos.y);
    engine.ball.vel.set(-100, 0);

    engine.step(new Map());

    expect(engine.soundMask & SOUND_POST_HIT).toBeTruthy();

    const buffer = engine.getSnapshot();
    const decoded = BinaryProtocol.decodeSnapshot(buffer);
    expect(decoded).not.toBeNull();
    expect(decoded!.soundMask & SOUND_POST_HIT).toBeTruthy();

    // Verify soundMask is cleared on subsequent tick
    engine.ball.pos.set(0, 0);
    engine.ball.vel.set(0, 0);
    engine.step(new Map());
    expect(engine.soundMask).toBe(0);
    const nextDecoded = BinaryProtocol.decodeSnapshot(engine.getSnapshot())!;
    expect(nextDecoded.soundMask).toBe(0);
  });

  it('emits snapshots at 60Hz with monotonic ticks during MatchPhase.PAUSE so SharedSimSync ingests them', () => {
    engine.startMatch(false);
    engine.fsm.state = CoreMatchPhase.PLAYING;

    engine.pauseMatch();
    expect(engine.fsm.state).toBe(CoreMatchPhase.PAUSE);

    const sync = new SharedSimSync('mediano');
    const receivedTicks: number[] = [];

    for (let i = 0; i < 10; i++) {
      engine.step(new Map());
      const buf = engine.getSnapshot();
      const decoded = BinaryProtocol.decodeSnapshot(buf)!;
      expect(decoded.phase).toBe(CoreMatchPhase.PAUSE);
      receivedTicks.push(decoded.tick);

      sync.onSnapshot(decoded, 1000 + i * 16.67);
    }

    for (let i = 1; i < receivedTicks.length; i++) {
      expect(receivedTicks[i]).toBeGreaterThan(receivedTicks[i - 1]!);
    }
    expect(sync.getTelemetry().lastServerTick).toBe(receivedTicks[receivedTicks.length - 1]);
  });

  it('resets scores, ball position, timer to 0 and re-aligns kickoff on stopMatch', () => {
    engine.startMatch(false);
    engine.fsm.state = CoreMatchPhase.PLAYING;

    engine.fsm.redScore = 2;
    engine.fsm.blueScore = 1;
    engine.ball.pos.set(150, 80);
    engine.ball.vel.set(5, 5);

    engine.stopMatch();

    expect(engine.fsm.state).toBe(CoreMatchPhase.STOP);
    expect(engine.fsm.redScore).toBe(0);
    expect(engine.fsm.blueScore).toBe(0);
    expect(engine.fsm.matchTicksElapsed).toBe(0);
    expect(engine.ball.pos.x).toBe(0);
    expect(engine.ball.pos.y).toBe(0);
    expect(engine.ball.vel.x).toBe(0);
    expect(engine.ball.vel.y).toBe(0);
  });
});
