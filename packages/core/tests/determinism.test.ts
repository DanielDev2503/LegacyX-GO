import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { DEFAULT_PHYSICS_MODIFIERS, EngineInstance } from '../src/index';
import {
  PlayerInput,
  INPUT_FLAG_UP,
  INPUT_FLAG_DOWN,
  INPUT_FLAG_LEFT,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_KICK,
  INPUT_FLAG_DASH
} from '../src/protocol/BinaryProtocol';

const parsedTicks = Number.parseInt(process.env.DETERMINISM_TICKS ?? '', 10);
const DEFAULT_TICKS = Number.isFinite(parsedTicks) && parsedTicks > 0 ? parsedTicks : 3600;
const GOLDEN_SNAPSHOT_SHA256 = '0374e957f14774a8b7f7c1e3282b0896a8e5a4d70acf87033298edef92d4f83c';

describe('Deterministic 60 Hz Physics Benchmark', () => {
  it(`reproduces bit-for-bit identical state across ${DEFAULT_TICKS.toLocaleString('en-US')} ticks for 6 players (3v3)`, () => {
    // Generador pseudoaleatorio determinista LCG (semilla fija 1337)
    function createPseudoRandom(seed: number) {
      let s = seed;
      return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
    }

    const TICKS = DEFAULT_TICKS; // 3600 ticks por defecto (60s @ 60Hz)
    const rng = createPseudoRandom(1337);

    // Pre-generar matriz de inputs deterministas [tick][playerId]
    const precomputedInputs: Array<Map<number, PlayerInput>> = [];
    const playerIds = [1, 2, 3, 4, 5, 6];

    for (let t = 0; t < TICKS; t++) {
      const tickInputs = new Map<number, PlayerInput>();
      for (const id of playerIds) {
        let mask = 0;
        const r = rng();
        if (r < 0.25) mask |= INPUT_FLAG_LEFT;
        else if (r < 0.5) mask |= INPUT_FLAG_RIGHT;
        if (r > 0.4 && r < 0.65) mask |= INPUT_FLAG_UP;
        else if (r > 0.65 && r < 0.9) mask |= INPUT_FLAG_DOWN;
        if (r > 0.85) mask |= INPUT_FLAG_KICK;
        if (r > 0.92) mask |= INPUT_FLAG_DASH;

        tickInputs.set(id, {
          sequence: t,
          inputMask: mask,
          clientTimestamp: t * 16
        });
      }
      precomputedInputs.push(tickInputs);
    }

    // Ejecución 1
    const engine1 = new EngineInstance('AF 3v3');
    engine1.addPlayer(1, 'red');
    engine1.addPlayer(2, 'red');
    engine1.addPlayer(3, 'red');
    engine1.addPlayer(4, 'blue');
    engine1.addPlayer(5, 'blue');
    engine1.addPlayer(6, 'blue');
    engine1.startMatch();

    for (let t = 0; t < TICKS; t++) {
      engine1.step(precomputedInputs[t]);
    }

    const state1 = engine1.getState();
    const snapshot1 = new Uint8Array(engine1.getSnapshot());

    // Ejecución 2 (desde cero con idéntica configuración e inputs)
    const engine2 = new EngineInstance('AF 3v3');
    engine2.addPlayer(1, 'red');
    engine2.addPlayer(2, 'red');
    engine2.addPlayer(3, 'red');
    engine2.addPlayer(4, 'blue');
    engine2.addPlayer(5, 'blue');
    engine2.addPlayer(6, 'blue');
    engine2.startMatch();

    for (let t = 0; t < TICKS; t++) {
      engine2.step(precomputedInputs[t]);
    }

    const state2 = engine2.getState();
    const snapshot2 = new Uint8Array(engine2.getSnapshot());

    // Verificaciones exactas
    expect(state1.tick).toBe(TICKS);
    expect(state2.tick).toBe(TICKS);
    expect(state1.phase).toBe(state2.phase);
    expect(state1.redScore).toBe(state2.redScore);
    expect(state1.blueScore).toBe(state2.blueScore);

    // Comparación entidad por entidad
    expect(state1.discs.length).toBe(state2.discs.length);
    for (let i = 0; i < state1.discs.length; i++) {
      const d1 = state1.discs[i];
      const d2 = state2.discs[i];
      expect(d1.id).toBe(d2.id);
      expect(d1.x).toBe(d2.x);
      expect(d1.y).toBe(d2.y);
      expect(d1.vx).toBe(d2.vx);
      expect(d1.vy).toBe(d2.vy);
      expect(d1.flags).toBe(d2.flags);
    }

    // Comparación binaria byte a byte del snapshot WebRTC y Golden Hash SHA-256
    expect(snapshot1).toEqual(snapshot2);
    const digest1 = createHash('sha256').update(snapshot1).digest('hex');
    const digest2 = createHash('sha256').update(snapshot2).digest('hex');
    expect(digest1).toBe(digest2);
    if (TICKS === 3600) {
      expect(digest1).toBe(GOLDEN_SNAPSHOT_SHA256);
    }
  });
});

function createPlayingEngine(
  modifiers: Partial<typeof DEFAULT_PHYSICS_MODIFIERS> = {}
): EngineInstance {
  const engine = new EngineInstance('classic', {
    modifiers: { ...DEFAULT_PHYSICS_MODIFIERS, ...modifiers }
  });
  engine.addPlayer(1, 'red');
  engine.startMatch(false);
  engine.fsm.startPlaying();
  return engine;
}

describe('Wired Physics Modifiers', () => {
  it('applies gravity at startup and via applyModifiers while keeping default gravity at 0', () => {
    const defaultEngine = createPlayingEngine();
    for (let t = 0; t < 30; t++) defaultEngine.step(new Map());
    expect(defaultEngine.ball.pos.y).toBe(0);
    expect(defaultEngine.ball.vel.y).toBe(0);

    const gravityEngine = createPlayingEngine({ gravity: 40 });
    for (let t = 0; t < 30; t++) gravityEngine.step(new Map());
    expect(gravityEngine.ball.vel.y).toBeGreaterThan(5);
    expect(gravityEngine.ball.pos.y).toBeGreaterThan(1);

    gravityEngine.applyModifiers({ gravity: -50 });
    gravityEngine.ball.pos.set(0, 0);
    gravityEngine.ball.vel.set(0, 0);
    for (let t = 0; t < 30; t++) gravityEngine.step(new Map());
    expect(gravityEngine.ball.vel.y).toBeLessThan(-5);
    expect(gravityEngine.ball.pos.y).toBeLessThan(-1);
  });

  it('scales linear damping with airDensity while keeping airDensity=1.0 unchanged', () => {
    const runBallSpeed = (airDensity: number, viaApply = false): number => {
      const engine = createPlayingEngine(viaApply ? {} : { airDensity });
      if (viaApply) engine.applyModifiers({ airDensity });
      engine.ball.pos.set(0, 0);
      engine.ball.vel.set(300, 0);
      for (let t = 0; t < 30; t++) engine.step(new Map());
      return engine.ball.vel.x;
    };

    const vacuumSpeed = runBallSpeed(0.0);
    const defaultSpeed = runBallSpeed(1.0);
    const denseSpeed = runBallSpeed(2.5, true);

    expect(vacuumSpeed).toBeCloseTo(300, 6);
    expect(vacuumSpeed).toBeGreaterThan(defaultSpeed);
    expect(defaultSpeed).toBeGreaterThan(denseSpeed);
  });

  it('applies wallBounciness including super-elastic values above ball.bounciness and across loadStadium', () => {
    const measureWallRebound = (wallBounciness: number, reloadStadium = false): number => {
      const engine = createPlayingEngine({ wallBounciness });
      if (reloadStadium) {
        engine.loadStadium('small');
        engine.fsm.startPlaying();
      }
      engine.ball.damping = 1.0;
      engine.ball.pos.set(0, -engine.stadium.halfHeight + engine.ball.radius + 2);
      engine.ball.vel.set(0, -240);
      engine.step(new Map());
      return engine.ball.vel.y;
    };

    const lowRebound = measureWallRebound(0.2);
    const defaultRebound = measureWallRebound(DEFAULT_PHYSICS_MODIFIERS.wallBounciness);
    const superElasticRebound = measureWallRebound(1.2);
    const reloadedSuperRebound = measureWallRebound(1.2, true);

    expect(lowRebound).toBeGreaterThan(0);
    expect(lowRebound).toBeLessThan(defaultRebound);
    expect(defaultRebound).toBeLessThan(superElasticRebound);
    expect(superElasticRebound).toBeGreaterThan(240);
    expect(reloadedSuperRebound).toBeGreaterThan(240);
  });

  it('applies postBounciness including super-elastic values above ball.bounciness and across applyModifiers/loadStadium', () => {
    const measurePostRebound = (postBounciness: number, viaApply = false): number => {
      const engine = createPlayingEngine(viaApply ? {} : { postBounciness });
      if (viaApply) {
        engine.applyModifiers({ postBounciness });
        engine.loadStadium('classic');
        engine.fsm.startPlaying();
      }
      const post = engine.stadium.posts[0]!;
      engine.ball.damping = 1.0;
      engine.ball.pos.set(post.pos.x + post.radius + engine.ball.radius + 2, post.pos.y);
      engine.ball.vel.set(-240, 0);
      engine.step(new Map());
      return engine.ball.vel.x;
    };

    const lowRebound = measurePostRebound(0.2);
    const defaultRebound = measurePostRebound(DEFAULT_PHYSICS_MODIFIERS.postBounciness);
    const superElasticRebound = measurePostRebound(1.3, true);

    expect(lowRebound).toBeGreaterThan(0);
    expect(lowRebound).toBeLessThan(defaultRebound);
    expect(defaultRebound).toBeLessThan(superElasticRebound);
    expect(superElasticRebound).toBeGreaterThan(240);
  });

  it('scales GoalNet kSpring from netElasticity while preserving default underdamped spring', () => {
    const defaultEngine = createPlayingEngine();
    expect(defaultEngine.world.goalNetLeft!.kSpring).toBeCloseTo(0.14, 6);

    const softEngine = createPlayingEngine({ netElasticity: 0.15 });
    const stiffEngine = createPlayingEngine({ netElasticity: 0.9 });
    expect(softEngine.world.goalNetLeft!.kSpring).toBeLessThan(0.14);
    expect(stiffEngine.world.goalNetLeft!.kSpring).toBeGreaterThan(0.14);

    const mid = 7;
    const softNet = softEngine.world.goalNetLeft!;
    const stiffNet = stiffEngine.world.goalNetLeft!;
    softNet.posX[mid] = softNet.restPosX[mid]! - 10;
    softNet.oldPosX[mid] = softNet.posX[mid]!;
    stiffNet.posX[mid] = stiffNet.restPosX[mid]! - 10;
    stiffNet.oldPosX[mid] = stiffNet.posX[mid]!;

    for (let t = 0; t < 4; t++) {
      softNet.step(1 / 60);
      stiffNet.step(1 / 60);
    }

    const softDisplacement = Math.abs(softNet.posX[mid]! - softNet.restPosX[mid]!);
    const stiffDisplacement = Math.abs(stiffNet.posX[mid]! - stiffNet.restPosX[mid]!);
    expect(stiffDisplacement).toBeLessThan(softDisplacement);
  });

  it('scales GoalNet damping from netDamping at startup and via applyModifiers', () => {
    const defaultEngine = createPlayingEngine();
    expect(defaultEngine.world.goalNetLeft!.damping).toBeCloseTo(0.05, 6);

    const lowDampEngine = createPlayingEngine({ netDamping: 0.04 });
    const highDampEngine = createPlayingEngine();
    highDampEngine.applyModifiers({ netDamping: 0.48 });

    expect(lowDampEngine.world.goalNetLeft!.damping).toBeLessThan(0.05);
    expect(highDampEngine.world.goalNetLeft!.damping).toBeGreaterThan(0.05);

    const mid = 7;
    const lowNet = lowDampEngine.world.goalNetLeft!;
    const highNet = highDampEngine.world.goalNetLeft!;
    lowNet.posX[mid] = lowNet.restPosX[mid]! - 10;
    lowNet.oldPosX[mid] = lowNet.posX[mid]!;
    highNet.posX[mid] = highNet.restPosX[mid]! - 10;
    highNet.oldPosX[mid] = highNet.posX[mid]!;

    for (let t = 0; t < 60; t++) {
      lowNet.step(1 / 60);
      highNet.step(1 / 60);
    }

    expect(highNet.maxDeviation()).toBeLessThan(lowNet.maxDeviation());
  });

  it('wires magnusCoefficient for passive spin deflection and syncs new fields in copyStateTo', () => {
    const runPassiveMagnus = (magnusCoefficient: number): number => {
      const engine = createPlayingEngine({ magnusCoefficient });
      engine.ball.pos.set(0, 0);
      engine.ball.vel.set(300, 0);
      engine.ball.spin = 15;
      engine.ball.isCurving = false;
      for (let t = 0; t < 15; t++) engine.step(new Map());
      return Math.abs(engine.ball.vel.y);
    };

    const zeroDeflection = runPassiveMagnus(0);
    const defaultDeflection = runPassiveMagnus(DEFAULT_PHYSICS_MODIFIERS.magnusCoefficient);
    const strongDeflection = runPassiveMagnus(0.01);

    expect(zeroDeflection).toBe(0);
    expect(defaultDeflection).toBeGreaterThan(0);
    expect(strongDeflection).toBeGreaterThan(defaultDeflection);

    const src = createPlayingEngine({
      gravity: 25,
      airDensity: 1.8,
      magnusCoefficient: 0.008,
      netElasticity: 0.75,
      netDamping: 0.3,
      wallBounciness: 1.1,
      postBounciness: 1.25
    });
    const dst = createPlayingEngine();
    src.copyStateTo(dst);

    expect(dst.world.gravityY).toBe(25);
    expect(dst.world.airDensity).toBe(1.8);
    expect(dst.world.magnusCoefficient).toBe(0.008);
    expect(dst.world.netElasticity).toBe(0.75);
    expect(dst.world.netDamping).toBe(0.3);
    expect(dst.world.goalNetLeft!.kSpring).toBeCloseTo(src.world.goalNetLeft!.kSpring, 6);
    expect(dst.world.goalNetLeft!.damping).toBeCloseTo(src.world.goalNetLeft!.damping, 6);
  });
});
