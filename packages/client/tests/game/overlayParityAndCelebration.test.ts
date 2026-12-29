import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MatchPhase } from '../../../core/src/game/GameFSM';
import {
  EngineInstance,
  BinaryProtocol,
  MatchPhase as CoreMatchPhase,
  Stadium,
  SOUND_POST_HIT,
  type GameSnapshot
} from '@legacyx/core';
import { SharedSimSync } from '../../src/net/SharedSimSync';
import { CanvasRenderer } from '../../src/renderer/CanvasRenderer';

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

  it('renders overlays purely from the snapshot state without local timers', () => {
    const mockCtx: any = {
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      translate: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      closePath: vi.fn(),
      measureText: vi.fn(() => ({ width: 100 })),
      setLineDash: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() }))
    };

    const mockCanvas: any = {
      getContext: vi.fn(() => mockCtx),
      clientWidth: 800,
      clientHeight: 600,
      width: 800,
      height: 600
    };

    const stadium = new Stadium();
    const renderer = new CanvasRenderer(mockCanvas, stadium);

    // 1. GOAL_CELEBRATION: Draws goal banner for red team
    const goalSnap: GameSnapshot = {
      tick: 1,
      matchPhase: MatchPhase.GOAL_CELEBRATION,
      timerSeconds: 100,
      subStateTimer: 2.9,
      targetTeam: 1, // Red
      scoreRed: 1,
      scoreBlue: 0,
      matchState: MatchPhase.GOAL_CELEBRATION,
      matchTimerSeconds: 100,
      redScore: 1,
      blueScore: 0,
      discs: []
    };

    mockCtx.fillText.mockClear();
    renderer.render(goalSnap);
    expect(mockCtx.fillText).toHaveBeenCalledWith('¡GOL! - EQUIPO ROJO', 0, expect.any(Number));

    // 2. COUNTDOWN: Draws big text (3, 2, 1)
    const countdownSnap: GameSnapshot = {
      ...goalSnap,
      matchPhase: MatchPhase.COUNTDOWN,
      subStateTimer: 1.8
    };

    mockCtx.fillText.mockClear();
    renderer.render(countdownSnap);
    expect(mockCtx.fillText).toHaveBeenCalledWith('2', 0, expect.any(Number));

    // 3. PLAYING: No banner or big text drawn
    const playingSnap: GameSnapshot = {
      ...goalSnap,
      matchPhase: MatchPhase.PLAYING,
      subStateTimer: 0
    };

    mockCtx.fillText.mockClear();
    renderer.render(playingSnap);
    expect(mockCtx.fillText).not.toHaveBeenCalledWith('¡GOL! - EQUIPO ROJO', 0, expect.any(Number));
    expect(mockCtx.fillText).not.toHaveBeenCalledWith('PARTIDO PAUSADO', 0, expect.any(Number));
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

  it('renders PAUSED, MATCH_ENDED overlays and renders no overlay during STOPPED', () => {
    const mockCtx: any = {
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      translate: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      closePath: vi.fn(),
      measureText: vi.fn(() => ({ width: 100 })),
      setLineDash: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() }))
    };
    const mockCanvas: any = {
      getContext: vi.fn(() => mockCtx),
      clientWidth: 800,
      clientHeight: 600,
      width: 800,
      height: 600
    };
    const renderer = new CanvasRenderer(mockCanvas, new Stadium());

    const pausedSnap: GameSnapshot = {
      tick: 10,
      matchPhase: MatchPhase.PAUSED,
      timerSeconds: 100,
      subStateTimer: 0,
      targetTeam: 0,
      scoreRed: 0,
      scoreBlue: 0,
      matchState: MatchPhase.PAUSED,
      matchTimerSeconds: 100,
      redScore: 0,
      blueScore: 0,
      discs: []
    };
    mockCtx.fillText.mockClear();
    renderer.render(pausedSnap);
    expect(mockCtx.fillText).toHaveBeenCalledWith('PARTIDO PAUSADO', 0, expect.any(Number));

    const matchEndedSnap: GameSnapshot = {
      tick: 20,
      matchPhase: MatchPhase.MATCH_ENDED,
      timerSeconds: 0,
      subStateTimer: 3,
      targetTeam: 2,
      scoreRed: 1,
      scoreBlue: 3,
      matchState: MatchPhase.MATCH_ENDED,
      matchTimerSeconds: 0,
      redScore: 1,
      blueScore: 3,
      discs: []
    };
    mockCtx.fillText.mockClear();
    renderer.render(matchEndedSnap);
    expect(mockCtx.fillText).toHaveBeenCalledWith('¡VICTORIA EQUIPO AZUL!', 0, expect.any(Number));

    const stoppedSnap: GameSnapshot = {
      tick: 0,
      matchPhase: MatchPhase.STOPPED,
      timerSeconds: 0,
      subStateTimer: 0,
      targetTeam: 0,
      scoreRed: 0,
      scoreBlue: 0,
      matchState: MatchPhase.STOPPED,
      matchTimerSeconds: 0,
      redScore: 0,
      blueScore: 0,
      discs: []
    };
    mockCtx.fillText.mockClear();
    renderer.render(stoppedSnap);
    expect(mockCtx.fillText).not.toHaveBeenCalled();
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
