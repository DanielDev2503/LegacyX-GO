import { describe, it, expect, vi } from 'vitest';
import { performance } from 'node:perf_hooks';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import {
  Disc,
  COLLISION_GROUP_ALL,
  COLLISION_GROUP_BALL,
  COLLISION_GROUP_RED
} from '../src/entities/Disc';
import { Segment } from '../src/entities/Segment';
import { CollisionEvent } from '../src/physics/ContinuousCollision';
import {
  BinaryProtocol,
  EngineInstance,
  INPUT_FLAG_DASH,
  INPUT_FLAG_DOWN,
  INPUT_FLAG_KICK,
  INPUT_FLAG_LEFT,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_UP,
  MatchPhase,
  SOUND_POST_HIT
} from '../src/index';

describe('PhysicsWorld substep culling, damping cache, scratch CollisionEvent, and O(1) lookups', () => {
  it('reuses a single CollisionEvent object across callbacks and clears stale optional fields', () => {
    const world = new PhysicsWorld();

    const ball = new Disc({
      id: 0,
      x: 0,
      y: 0,
      radius: 10,
      mass: 1,
      damping: 1,
      bounciness: 0.8,
      cGroup: COLLISION_GROUP_BALL,
      cMask: COLLISION_GROUP_ALL,
      isBall: true
    });
    const player = new Disc({
      id: 1,
      x: 18,
      y: 0,
      radius: 10,
      mass: 10,
      damping: 1,
      bounciness: 0.9,
      cGroup: COLLISION_GROUP_RED,
      cMask: COLLISION_GROUP_ALL
    });
    // Wall right behind the ball so after bouncing left it hits the segment
    const wall = new Segment({ id: 1, x0: -12, y0: -50, x1: -12, y1: 50, bounciness: 0.8 });

    ball.vel.set(120, 0);
    world.addDisc(ball);
    world.addDisc(player);
    world.addSegment(wall);

    const eventRefs: CollisionEvent[] = [];
    const snapshots: Array<{
      type: CollisionEvent['type'];
      hasDiscB: boolean;
      hasSegment: boolean;
      hasPreBallVx: boolean;
      hasPreBallVy: boolean;
    }> = [];

    world.onCollision = (e) => {
      eventRefs.push(e);
      snapshots.push({
        type: e.type,
        hasDiscB: e.discB !== undefined,
        hasSegment: e.segment !== undefined,
        hasPreBallVx: e.preBallVx !== undefined,
        hasPreBallVy: e.preBallVy !== undefined
      });
    };

    for (let i = 0; i < 15; i++) {
      world.step();
    }

    const discDiscIdx = snapshots.findIndex((s) => s.type === 'disc-disc');
    const discSegIdx = snapshots.findIndex((s) => s.type === 'disc-segment');
    expect(discDiscIdx).toBeGreaterThanOrEqual(0);
    expect(discSegIdx).toBeGreaterThan(discDiscIdx);

    // Every callback receives the exact same reused scratch CollisionEvent reference (0 allocations)
    for (let i = 1; i < eventRefs.length; i++) {
      expect(eventRefs[i]).toBe(eventRefs[0]);
    }

    // Verify optional fields are set for disc-disc and cleared for disc-segment
    expect(snapshots[discDiscIdx]).toEqual({
      type: 'disc-disc',
      hasDiscB: true,
      hasSegment: false,
      hasPreBallVx: true,
      hasPreBallVy: true
    });
    expect(snapshots[discSegIdx]).toEqual({
      type: 'disc-segment',
      hasDiscB: false,
      hasSegment: true,
      hasPreBallVx: false,
      hasPreBallVy: false
    });
  });

  it('caches Math.pow substep damping factors per (damping, substeps) pair across ticks', () => {
    const world = new PhysicsWorld();
    const d1 = new Disc({ id: 1, x: -50, y: 0, radius: 15, mass: 2, damping: 0.96 });
    const d2 = new Disc({ id: 2, x: 50, y: 0, radius: 15, mass: 2, damping: 0.96 });
    const ball = new Disc({ id: 0, x: 0, y: 0, radius: 10, mass: 1, damping: 0.99, isBall: true });
    d1.vel.set(10, 0);
    d2.vel.set(-10, 0);
    ball.vel.set(0, 15);
    world.addDisc(d1);
    world.addDisc(d2);
    world.addDisc(ball);

    const powSpy = vi.spyOn(Math, 'pow');
    try {
      for (let t = 0; t < 60; t++) {
        world.step();
      }
      // Only two unique damping values (0.96, 0.99) at substeps=4 -> exactly 2 Math.pow calls across all 60 ticks
      expect(powSpy).toHaveBeenCalledTimes(2);
    } finally {
      powSpy.mockRestore();
    }

    // Verify exact velocity decay after 60 ticks (60 * 4 = 240 substeps)
    const expectedFactor = Math.pow(0.99, 1 / PhysicsWorld.MIN_SUBSTEPS);
    let expectedVy = 15;
    for (let i = 0; i < 60 * PhysicsWorld.MIN_SUBSTEPS; i++) {
      expectedVy *= expectedFactor;
    }
    expect(ball.vel.y).toBe(expectedVy);
  });

  it('skips static-vs-static pairs and handles dynamic mass transitions via setMass()', () => {
    const world = new PhysicsWorld();
    const postA = new Disc({ id: 1, x: 0, y: 0, radius: 10, mass: 0, isPost: true });
    const postB = new Disc({ id: 2, x: 5, y: 0, radius: 10, mass: 0, isPost: true });
    world.addDisc(postA);
    world.addDisc(postB);

    let collisions = 0;
    world.onCollision = () => {
      collisions++;
    };

    world.step();
    expect(collisions).toBe(0);
    expect(postA.pos.x).toBe(0);
    expect(postB.pos.x).toBe(5);

    // Converting postB to dynamic should immediately resolve the overlap on the next step
    postB.setMass(2);
    world.step();
    expect(collisions).toBeGreaterThan(0);
    expect(postB.pos.x).toBeGreaterThanOrEqual(19.9);
  });

  it('precomputes Segment AABB bounds and refreshes them on updateBounds()', () => {
    const seg = new Segment({ id: 1, x0: 120, y0: 80, x1: -40, y1: -20 });
    expect(seg.minX).toBe(-40);
    expect(seg.maxX).toBe(120);
    expect(seg.minY).toBe(-20);
    expect(seg.maxY).toBe(80);

    seg.p0.set(-200, 150);
    seg.updateBounds();
    expect(seg.minX).toBe(-200);
    expect(seg.maxX).toBe(-40);
    expect(seg.minY).toBe(-20);
    expect(seg.maxY).toBe(150);
  });

  it('attributes player touches and post hits across team switches, removals, and stadium changes', () => {
    const engine = new EngineInstance('AF 3v3');
    engine.addPlayer(1, 'red');
    engine.addPlayer(2, 'blue');
    engine.startMatch(false);
    engine.fsm.startPlaying();

    // 1. Player touch attribution
    const p1Disc = engine.players.get(1)!;
    engine.ball.pos.set(0, 0);
    engine.ball.vel.set(0, 0);
    p1Disc.pos.set(-engine.ball.radius - p1Disc.radius + 2, 0);
    p1Disc.vel.set(200, 0);
    engine.step(new Map());
    expect(engine.lastTouchPlayer?.id).toBe(1);

    // 2. Switching stadium refreshes post hits
    engine.loadStadium('AF 1v1');
    let postHitCount = 0;
    engine.on('post_hit', () => {
      postHitCount++;
    });
    const post = engine.stadium.posts[0]!;
    engine.ball.pos.set(post.pos.x + post.radius + engine.ball.radius - 2, post.pos.y);
    engine.ball.vel.set(-150, 0);
    engine.soundMask = 0;
    engine.step(new Map());
    expect(postHitCount).toBeGreaterThan(0);
    expect(engine.soundMask & SOUND_POST_HIT).not.toBe(0);

    // 3. Moving player to spec and back re-indexes their disc cleanly
    engine.setPlayerTeam(1, 'spec');
    expect(engine.players.has(1)).toBe(false);
    engine.setPlayerTeam(1, 'red');
    const respawnedDisc = engine.players.get(1)!;
    engine.lastTouchPlayer = null;
    engine.ball.pos.set(0, 0);
    engine.ball.vel.set(0, 0);
    respawnedDisc.pos.set(-engine.ball.radius - respawnedDisc.radius + 2, 0);
    respawnedDisc.vel.set(200, 0);
    engine.step(new Map());
    expect((engine.lastTouchPlayer as { id: number } | null)?.id).toBe(1);

    // 4. Removing player cleans up without breaking ticks
    engine.removePlayer(1);
    expect(() => engine.step(new Map())).not.toThrow();
  });

  it('maintains determinism and fast tick runtime in a 30-player 60 Hz match', () => {
    function createRng(seed: number) {
      let s = seed;
      return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
    }

    const TICKS = 600;
    const rng = createRng(42);
    const allInputs: Map<number, { inputMask: number }>[] = [];
    for (let t = 0; t < TICKS; t++) {
      const m = new Map<number, { inputMask: number }>();
      for (let i = 1; i <= 30; i++) {
        let mask = 0;
        const r = rng();
        if (r < 0.25) mask |= INPUT_FLAG_LEFT;
        else if (r < 0.5) mask |= INPUT_FLAG_RIGHT;
        if (r > 0.4 && r < 0.65) mask |= INPUT_FLAG_UP;
        else if (r > 0.65 && r < 0.9) mask |= INPUT_FLAG_DOWN;
        if (r > 0.85) mask |= INPUT_FLAG_KICK;
        if (r > 0.94) mask |= INPUT_FLAG_DASH;
        m.set(i, { inputMask: mask });
      }
      allInputs.push(m);
    }

    const run30PlayerMatch = () => {
      const engine = new EngineInstance('AF 3v3');
      for (let i = 1; i <= 30; i++) {
        engine.addPlayer(i, i <= 15 ? 'red' : 'blue');
      }
      engine.startMatch(false);
      engine.fsm.startPlaying();
      const t0 = performance.now();
      for (let t = 0; t < TICKS; t++) {
        engine.step(allInputs[t]!);
      }
      const elapsedMs = performance.now() - t0;
      const snap = BinaryProtocol.decodeSnapshot(new DataView(engine.getSnapshot()))!;
      return { snap, avgMsPerTick: elapsedMs / TICKS };
    };

    const run1 = run30PlayerMatch();
    const run2 = run30PlayerMatch();

    // Bit-for-bit identical 30-player state
    expect(run1.snap.tick).toBe(TICKS);
    expect(run1.snap.redScore).toBe(run2.snap.redScore);
    expect(run1.snap.blueScore).toBe(run2.snap.blueScore);
    expect(run1.snap.discs.length).toBe(run2.snap.discs.length);
    for (let i = 0; i < run1.snap.discs.length; i++) {
      expect(run1.snap.discs[i]!.x).toBe(run2.snap.discs[i]!.x);
      expect(run1.snap.discs[i]!.y).toBe(run2.snap.discs[i]!.y);
      expect(run1.snap.discs[i]!.vx).toBe(run2.snap.discs[i]!.vx);
      expect(run1.snap.discs[i]!.vy).toBe(run2.snap.discs[i]!.vy);
    }

    // Performance budget: 30-player 60 Hz tick must stay well within 16.67 ms budget
    expect(run2.avgMsPerTick).toBeLessThan(5.0);
  });
});
