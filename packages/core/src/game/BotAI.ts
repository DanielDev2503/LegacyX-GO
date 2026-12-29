import {
  INPUT_KICK,
  INPUT_TURBO,
  INPUT_DASH,
  INPUT_MAGNUS_LEFT,
  INPUT_MAGNUS_RIGHT,
  INPUT_MOUSE_AIM
} from './Player.js';
import type { PlayerPosition } from './GameConfig.js';
import type { PlayerInput } from '../protocol/BinaryProtocol.js';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

export interface BotConfig {
  id: number;
  team: 'red' | 'blue';
  position: PlayerPosition;
  difficulty: BotDifficulty;
}

export interface BotWorldPlayer {
  id: number;
  team: 'red' | 'blue' | 'spec';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  position?: PlayerPosition;
}

export interface BotDecisionContext {
  ballX: number;
  ballY: number;
  ballVx: number;
  ballVy: number;
  ballRadius: number;
  halfWidth: number;
  halfHeight: number;
  goalHalfHeight: number;
  kickMargin: number;
  currentTick: number;
  isKickoff: boolean;
  players: readonly BotWorldPlayer[];
}

function clampVal(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function deterministicJitter(tick: number, botId: number): number {
  const seed = Math.sin(tick * 0.17 + botId * 19.37) * 43758.5453;
  return (seed - Math.floor(seed)) * 2 - 1;
}

const HARD_SHOT_CANDIDATE_FACTORS: readonly number[] = [-0.82, -0.45, 0, 0.45, 0.82];
const MEDIUM_SHOT_CANDIDATE_FACTORS: readonly number[] = [-0.65, -0.25, 0.25, 0.65];

interface SegmentDistResult {
  distSq: number;
  t: number;
}

const scratchSegResult: SegmentDistResult = { distSq: 0, t: 0 };
const scratchTeammates: BotWorldPlayer[] = [];
const scratchOpponents: BotWorldPlayer[] = [];

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  out: SegmentDistResult = scratchSegResult
): SegmentDistResult {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq <= 1e-6) {
    const dx = px - ax;
    const dy = py - ay;
    out.distSq = dx * dx + dy * dy;
    out.t = 0;
    return out;
  }
  const t = clampVal(((px - ax) * abx + (py - ay) * aby) / abLenSq, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  out.distSq = dx * dx + dy * dy;
  out.t = t;
  return out;
}

function isLaneClear(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  opponents: readonly BotWorldPlayer[],
  extraMargin: number
): boolean {
  for (let i = 0; i < opponents.length; i++) {
    const opp = opponents[i]!;
    const seg = pointToSegmentDistSq(opp.x, opp.y, ax, ay, bx, by, scratchSegResult);
    if (seg.t <= 0.03 || seg.t >= 0.98) continue;
    const blockRadius = opp.radius + extraMargin;
    if (seg.distSq < blockRadius * blockRadius) {
      return false;
    }
  }
  return true;
}

function nearestOpponentDistance(
  x: number,
  y: number,
  opponents: readonly BotWorldPlayer[]
): number {
  let best = Infinity;
  for (let i = 0; i < opponents.length; i++) {
    const opp = opponents[i]!;
    const d = Math.hypot(opp.x - x, opp.y - y);
    if (d < best) best = d;
  }
  return best;
}

interface ShotTargetEvaluation {
  targetY: number;
  isClear: boolean;
  score: number;
}

function evaluateGoalShotTarget(
  ballX: number,
  ballY: number,
  oppGoalX: number,
  goalHalfHeight: number,
  ballRadius: number,
  opponents: readonly BotWorldPlayer[],
  oppKeeperY: number,
  difficulty: BotDifficulty,
  currentTick: number,
  jitterId: number
): ShotTargetEvaluation {
  const safeHalf = Math.max(12, goalHalfHeight - ballRadius - 10);

  if (difficulty === 'easy') {
    const noise = deterministicJitter(Math.floor(currentTick / 15), jitterId) * safeHalf * 0.45;
    const targetY = clampVal(noise, -safeHalf, safeHalf);
    const clear = isLaneClear(ballX, ballY, oppGoalX, targetY, opponents, ballRadius + 4);
    return { targetY, isClear: clear, score: clear ? 10 : -10 };
  }

  const candidateFactors =
    difficulty === 'hard' ? HARD_SHOT_CANDIDATE_FACTORS : MEDIUM_SHOT_CANDIDATE_FACTORS;

  let bestTargetY = 0;
  let bestScore = -Infinity;
  let bestClear = false;

  for (let i = 0; i < candidateFactors.length; i++) {
    const cy = candidateFactors[i]! * safeHalf;
    const clear = isLaneClear(
      ballX,
      ballY,
      oppGoalX,
      cy,
      opponents,
      ballRadius + (difficulty === 'hard' ? 10 : 6)
    );

    let minOppRayDist = Infinity;
    for (let j = 0; j < opponents.length; j++) {
      const opp = opponents[j]!;
      const seg = pointToSegmentDistSq(opp.x, opp.y, ballX, ballY, oppGoalX, cy, scratchSegResult);
      if (seg.t > 0.04 && seg.t < 1.0) {
        const d = Math.sqrt(seg.distSq) - opp.radius;
        if (d < minOppRayDist) minOppRayDist = d;
      }
    }

    const keeperSeparation = Math.abs(cy - oppKeeperY);
    const cornerBonus = Math.abs(cy) / safeHalf;
    const score =
      (clear ? 140 : -90) +
      Math.min(120, Math.max(-40, minOppRayDist)) * 1.4 +
      keeperSeparation * 0.85 +
      cornerBonus * (difficulty === 'hard' ? 28 : 12);

    if (score > bestScore) {
      bestScore = score;
      bestTargetY = cy;
      bestClear = clear;
    }
  }

  return { targetY: bestTargetY, isClear: bestClear, score: bestScore };
}

interface PassTargetEvaluation {
  player: BotWorldPlayer;
  aimX: number;
  aimY: number;
  score: number;
}

function evaluateBestPassTarget(
  bot: BotWorldPlayer,
  cfg: BotConfig,
  teammates: readonly BotWorldPlayer[],
  opponents: readonly BotWorldPlayer[],
  ctx: BotDecisionContext,
  attackDir: number,
  oppGoalX: number
): PassTargetEvaluation | null {
  let best: PassTargetEvaluation | null = null;
  const maxPassDist =
    cfg.position === 'GK' ? ctx.halfWidth * 1.35 : ctx.halfWidth * 1.15;

  for (let i = 0; i < teammates.length; i++) {
    const mate = teammates[i]!;
    if (mate.id === bot.id) continue;

    const rawDist = Math.hypot(mate.x - ctx.ballX, mate.y - ctx.ballY);
    if (rawDist < 65 || rawDist > maxPassDist) continue;

    const forwardGain = (mate.x - ctx.ballX) * attackDir;
    const minForward = cfg.position === 'GK' ? 20 : cfg.position === 'ST' ? -45 : 25;
    if (forwardGain < minForward) continue;

    const leadSeconds =
      cfg.difficulty === 'hard'
        ? (mate.position === 'ST' || mate.position === 'MC' ? 0.24 : 0.16)
        : cfg.difficulty === 'medium'
          ? 0.14
          : 0.05;
    const forwardBias =
      cfg.difficulty === 'hard' && (mate.position === 'ST' || mate.position === 'MC')
        ? attackDir * 22
        : 0;

    const aimX = clampVal(
      mate.x + mate.vx * leadSeconds + forwardBias,
      -ctx.halfWidth + 24,
      ctx.halfWidth - 24
    );
    const aimY = clampVal(
      mate.y + mate.vy * leadSeconds,
      -ctx.halfHeight + 24,
      ctx.halfHeight - 24
    );

    if (cfg.difficulty !== 'easy') {
      const margin = ctx.ballRadius + (cfg.difficulty === 'hard' ? 14 : 6);
      if (!isLaneClear(ctx.ballX, ctx.ballY, aimX, aimY, opponents, margin)) {
        continue;
      }
    }

    const oppSpace =
      cfg.difficulty === 'easy' ? 80 : nearestOpponentDistance(aimX, aimY, opponents);
    if (cfg.difficulty === 'hard' && oppSpace < mate.radius + 26) {
      continue;
    }

    const mateDistToOppGoal = Math.hypot(oppGoalX - aimX, -aimY);
    const botDistToOppGoal = Math.hypot(oppGoalX - ctx.ballX, -ctx.ballY);
    const goalAdvantage = botDistToOppGoal - mateDistToOppGoal;
    const roleBonus =
      mate.position === 'ST' ? 65 : mate.position === 'MC' ? 25 : 0;

    const score =
      forwardGain * 0.7 +
      goalAdvantage * 0.55 +
      Math.min(180, oppSpace) * 0.65 -
      rawDist * 0.2 +
      roleBonus;

    if (!best || score > best.score) {
      best = { player: mate, aimX, aimY, score };
    }
  }

  return best;
}

/**
 * Computes deterministic, team-aware tactical input for an AI teammate/opponent.
 * Supports GK, DFC, MC, ST spatial roles and easy/medium/hard difficulty tiers.
 */
export function computeBotInput(
  bot: BotWorldPlayer,
  cfg: BotConfig,
  stamina: number,
  ctx: BotDecisionContext
): PlayerInput {
  const attackDir = cfg.team === 'red' ? 1 : -1; // Red attacks +X, Blue attacks -X
  const ownGoalX = -attackDir * ctx.halfWidth;
  const oppGoalX = attackDir * ctx.halfWidth;

  const predSeconds =
    cfg.difficulty === 'hard' ? 0.26 : cfg.difficulty === 'medium' ? 0.14 : 0.0;
  const predBallX = clampVal(ctx.ballX + ctx.ballVx * predSeconds, -ctx.halfWidth, ctx.halfWidth);
  const predBallY = clampVal(ctx.ballY + ctx.ballVy * predSeconds, -ctx.halfHeight, ctx.halfHeight);

  // Measure team spacing and collect teammates/opponents
  let nearestTeammateId = bot.id;
  let nearestTeammateDist = Math.hypot(predBallX - bot.x, predBallY - bot.y);
  let nearestTeamFieldDist = Infinity;

  const teammates = scratchTeammates;
  const opponents = scratchOpponents;
  teammates.length = 0;
  opponents.length = 0;
  let oppKeeperY = 0;

  for (const p of ctx.players) {
    if (p.team !== 'red' && p.team !== 'blue') continue;
    if (p.team === cfg.team) {
      teammates.push(p);
      const d = Math.hypot(predBallX - p.x, predBallY - p.y);
      if (d < nearestTeammateDist - 6) {
        nearestTeammateDist = d;
        nearestTeammateId = p.id;
      }
      if (p.position !== 'GK' && d < nearestTeamFieldDist) {
        nearestTeamFieldDist = d;
      }
    } else {
      opponents.push(p);
      if (p.position === 'GK') {
        oppKeeperY = p.y;
      }
    }
  }

  let nearestOppDist = Infinity;
  let nearestOppToBot = Infinity;
  for (const opp of opponents) {
    const dBall = Math.hypot(predBallX - opp.x, predBallY - opp.y);
    if (dBall < nearestOppDist) nearestOppDist = dBall;
    const dBot = Math.hypot(bot.x - opp.x, bot.y - opp.y);
    if (dBot < nearestOppToBot) nearestOppToBot = dBot;
  }
  const hasPossession = nearestTeammateDist <= nearestOppDist + 18;

  const myBallDist = Math.hypot(ctx.ballX - bot.x, ctx.ballY - bot.y);
  const myPredDist = Math.hypot(predBallX - bot.x, predBallY - bot.y);
  const isClosestTeammate = nearestTeammateId === bot.id;
  const jitterId = Number.isFinite(cfg.id) ? cfg.id : bot.id;

  // Determine tactical destination based on role + ball state
  let targetX = predBallX;
  let targetY = predBallY;
  let shouldChaseBall = isClosestTeammate;

  const ballInOwnBoxZone = (ctx.ballX - ownGoalX) * attackDir < ctx.halfWidth * 0.42;
  const ballInOwnHalf = ctx.ballX * attackDir <= 25;

  if (cfg.position === 'GK') {
    const gkHomeX = ownGoalX + attackDir * (bot.radius + 16);
    const gkMaxY = Math.max(12, ctx.goalHalfHeight * 0.82);
    const gkHomeY = clampVal(predBallY * 0.74, -gkMaxY, gkMaxY);
    const emergencySweep =
      ballInOwnBoxZone &&
      myPredDist < 200 &&
      (isClosestTeammate || Math.abs(ctx.ballVx) < 40);
    shouldChaseBall = emergencySweep;
    if (!shouldChaseBall) {
      targetX = gkHomeX;
      targetY = gkHomeY;
    }
  } else if (cfg.position === 'DFC') {
    if (isClosestTeammate || (ballInOwnHalf && myPredDist < nearestTeammateDist + 55)) {
      shouldChaseBall = true;
    } else {
      shouldChaseBall = false;
      targetX = clampVal(
        ownGoalX + attackDir * ctx.halfWidth * 0.42 + predBallX * 0.28,
        -ctx.halfWidth * 0.85,
        ctx.halfWidth * 0.85
      );
      targetY = clampVal(
        predBallY * 0.58 - Math.sign(predBallY || 1) * 18,
        -ctx.halfHeight * 0.72,
        ctx.halfHeight * 0.72
      );
    }
  } else if (cfg.position === 'MC') {
    if (isClosestTeammate) {
      shouldChaseBall = true;
    } else {
      shouldChaseBall = false;
      const supportShift = hasPossession ? attackDir * 120 : -attackDir * 70;
      targetX = clampVal(ctx.ballX + supportShift, -ctx.halfWidth * 0.72, ctx.halfWidth * 0.72);
      const oppSideY =
        ctx.ballY > 25 ? -105 : ctx.ballY < -25 ? 105 : 90 * (bot.id % 2 === 0 ? 1 : -1);
      targetY = clampVal(oppSideY, -ctx.halfHeight * 0.76, ctx.halfHeight * 0.76);
    }
  } else {
    // ST (Delantero)
    const ballAhead = (ctx.ballX - ownGoalX) * attackDir > ctx.halfWidth * 0.7;
    if (isClosestTeammate && (ballAhead || !ballInOwnBoxZone)) {
      shouldChaseBall = true;
    } else {
      shouldChaseBall = false;
      targetX = clampVal(
        oppGoalX - attackDir * ctx.halfWidth * 0.28,
        -ctx.halfWidth * 0.5,
        ctx.halfWidth * 0.86
      );
      const laneOffset =
        ctx.ballY > 20 ? -ctx.goalHalfHeight * 0.65 : ctx.goalHalfHeight * 0.65;
      targetY = clampVal(laneOffset, -ctx.halfHeight * 0.76, ctx.halfHeight * 0.76);
    }
  }

  const kickRange = bot.radius + ctx.ballRadius + ctx.kickMargin + 3.5;
  const inKickWindow = myBallDist <= kickRange && !ctx.isKickoff;

  let distToOppGoal = 0;
  let isPassing = false;
  let kickTargetX = oppGoalX;
  let kickTargetY = 0;
  let kickDirX = attackDir;
  let kickDirY = 0;

  if (shouldChaseBall || inKickWindow) {
    distToOppGoal = Math.hypot(oppGoalX - ctx.ballX, -ctx.ballY);

    if (
      cfg.position === 'GK' ||
      (cfg.position === 'DFC' && distToOppGoal > ctx.halfWidth * 0.75) ||
      (cfg.position === 'MC' && distToOppGoal > ctx.halfWidth * 0.78)
    ) {
      const passEval = evaluateBestPassTarget(
        bot,
        cfg,
        teammates,
        opponents,
        ctx,
        attackDir,
        oppGoalX
      );
      if (passEval) {
        isPassing = true;
        kickTargetX = passEval.aimX;
        kickTargetY = passEval.aimY;
      } else {
        const shotEval = evaluateGoalShotTarget(
          ctx.ballX,
          ctx.ballY,
          oppGoalX,
          ctx.goalHalfHeight,
          ctx.ballRadius,
          opponents,
          oppKeeperY,
          cfg.difficulty,
          ctx.currentTick,
          jitterId
        );
        kickTargetY = shotEval.targetY;
      }
    } else if (cfg.position === 'DFC') {
      const shotEval = evaluateGoalShotTarget(
        ctx.ballX,
        ctx.ballY,
        oppGoalX,
        ctx.goalHalfHeight,
        ctx.ballRadius,
        opponents,
        oppKeeperY,
        cfg.difficulty,
        ctx.currentTick,
        jitterId
      );
      kickTargetY = shotEval.targetY;
    } else if (cfg.position === 'MC') {
      const shotEval = evaluateGoalShotTarget(
        ctx.ballX,
        ctx.ballY,
        oppGoalX,
        ctx.goalHalfHeight,
        ctx.ballRadius,
        opponents,
        oppKeeperY,
        cfg.difficulty,
        ctx.currentTick,
        jitterId
      );
      kickTargetY = shotEval.targetY;
      if (cfg.difficulty !== 'easy' && !shotEval.isClear) {
        const passEval = evaluateBestPassTarget(
          bot,
          cfg,
          teammates,
          opponents,
          ctx,
          attackDir,
          oppGoalX
        );
        if (passEval) {
          isPassing = true;
          kickTargetX = passEval.aimX;
          kickTargetY = passEval.aimY;
        }
      }
    } else if (cfg.position === 'ST') {
      if (cfg.difficulty === 'easy') {
        const shotEval = evaluateGoalShotTarget(
          ctx.ballX,
          ctx.ballY,
          oppGoalX,
          ctx.goalHalfHeight,
          ctx.ballRadius,
          opponents,
          oppKeeperY,
          cfg.difficulty,
          ctx.currentTick,
          jitterId
        );
        kickTargetY = shotEval.targetY;
      } else {
        const isAcuteWideAngle =
          distToOppGoal < ctx.halfWidth * 0.72 && Math.abs(ctx.ballY) > ctx.goalHalfHeight * 1.15;
        if (isAcuteWideAngle) {
          const passEval = evaluateBestPassTarget(
            bot,
            cfg,
            teammates,
            opponents,
            ctx,
            attackDir,
            oppGoalX
          );
          if (passEval && passEval.score > 45) {
            isPassing = true;
            kickTargetX = passEval.aimX;
            kickTargetY = passEval.aimY;
          } else {
            const shotEval = evaluateGoalShotTarget(
              ctx.ballX,
              ctx.ballY,
              oppGoalX,
              ctx.goalHalfHeight,
              ctx.ballRadius,
              opponents,
              oppKeeperY,
              cfg.difficulty,
              ctx.currentTick,
              jitterId
            );
            kickTargetY = shotEval.targetY;
          }
        } else {
          const shotEval = evaluateGoalShotTarget(
            ctx.ballX,
            ctx.ballY,
            oppGoalX,
            ctx.goalHalfHeight,
            ctx.ballRadius,
            opponents,
            oppKeeperY,
            cfg.difficulty,
            ctx.currentTick,
            jitterId
          );
          kickTargetY = shotEval.targetY;
          if (!shotEval.isClear) {
            const passEval = evaluateBestPassTarget(
              bot,
              cfg,
              teammates,
              opponents,
              ctx,
              attackDir,
              oppGoalX
            );
            if (passEval && passEval.score > 45) {
              isPassing = true;
              kickTargetX = passEval.aimX;
              kickTargetY = passEval.aimY;
            }
          }
        }
      }
    } else {
      const shotEval = evaluateGoalShotTarget(
        ctx.ballX,
        ctx.ballY,
        oppGoalX,
        ctx.goalHalfHeight,
        ctx.ballRadius,
        opponents,
        oppKeeperY,
        cfg.difficulty,
        ctx.currentTick,
        jitterId
      );
      kickTargetY = shotEval.targetY;
    }

    // Raw kick direction toward target (goal corner or pass target)
    const rawKickX = kickTargetX - ctx.ballX;
    const rawKickY = kickTargetY - ctx.ballY;
    const rawKickLen = Math.hypot(rawKickX, rawKickY) || 1;
    const baseKickDirX = rawKickX / rawKickLen;
    const baseKickDirY = rawKickY / rawKickLen;

    // Compensate perpendicular ball velocity so moving balls still enter the intended corner/target
    const velCompWeight =
      cfg.difficulty === 'hard' ? 0.35 : cfg.difficulty === 'medium' ? 0.18 : 0.0;
    kickDirX = baseKickDirX;
    kickDirY = baseKickDirY;
    if (velCompWeight > 0) {
      const ballAlong = ctx.ballVx * baseKickDirX + ctx.ballVy * baseKickDirY;
      const perpVx = ctx.ballVx - ballAlong * baseKickDirX;
      const perpVy = ctx.ballVy - ballAlong * baseKickDirY;
      const compScale = velCompWeight / 420;
      const candX = baseKickDirX - perpVx * compScale;
      const candY = baseKickDirY - perpVy * compScale;
      const candLen = Math.hypot(candX, candY) || 1;
      const nx = candX / candLen;
      const ny = candY / candLen;
      if (nx * baseKickDirX + ny * baseKickDirY > 0.76) {
        kickDirX = nx;
        kickDirY = ny;
      }
    }
  }

  if (shouldChaseBall) {
    const contactDist = bot.radius + ctx.ballRadius + (cfg.difficulty === 'hard' ? 1 : 2);
    const approachX = predBallX - kickDirX * contactDist;
    const approachY = predBallY - kickDirY * contactDist;

    const toBallX = ctx.ballX - bot.x;
    const toBallY = ctx.ballY - bot.y;
    const distToBallNow = Math.hypot(toBallX, toBallY) || 1;
    const alignDot = (toBallX / distToBallNow) * kickDirX + (toBallY / distToBallNow) * kickDirY;

    const swingTriggerDot =
      cfg.difficulty === 'hard' ? 0.25 : cfg.difficulty === 'medium' ? 0.1 : -0.15;

    // Wrong side or insufficient alignment? Swing around laterally behind the ball cleanly
    if (alignDot < swingTriggerDot && distToBallNow < 120 && cfg.position !== 'GK') {
      let perpSign = bot.y - ctx.ballY >= 0 ? 1 : -1;
      // Avoid trapping self against top/bottom touchlines
      if (ctx.ballY > ctx.halfHeight - 60) perpSign = -1;
      else if (ctx.ballY < -ctx.halfHeight + 60) perpSign = 1;

      const perpX = -kickDirY * perpSign;
      const perpY = kickDirX * perpSign;
      targetX = ctx.ballX - kickDirX * (contactDist + 26) + perpX * (contactDist + 24);
      targetY = ctx.ballY - kickDirY * (contactDist + 26) + perpY * (contactDist + 24);
    } else {
      targetX = approachX;
      targetY = approachY;
    }
  }

  targetX = clampVal(targetX, -ctx.halfWidth + bot.radius, ctx.halfWidth - bot.radius);
  targetY = clampVal(targetY, -ctx.halfHeight + bot.radius, ctx.halfHeight - bot.radius);

  // Move vector
  const moveDx = targetX - bot.x;
  const moveDy = targetY - bot.y;
  const moveDist = Math.hypot(moveDx, moveDy);

  let aimAngle = Math.atan2(moveDy, moveDx);
  if (cfg.difficulty === 'easy') {
    aimAngle += deterministicJitter(Math.floor(ctx.currentTick / 10), jitterId) * 0.24;
  } else if (cfg.difficulty === 'medium') {
    aimAngle += deterministicJitter(Math.floor(ctx.currentTick / 6), jitterId) * 0.06;
  }

  let aimThrottle = 0;
  if (moveDist > 4) {
    const baseMaxThrottle =
      cfg.difficulty === 'easy' ? 0.68 : cfg.difficulty === 'medium' ? 0.92 : 1.0;
    aimThrottle = moveDist < 20 ? Math.max(0.28, (moveDist / 20) * baseMaxThrottle) : baseMaxThrottle;
  }

  let inputMask = aimThrottle > 0 ? INPUT_MOUSE_AIM : 0;

  // Kick logic: strict alignment cone so ST doesn't shank shots wide
  if (inKickWindow) {
    const bdx = (ctx.ballX - bot.x) / (myBallDist || 1);
    const bdy = (ctx.ballY - bot.y) / (myBallDist || 1);
    const facingForward = bdx * attackDir > -0.1 || cfg.position === 'GK';
    const alignToTarget = bdx * kickDirX + bdy * kickDirY;

    const isFinishingZone = distToOppGoal < ctx.halfWidth * 0.88 && !isPassing;
    const isPressured = nearestOppToBot < bot.radius + ctx.ballRadius + 20;

    let requiredDot = 0.52;
    if (cfg.difficulty === 'hard') {
      requiredDot = cfg.position === 'ST' && isFinishingZone ? 0.94 : 0.9;
      if (isPressured && bdx * attackDir > 0.25) {
        requiredDot = Math.min(requiredDot, 0.78);
      }
    } else if (cfg.difficulty === 'medium') {
      requiredDot = cfg.position === 'ST' && isFinishingZone ? 0.86 : 0.8;
    }

    const hitChanceGate = cfg.difficulty === 'easy' ? ctx.currentTick % 4 !== 0 : true;
    if (facingForward && (alignToTarget >= requiredDot || cfg.position === 'GK') && hitChanceGate) {
      inputMask |= INPUT_KICK;

      // Hard difficulty Magnus curl on angled shots toward open corner away from GK
      if (
        cfg.difficulty === 'hard' &&
        !isPassing &&
        Math.abs(ctx.ballY) > 32 &&
        distToOppGoal < ctx.halfWidth * 0.92
      ) {
        const bendTargetY = kickTargetY - ctx.ballY;
        const bendTargetX = oppGoalX - ctx.ballX;
        const crossRight = -bdx * bendTargetY + bdy * bendTargetX;
        if (crossRight > 0) {
          inputMask |= INPUT_MAGNUS_RIGHT;
        } else {
          inputMask |= INPUT_MAGNUS_LEFT;
        }
      }
    }
  }

  // Turbo & Dash usage by difficulty
  if (aimThrottle > 0.5 && cfg.difficulty !== 'easy') {
    const wantsSprint = shouldChaseBall && myPredDist > 85;
    const needsRecovery = !hasPossession && (ctx.ballX - bot.x) * attackDir < -70;
    if ((wantsSprint || needsRecovery) && stamina > (cfg.difficulty === 'hard' ? 20 : 35)) {
      inputMask |= INPUT_TURBO;
    }

    if (
      shouldChaseBall &&
      !ctx.isKickoff &&
      stamina > (cfg.difficulty === 'hard' ? 40 : 60) &&
      myPredDist > 80 &&
      myPredDist < 175
    ) {
      const dashInterval = cfg.difficulty === 'hard' ? 65 : 150;
      if (ctx.currentTick % dashInterval === (jitterId * 13) % dashInterval) {
        inputMask |= INPUT_DASH;
      }
    }
  }

  teammates.length = 0;
  opponents.length = 0;

  return {
    inputMask,
    aimAngle: aimThrottle > 0 ? aimAngle : null,
    aimThrottle
  };
}
