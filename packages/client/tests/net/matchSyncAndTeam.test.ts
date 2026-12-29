import { describe, it, expect } from 'vitest';
import { canChangeTeam } from '../../src/controllers/GameApp';
import { BinaryProtocol, EngineInstance, MatchPhase as CoreMatchPhase } from '@legacyx/core';
import { SharedSimSync } from '../../src/net/SharedSimSync';

describe('canChangeTeam Authorization Logic', () => {
  it('allows admin to move anyone regardless of teamsLocked', () => {
    // canChangeTeam(senderPeerId, targetPlayerId, teamsLocked, isAdmin)
    expect(canChangeTeam('host_1', 'peer_2', false, true)).toBe(true);
    expect(canChangeTeam('host_1', 'peer_2', true, true)).toBe(true);
    expect(canChangeTeam('host_1', 'host_1', true, true)).toBe(true);
  });

  it('allows non-admin to move self when teams are unlocked', () => {
    expect(canChangeTeam('peer_2', 'peer_2', false, false)).toBe(true);
  });

  it('rejects non-admin moving self when teams are locked', () => {
    expect(canChangeTeam('peer_2', 'peer_2', true, false)).toBe(false);
  });

  it('rejects non-admin moving another player even when teams are unlocked', () => {
    expect(canChangeTeam('peer_2', 'peer_3', false, false)).toBe(false);
  });
});

describe('Match State Sync and Pause Freeze', () => {
  it('preserves velocities in EngineInstance during PAUSE without stepping physics', () => {
    const engine = new EngineInstance('classic');
    engine.addPlayer(1, 'red');
    engine.startMatch(false);
    engine.fsm.startPlaying();

    expect(engine.fsm.currentState).toBe(CoreMatchPhase.PLAYING);

    // Give ball and player some velocity
    engine.ball.vel.set(25, -15);
    const disc = engine.players.get(1)!;
    disc.vel.set(-10, 30);

    // Active snapshot has velocities
    const activeSnap = BinaryProtocol.decodeSnapshot(new DataView(engine.getSnapshot()))!;
    expect(activeSnap.discs[0]!.vx).toBeCloseTo(25, 1);
    expect(activeSnap.discs[0]!.vy).toBeCloseTo(-15, 1);

    // Pause match
    engine.togglePause();
    expect(engine.fsm.currentState).toBe(CoreMatchPhase.PAUSE);

    const ballX = engine.ball.pos.x;
    engine.step(new Map());
    expect(engine.ball.pos.x).toBe(ballX);

    // Internal velocities on the discs are preserved for when the match resumes
    expect(engine.ball.vel.x).toBe(25);
    expect(engine.ball.vel.y).toBe(-15);
    expect(disc.vel.x).toBe(-10);
    expect(disc.vel.y).toBe(30);
  });

  it('stops extrapolation and zeros rendered velocities in SharedSimSync during PAUSE', () => {
    const sync = new SharedSimSync('mediano');
    sync.onSnapshot(
      {
        tick: 1,
        phase: CoreMatchPhase.PLAYING,
        matchTimer: 180,
        redScore: 0,
        blueScore: 0,
        soundMask: 0,
        discs: [{ id: 0, team: 0, x: 10, y: 5, vx: 100, vy: 50, flags: 0 }]
      },
      1000
    );

    const activeSnap = sync.buildRenderSnapshot(100, 1000)!;
    expect(activeSnap.discs[0]!.x).toBeGreaterThan(10);

    sync.onSnapshot(
      {
        tick: 2,
        phase: CoreMatchPhase.PAUSE,
        matchTimer: 180,
        redScore: 0,
        blueScore: 0,
        soundMask: 0,
        discs: [{ id: 0, team: 0, x: 10, y: 5, vx: 100, vy: 50, flags: 0 }]
      },
      1016
    );
    sync.update(0.1, 1500);
    const pausedSnap = sync.buildRenderSnapshot(150, 1500)!;
    expect(pausedSnap.discs[0]!.vx).toBe(0);
    expect(pausedSnap.discs[0]!.vy).toBe(0);
    expect(pausedSnap.discs[0]!.x).toBe(10);
    expect(pausedSnap.discs[0]!.y).toBe(5);
  });
});
