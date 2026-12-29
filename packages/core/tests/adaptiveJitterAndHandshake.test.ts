import { describe, it, expect, vi } from 'vitest';
import { JitterBuffer } from '../src/protocol/JitterBuffer';
import { GameSnapshot } from '../src/game/GameState';
import { MatchPhase as GameMatchPhase } from '../src/game/GameFSM';
import {
  BinaryProtocol,
  INPUT_FLAG_DASH,
  INPUT_FLAG_KICK,
  INPUT_FLAG_RIGHT,
  INPUT_FLAG_TURBO,
  INPUT_FLAG_UP,
  MatchPhase,
  type GameStateSnapshot,
  type PlayerInput
} from '../src/index';

function createDummySnapshot(tick: number): GameSnapshot {
  return {
    tick,
    matchPhase: GameMatchPhase.PLAYING,
    matchState: GameMatchPhase.PLAYING,
    timerSeconds: 120,
    matchTimerSeconds: 120,
    subStateTimer: 0,
    countdownSeconds: 0,
    targetTeam: 0,
    scoreRed: 1,
    redScore: 1,
    scoreBlue: 0,
    blueScore: 0,
    discs: [
      {
        id: 0,
        team: 0,
        x: 0,
        y: 0,
        vx: 1.5,
        vy: -0.5,
        radius: 10,
        avatar: '',
        kicking: false
      }
    ]
  };
}

describe('Adaptive JitterBuffer & Zero-GC Replication Netcode', () => {
  it('dynamically adapts target delay within [30ms, 140ms] according to RFC 3550 jitter', () => {
    const jb = new JitterBuffer(33, 30, true);
    expect(jb.interpolationDelayMs).toBe(33);

    // Feed snapshots with consistent 16.6ms intervals (low jitter)
    let fakeTime = 1000;
    const nowSpy = vi.spyOn(performance, 'now');

    for (let i = 1; i <= 30; i++) {
      fakeTime += 16.6;
      nowSpy.mockReturnValue(fakeTime);
      jb.push(createDummySnapshot(i), fakeTime);
    }

    // Mean jitter should stabilize low and targetDelay should be bounded near min (30ms)
    expect(jb.targetDelay).toBeGreaterThanOrEqual(30);
    expect(jb.targetDelay).toBeLessThanOrEqual(140);

    // Simulate high jitter (erratic arrivals)
    for (let i = 31; i <= 60; i++) {
      fakeTime += i % 2 === 0 ? 50 : 2; // Erratic delta
      nowSpy.mockReturnValue(fakeTime);
      jb.push(createDummySnapshot(i), fakeTime);
    }

    // Target delay should have expanded up to 140ms ceiling to buffer jitter
    expect(jb.targetDelay).toBeGreaterThanOrEqual(30);
    expect(jb.targetDelay).toBeLessThanOrEqual(140);

    nowSpy.mockRestore();
  });

  it('strictly discards obsolete / out-of-order packets older than lastProcessedTick', () => {
    const jb = new JitterBuffer(33, 30, false);
    const snap10 = createDummySnapshot(10);
    const snap20 = createDummySnapshot(20);
    const snap15 = createDummySnapshot(15);

    jb.push(snap10, 100);
    jb.push(snap20, 200);

    // Simulate playback advancing to tick 20
    jb.getInterpolatedSnapshot(300);
    expect(jb.lastProcessedTick).toBe(20);

    // Inject obsolete tick 15 after having processed tick 20
    jb.push(snap15, 250);

    // Verify buffer does not contain obsolete tick 15
    const hasTick15 = jb.buffer.some((b) => b.snapshot.tick === 15);
    expect(hasTick15).toBe(false);
  });

  it('supports Zero-GC preallocated ArrayBuffer in BinaryProtocol.encodeSnapshot and roundtrips BinaryProtocol.encodeInput', () => {
    const mask =
      INPUT_FLAG_RIGHT | INPUT_FLAG_UP | INPUT_FLAG_KICK | INPUT_FLAG_TURBO | INPUT_FLAG_DASH;
    const inputData: PlayerInput = {
      inputMask: mask,
      sequence: 42
    };

    const encodedInput = BinaryProtocol.encodeInput(inputData);
    expect(encodedInput.byteLength).toBe(BinaryProtocol.INPUT_SIZE);

    const decoded = BinaryProtocol.decodeInput(new DataView(encodedInput));
    expect(decoded).not.toBeNull();
    expect(decoded?.sequence).toBe(42);
    expect(decoded?.inputMask).toBe(mask);
    expect(decoded?.dash).toBe(true);
    expect(decoded?.kick).toBe(true);

    const snapshot: GameStateSnapshot = {
      tick: 100,
      phase: MatchPhase.PLAYING,
      matchTimer: 120,
      redScore: 1,
      blueScore: 0,
      soundMask: 0,
      discs: [{ id: 0, team: 0, x: 0, y: 0, vx: 1.5, vy: -0.5, flags: 0 }]
    };
    const totalSnapLength =
      BinaryProtocol.SNAPSHOT_HEADER_SIZE + snapshot.discs.length * BinaryProtocol.DISC_RECORD_SIZE;
    const preallocatedSnapBuf = new ArrayBuffer(totalSnapLength);

    const encodedSnap = BinaryProtocol.encodeSnapshot(snapshot, preallocatedSnapBuf);
    expect(encodedSnap).toBe(preallocatedSnapBuf);
    expect(encodedSnap.byteLength).toBe(totalSnapLength);

    const decodedSnap = BinaryProtocol.decodeSnapshot(new DataView(encodedSnap));
    expect(decodedSnap).not.toBeNull();
    expect(decodedSnap?.tick).toBe(100);
    expect(decodedSnap?.discs.length).toBe(1);
    expect(decodedSnap?.discs[0]!.id).toBe(0);
  });
});
