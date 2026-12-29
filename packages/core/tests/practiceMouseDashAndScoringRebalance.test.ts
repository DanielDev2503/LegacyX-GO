import { describe, it, expect, beforeEach } from 'vitest';
import {
  BinaryProtocol,
  COMPLETED_PASS_COOLDOWN_TICKS,
  DASH_TICKS,
  EngineInstance,
  INPUT_FLAG_DASH,
  INPUT_FLAG_KICK,
  INPUT_FLAG_MOUSE_AIM,
  INPUT_FLAG_RIGHT,
  MatchPhase,
  MIN_PASS_DISTANCE_PX,
  SHOT_ON_GOAL_COOLDOWN_TICKS,
  isBallOnGoalCorridor,
  type ScoreEventEmitPayload
} from '../src/index';

describe('Gates 3, 4, 5 & BinaryProtocol 12-Byte Mouse Aim', () => {
  let engine: EngineInstance;

  beforeEach(() => {
    engine = new EngineInstance('classic');
  });

  describe('Gate 3: Practice Mode Kickoff Unlock & Match Limits (0 = Unlimited)', () => {
    it('bypasses center-circle and midfield barriers in isPracticeMode after a solo goal', () => {
      engine.isPracticeMode = true;
      engine.setTimeLimit(0);
      engine.setScoreLimit(0);

      engine.addPlayer(1, 'red');
      engine.startMatch(false);
      engine.isNeutralKickoff = false;
      engine.kickoffPossessingTeam = 'blue';

      const disc = engine.players.get(1)!;
      engine.ball.pos.set(0, -120);
      disc.pos.set(-15, 0);
      disc.vel.set(220, 0);

      for (let i = 0; i < 12; i++) {
        engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
      }

      // Red player entered center circle and crossed x > 0 freely without barrier repulsion
      expect(disc.pos.x).toBeGreaterThan(0);
      expect(engine.shouldBypassKickoffBarriers()).toBe(true);
    });

    it('enforces kickoff barriers in 1v1+ normal matches and unblocks empty-team kickoffs after disconnects', () => {
      engine.isPracticeMode = false;
      engine.addPlayer(1, 'red');
      engine.addPlayer(2, 'blue');
      engine.startMatch(false);
      engine.isNeutralKickoff = false;
      engine.kickoffPossessingTeam = 'blue';
      expect(engine.shouldBypassKickoffBarriers()).toBe(false);

      const redDisc = engine.players.get(1)!;
      engine.ball.pos.set(300, 0);
      redDisc.pos.set(-60, 0);
      redDisc.vel.set(120, 0);
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
      expect(redDisc.pos.x).toBeLessThanOrEqual(-redDisc.radius + 0.01);

      // Disconnect Blue -> kickoff reconciles to neutral so Red is unblocked
      engine.removePlayer(2);
      expect(engine.isNeutralKickoff || engine.shouldBypassKickoffBarriers()).toBe(true);
    });

    it('respects unlimited timeLimit=0 / scoreLimit=0 vs explicit scoreLimit=2 victory trigger', () => {
      engine.setTimeLimit(0);
      engine.setScoreLimit(0);
      engine.addPlayer(1, 'red');
      engine.addPlayer(2, 'blue');
      engine.startMatch(false);
      engine.fsm.startPlaying();

      for (let i = 0; i < 120; i++) engine.step(new Map());
      expect(engine.fsm.currentState).toBe(MatchPhase.PLAYING);

      // Explicit scoreLimit = 2
      engine.setScoreLimit(2);
      engine.fsm.redScore = 1;
      engine.ball.pos.set(engine.stadium.halfWidth + 20, 0);
      engine.step(new Map());
      expect(engine.fsm.redScore).toBe(2);
      expect(engine.fsm.currentState).toBe(MatchPhase.CELEBRATION);
    });
  });

  describe('Gate 4: 7-Tick Dash Cooldown (1.0s) & Moving Stamina Regen (0% - 200%)', () => {
    it('runs Dash for 7 ticks, enforces 60-tick (1.0s) cooldown, and allows re-dash after cooldown expires', () => {
      expect(DASH_TICKS).toBe(7);
      engine.applyModifiers({ dashCooldown: 1.0, staminaRegenMoving: false, dashesPerFullBar: 4 });
      engine.addPlayer(1, 'red');
      engine.startMatch(false);
      engine.fsm.startPlaying();
      engine.ball.pos.set(0, 300);

      const disc = engine.players.get(1)!;
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
      expect(disc.stamina).toBe(75);
      expect(disc.isDashing).toBe(true);

      for (let i = 0; i < 6; i++) {
        engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
      }
      expect(disc.isDashing).toBe(false);

      // Blocked during cooldown
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
      expect(disc.stamina).toBe(75);

      // Wait out remaining cooldown
      for (let i = 0; i < 60; i++) {
        engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
      }
      engine.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT | INPUT_FLAG_DASH }]]));
      expect(disc.stamina).toBe(50);
    });

    it('scales moving stamina regeneration accurately at 0%, 100%, and 200%', () => {
      const measureRegen = (rate: number) => {
        const eng = new EngineInstance('classic');
        eng.addPlayer(1, 'red');
        eng.startMatch(false);
        eng.fsm.startPlaying();
        eng.ball.pos.set(0, 300);
        eng.applyModifiers({
          staminaRechargeDelay: 0,
          staminaRechargeRate: 25,
          staminaRegenMoving: rate > 0,
          staminaRegenMovingRate: rate
        });
        const p = eng.players.get(1)!;
        p.stamina = 40;
        for (let i = 0; i < 60; i++) {
          eng.step(new Map([[1, { inputMask: INPUT_FLAG_RIGHT }]]));
        }
        return p.stamina - 40;
      };

      const r0 = measureRegen(0);
      const r100 = measureRegen(100);
      const r200 = measureRegen(200);

      expect(r0).toBe(0);
      expect(r100).toBeGreaterThan(20);
      expect(r200).toBeGreaterThan(r100 * 1.8);
    });
  });

  describe('Gate 5: Rebalanced Scoring & Anti-Spam Cooldowns', () => {
    it('exports calibrated scoring constants and evaluates isBallOnGoalCorridor accurately', () => {
      expect(SHOT_ON_GOAL_COOLDOWN_TICKS).toBe(240);
      expect(COMPLETED_PASS_COOLDOWN_TICKS).toBe(180);
      expect(MIN_PASS_DISTANCE_PX).toBe(140);

      expect(isBallOnGoalCorridor(0, 0, 300, 0, 'blue', 420, 80)).toBe(true);
      expect(isBallOnGoalCorridor(0, 0, -300, 0, 'blue', 420, 80)).toBe(false);
      expect(isBallOnGoalCorridor(0, 0, 300, 200, 'blue', 420, 80)).toBe(false);
      expect(isBallOnGoalCorridor(0, 0, -300, 0, 'red', 420, 80)).toBe(true);
    });

    it('emits score events and awards stats in EngineInstance for both isPracticeMode=true and 1v0 during PLAYING while blocking non-PLAYING phases', () => {
      const events: ScoreEventEmitPayload[] = [];
      engine.isPracticeMode = true;
      engine.addPlayer(1, 'red');
      engine.startMatch(false);
      engine.fsm.startPlaying();
      engine.on('score_event', (e) => events.push(e));

      expect(engine.canAwardMatchPoints()).toBe(true);

      const hw = engine.stadium.halfWidth;
      engine.ball.pos.set(hw - 15, 0);
      engine.ball.vel.set(400, 0);
      engine.players.get(1)!.pos.set(hw - 35, 0);
      engine.recordTouch(1, true);
      engine.ball.pos.set(hw + engine.ball.radius + 4, 0);
      engine.handleGoalScored('red');

      expect(events.some((e) => e.category === 'shot' && e.points === 20)).toBe(true);
      expect(events.some((e) => e.category === 'goal' && e.points >= 100)).toBe(true);

      // Non-PLAYING phases block points
      for (const blocked of [
        MatchPhase.STOP,
        MatchPhase.KICKOFF,
        MatchPhase.PAUSE,
        MatchPhase.GOAL,
        MatchPhase.CELEBRATION
      ]) {
        engine.fsm.currentState = blocked;
        expect(engine.canAwardMatchPoints()).toBe(false);
      }
    });
  });

  describe('360-Degree Mouse Movement Vector & 12-Byte BinaryProtocol', () => {
    it('encodes keyboard inputs in 9 bytes and mouse-aim inputs in 12 bytes with accurate angle/throttle quantization', () => {
      const kbBuf = BinaryProtocol.encodeInput({
        sequence: 42,
        inputMask: INPUT_FLAG_KICK,
        clientTimestamp: 1234
      });
      expect(kbBuf.byteLength).toBe(BinaryProtocol.INPUT_SIZE);
      expect(kbBuf.byteLength).toBe(9);

      const kbDecoded = BinaryProtocol.decodeInput(kbBuf);
      expect(kbDecoded).not.toBeNull();
      expect(kbDecoded!.sequence).toBe(42);
      expect(kbDecoded!.inputMask).toBe(INPUT_FLAG_KICK);
      expect(kbDecoded!.aimAngle).toBeUndefined();

      const targetAngle = Math.PI / 3; // 60 degrees
      const targetThrottle = 0.65;
      const mouseBuf = BinaryProtocol.encodeInput({
        sequence: 99,
        inputMask: INPUT_FLAG_MOUSE_AIM | INPUT_FLAG_KICK,
        aimAngle: targetAngle,
        aimThrottle: targetThrottle,
        clientTimestamp: 4321
      });
      expect(mouseBuf.byteLength).toBe(BinaryProtocol.MOUSE_INPUT_SIZE);
      expect(mouseBuf.byteLength).toBe(12);

      const mouseDecoded = BinaryProtocol.decodeInput(mouseBuf);
      expect(mouseDecoded).not.toBeNull();
      expect(mouseDecoded!.sequence).toBe(99);
      expect((mouseDecoded!.inputMask! & INPUT_FLAG_MOUSE_AIM) !== 0).toBe(true);
      expect((mouseDecoded!.inputMask! & INPUT_FLAG_KICK) !== 0).toBe(true);
      expect(mouseDecoded!.aimAngle).toBeCloseTo(targetAngle, 3);
      expect(mouseDecoded!.aimThrottle).toBeCloseTo(targetThrottle, 2);
    });

    it('accelerates player along an arbitrary non-cardinal 360° angle in EngineInstance', () => {
      engine.addPlayer(1, 'red');
      engine.startMatch(false);
      engine.fsm.startPlaying();
      engine.ball.pos.set(0, 260);

      const disc = engine.players.get(1)!;
      disc.pos.set(0, 0);
      disc.vel.set(0, 0);

      const angle = Math.PI / 6; // 30 degrees (non-WASD angle!)
      const inputs = new Map([
        [
          1,
          {
            inputMask: INPUT_FLAG_MOUSE_AIM,
            aimAngle: angle,
            aimThrottle: 1.0
          }
        ]
      ]);

      for (let i = 0; i < 15; i++) {
        engine.step(inputs);
      }

      const movedAngle = Math.atan2(disc.pos.y, disc.pos.x);
      expect(Math.hypot(disc.pos.x, disc.pos.y)).toBeGreaterThan(8);
      expect(movedAngle).toBeCloseTo(angle, 2);
    });
  });
});
