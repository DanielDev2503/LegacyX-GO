import { describe, expect, it } from 'vitest';
import {
  BinaryProtocol,
  EngineInstance,
  MatchPhase,
  type GameStateSnapshot,
  type GoalExplosionMessage
} from '../src/index';

describe('Cosmetic Loadout Synchronization & Zero SnapshotPacket Bloat', () => {
  it('stores and retrieves player cosmetic loadout metadata on EngineInstance without altering BinaryProtocol sizes', () => {
    const engine = new EngineInstance('AF 3v3');
    engine.addPlayer(1, 'red');
    engine.setPlayerLoadout(1, {
      turboSkinId: 'turbo_prismatic',
      magnusSkinId: 'magnus_golden_comet',
      goalExplosionId: 'explosion_supernova',
      goalExplosionPhysics: 'black_hole'
    });

    const loadout = engine.getPlayerLoadout(1);
    expect(loadout).toEqual({
      turboSkinId: 'turbo_prismatic',
      magnusSkinId: 'magnus_golden_comet',
      goalExplosionId: 'explosion_supernova',
      goalExplosionPhysics: 'black_hole'
    });

    engine.triggerGoalExplosion(540, 10, 'black_hole', 'explosion_supernova', 1, 180);
    const activeExp = engine.getActiveGoalExplosion();
    expect(activeExp.active).toBe(true);
    expect(activeExp.physicsType).toBe('black_hole');
    expect(activeExp.explosionId).toBe('explosion_supernova');
    expect(activeExp.originX).toBe(540);
    expect(activeExp.originY).toBe(10);
  });

  it('keeps 60Hz BinaryProtocol snapshot and input packet byte sizes identical', () => {
    const snapA: GameStateSnapshot = {
      tick: 1200,
      phase: MatchPhase.PLAYING,
      matchTimer: 95,
      redScore: 1,
      blueScore: 1,
      soundMask: 0,
      discs: [
        { id: 0, x: 100, y: -45, vx: 320, vy: -90, team: 0, flags: 8, stamina: 100, spin: 0.25 },
        { id: 1, x: -120, y: 30, vx: 210, vy: 15, team: 1, flags: 16, stamina: 88, spin: 0 }
      ]
    };

    const bufA = BinaryProtocol.encodeSnapshot(snapA);
    const bufB = BinaryProtocol.encodeSnapshot({ ...snapA, tick: 1201 });
    expect(bufA.byteLength).toBe(bufB.byteLength);

    const decoded = BinaryProtocol.decodeSnapshot(new DataView(bufA));
    expect(decoded).not.toBeNull();
    expect(decoded!.discs).toHaveLength(2);
    expect(Object.keys(decoded!.discs[0]!)).not.toContain('turboSkinId');
    expect(Object.keys(decoded!.discs[0]!)).not.toContain('goalExplosionId');

    const inputBuf = BinaryProtocol.encodeInput({ dirX: 1, dirY: 0, kick: true });
    expect(inputBuf.byteLength).toBe(BinaryProtocol.INPUT_SIZE);
  });

  it('supports GOAL_EXPLOSION control message shape cleanly', () => {
    const msg: GoalExplosionMessage = {
      type: 'GOAL_EXPLOSION',
      goalX: 525,
      goalY: -12,
      explosionId: 'explosion_holo_emblem',
      physicsType: 'seismic_pulse',
      scorerPlayerId: 4,
      isOwnGoal: false
    };
    expect(msg.type).toBe('GOAL_EXPLOSION');
    expect(msg.physicsType).toBe('seismic_pulse');
  });

  it('preserves ball spin, magnusOwnerId, and active goalExplosion across BinaryProtocol -> Non-Host setState -> copyStateTo -> extrapolation steps without packet bloat', () => {
    const host = new EngineInstance('AF 3v3');
    const p1 = host.addPlayer(7, 'red');
    host.addPlayer(2, 'blue');
    host.startMatch(false);
    host.fsm.startPlaying();

    // Give ball active curve owned by player 7
    host.ball.pos.set(0, 0);
    host.ball.vel.set(350, 0);
    host.ball.isCurvingAllowed = true;
    host.ball.magnusControllerId = '7';
    host.ball.lastKickerId = '7';
    host.ball.magnusTimer = 0.6;
    host.ball.applyMagnusCurve(false, true, 6.25);

    const buf = host.getSnapshot();
    expect(buf.byteLength).toBe(
      BinaryProtocol.SNAPSHOT_HEADER_SIZE + 3 * BinaryProtocol.DISC_RECORD_SIZE
    );

    const decoded = BinaryProtocol.decodeSnapshot(new DataView(buf))!;
    const clientSim = new EngineInstance('AF 3v3');
    const clientExtrap = new EngineInstance('AF 3v3');
    clientSim.setState(decoded);
    expect(clientSim.ball.isCurving).toBe(true);
    expect(Math.abs(clientSim.ball.spin)).toBeGreaterThan(0.001);
    expect(clientSim.ball.magnusControllerId).toBe('7');

    // Extrapolation step (isReplay = true) MUST preserve ball spin instead of wiping it to 0
    clientSim.copyStateTo(clientExtrap);
    clientExtrap.step(new Map(), true);
    expect(Math.abs(clientExtrap.ball.spin)).toBeGreaterThan(0.001);
    expect(clientExtrap.ball.isCurving).toBe(true);

    // Goal explosion state also survives copyStateTo for extrapolation parity
    clientSim.triggerGoalExplosion(420, 0, 'radial_push', 'explosion_storm', p1.id, 180);
    clientSim.copyStateTo(clientExtrap);
    expect(clientExtrap.getActiveGoalExplosion().active).toBe(true);
    expect(clientExtrap.getActiveGoalExplosion().explosionId).toBe('explosion_storm');
  });
});
