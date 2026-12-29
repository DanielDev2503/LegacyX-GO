import { describe, it, expect } from 'vitest';
import { InputPacket } from '../src/protocol/InputPacket';
import { SnapshotPacket } from '../src/protocol/SnapshotPacket';
import { GameSnapshot } from '../src/game/GameState';
import { INPUT_UP, INPUT_KICK } from '../src/game/Player';
import { MatchPhase } from '../src/game/GameFSM';
import { SOUND_POST_HIT, SOUND_KICK } from '../src/protocol/BinaryProtocol';

describe('Binary Protocol Serialization', () => {
  it('correctly encodes and decodes an InputPacket via DataView', () => {
    const input = {
      sequence: 4289,
      inputMask: INPUT_UP | INPUT_KICK,
      clientTimestamp: 34500
    };

    const buffer = InputPacket.encode(input);
    expect(buffer.byteLength).toBe(InputPacket.BYTE_LENGTH);

    const decoded = InputPacket.decode(buffer);
    expect(decoded).not.toBeNull();
    expect(decoded!.sequence).toBe(4289);
    expect(decoded!.inputMask).toBe(INPUT_UP | INPUT_KICK);
    expect(decoded!.clientTimestamp).toBe(34500);
  });

  it('correctly encodes and decodes a complex SnapshotPacket via DataView', () => {
    const snapshot: GameSnapshot = {
      tick: 12054,
      matchPhase: MatchPhase.PLAYING,
      timerSeconds: 165,
      subStateTimer: 2.5,
      targetTeam: 1,
      scoreRed: 2,
      scoreBlue: 1,
      matchState: MatchPhase.PLAYING,
      matchTimerSeconds: 165,
      redScore: 2,
      blueScore: 1,
      soundMask: SOUND_POST_HIT | SOUND_KICK,

      discs: [
        {
          id: 0,
          team: 0,
          x: 45.25,
          y: -12.5,
          vx: 3.12,
          vy: -1.84,
          radius: 10,
          kicking: false,
          avatar: ''
        },
        {
          id: 1001,
          team: 1,
          x: -120.75,
          y: 35.1,
          vx: 1.5,
          vy: 0.2,
          radius: 15,
          kicking: true,
          avatar: 'CR'
        },
        {
          id: 1002,
          team: 2,
          x: 140.0,
          y: -50.0,
          vx: -2.0,
          vy: 0.0,
          radius: 15,
          kicking: false,
          avatar: 'M9'
        }
      ]
    };

    const buffer = SnapshotPacket.encode(snapshot);
    const expectedBytes = SnapshotPacket.HEADER_LENGTH + 3 * SnapshotPacket.DISC_LENGTH;
    expect(buffer.byteLength).toBe(expectedBytes);
    expect(SnapshotPacket.HEADER_LENGTH).toBe(17);

    const decoded = SnapshotPacket.decode(buffer);
    expect(decoded).not.toBeNull();
    expect(decoded!.soundMask).toBe(SOUND_POST_HIT | SOUND_KICK);
    expect(decoded!.tick).toBe(12054);
    expect(decoded!.matchPhase).toBe(MatchPhase.PLAYING);
    expect(decoded!.matchState).toBe(MatchPhase.PLAYING);
    expect(decoded!.timerSeconds).toBe(165);
    expect(decoded!.matchTimerSeconds).toBe(165);
    expect(decoded!.subStateTimer).toBeCloseTo(2.5, 2);
    expect(decoded!.targetTeam).toBe(1);
    expect(decoded!.scoreRed).toBe(2);
    expect(decoded!.scoreBlue).toBe(1);
    expect(decoded!.redScore).toBe(2);
    expect(decoded!.blueScore).toBe(1);
    expect(decoded!.discs.length).toBe(3);

    // Ball
    expect(decoded!.discs[0].id).toBe(0);
    expect(decoded!.discs[0].team).toBe(0);
    expect(decoded!.discs[0].x).toBeCloseTo(45.25, 2);
    expect(decoded!.discs[0].y).toBeCloseTo(-12.5, 2);

    // Red Player
    expect(decoded!.discs[1].id).toBe(1001);
    expect(decoded!.discs[1].team).toBe(1);
    expect(decoded!.discs[1].kicking).toBe(true);
    expect(decoded!.discs[1].avatar).toBe('CR');
    expect(decoded!.discs[1].x).toBeCloseTo(-120.75, 2);

    // Blue Player
    expect(decoded!.discs[2].id).toBe(1002);
    expect(decoded!.discs[2].team).toBe(2);
    expect(decoded!.discs[2].kicking).toBe(false);
    expect(decoded!.discs[2].avatar).toBe('M9');
  });

  it('correctly encodes and decodes the isGoldenGoal flag in SnapshotPacket header bit 3', () => {
    const snapGolden: GameSnapshot = {
      tick: 500,
      matchPhase: MatchPhase.PLAYING,
      timerSeconds: 45,
      subStateTimer: 0,
      targetTeam: 0,
      scoreRed: 1,
      scoreBlue: 1,
      matchState: MatchPhase.PLAYING,
      matchTimerSeconds: 45,
      redScore: 1,
      blueScore: 1,
      isGoldenGoal: true,
      discs: []
    };

    const buf = SnapshotPacket.encode(snapGolden);
    expect(buf.byteLength).toBe(SnapshotPacket.HEADER_LENGTH); // Exactly 17 bytes!
    const decoded = SnapshotPacket.decode(buf);
    expect(decoded).not.toBeNull();
    expect(decoded!.isGoldenGoal).toBe(true);

    // Verify false case
    snapGolden.isGoldenGoal = false;
    const buf2 = SnapshotPacket.encode(snapGolden);
    const decoded2 = SnapshotPacket.decode(buf2);
    expect(decoded2!.isGoldenGoal).toBe(false);
  });

  it('guards missing, null, or empty disc.avatar during SnapshotPacket.encode', () => {
    const snap: GameSnapshot = {
      tick: 700,
      matchPhase: MatchPhase.PLAYING,
      timerSeconds: 100,
      subStateTimer: 0,
      targetTeam: 0,
      scoreRed: 0,
      scoreBlue: 0,
      matchState: MatchPhase.PLAYING,
      matchTimerSeconds: 100,
      redScore: 0,
      blueScore: 0,
      discs: [
        {
          id: 1,
          team: 1,
          x: 10,
          y: 20,
          vx: 1,
          vy: -1,
          radius: 15,
          kicking: false,
          avatar: undefined as unknown as string
        },
        {
          id: 2,
          team: 2,
          x: -10,
          y: -20,
          vx: 0,
          vy: 0,
          radius: 15,
          kicking: false,
          avatar: null as unknown as string
        },
        {
          id: 3,
          team: 1,
          x: 5,
          y: 5,
          vx: 0,
          vy: 0,
          radius: 15,
          kicking: false,
          avatar: ''
        }
      ]
    };

    const buf = SnapshotPacket.encode(snap);
    const view = new DataView(buf);
    for (let i = 0; i < 3; i++) {
      expect(
        view.getUint16(SnapshotPacket.HEADER_LENGTH + i * SnapshotPacket.DISC_LENGTH + 20, false)
      ).toBe(0x2020);
    }

    const decoded = SnapshotPacket.decode(buf);
    expect(decoded).not.toBeNull();
    expect(decoded!.discs.map((d) => d.avatar)).toEqual(['', '', '']);
  });

  it('rejects non-finite subStateTimer and disc floats in SnapshotPacket.decodeInto without mutating target', () => {
    const valid: GameSnapshot = {
      tick: 900,
      matchPhase: MatchPhase.PLAYING,
      timerSeconds: 80,
      subStateTimer: 1.5,
      targetTeam: 0,
      scoreRed: 1,
      scoreBlue: 2,
      matchState: MatchPhase.PLAYING,
      matchTimerSeconds: 80,
      redScore: 1,
      blueScore: 2,
      discs: [
        { id: 0, team: 0, x: 12, y: 24, vx: 3, vy: -4, radius: 10, kicking: false, avatar: '' },
        { id: 1, team: 1, x: -30, y: 40, vx: 2, vy: 1, radius: 15, kicking: false, avatar: 'AB' }
      ]
    };
    const baseBuf = SnapshotPacket.encode(valid);

    const makeTarget = (): GameSnapshot => ({
      tick: 111,
      matchPhase: MatchPhase.KICKOFF,
      timerSeconds: 10,
      subStateTimer: 0,
      targetTeam: 0,
      scoreRed: 0,
      scoreBlue: 0,
      matchState: MatchPhase.KICKOFF,
      matchTimerSeconds: 10,
      redScore: 0,
      blueScore: 0,
      discs: [
        { id: 99, team: 1, x: 55, y: 66, vx: 0, vy: 0, radius: 15, kicking: false, avatar: 'OK' }
      ]
    });

    // Non-finite subStateTimer
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const corrupted = baseBuf.slice(0);
      new DataView(corrupted).setFloat32(8, bad, false);
      const target = makeTarget();
      expect(SnapshotPacket.decodeInto(corrupted, target)).toBe(false);
      expect(target.tick).toBe(111);
      expect(target.discs).toHaveLength(1);
      expect(target.discs[0]!.x).toBe(55);
    }

    // Non-finite disc x, y, vx, vy on second disc
    for (const fieldOffset of [4, 8, 12, 16]) {
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const corrupted = baseBuf.slice(0);
        new DataView(corrupted).setFloat32(
          SnapshotPacket.HEADER_LENGTH + SnapshotPacket.DISC_LENGTH + fieldOffset,
          bad,
          false
        );
        const target = makeTarget();
        expect(SnapshotPacket.decodeInto(corrupted, target)).toBe(false);
        expect(target.tick).toBe(111);
        expect(target.discs).toHaveLength(1);
        expect(target.discs[0]!.x).toBe(55);
      }
    }
  });
});
