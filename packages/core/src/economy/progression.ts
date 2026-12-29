export interface LevelProgressInfo {
  totalXp: number;
  level: number;
  prestige: number;
  xpInLevel: number;
  xpForNextLevel: number;
  progressPct: number;
}

export interface MatchRewardInput {
  mode: 'casual' | 'ranked';
  durationSeconds: number;
  won: boolean;
  draw: boolean;
  goals: number;
  assists: number;
  saves: number;
  isMvp: boolean;
}

export interface CasualDailyCapState {
  xpEarned: number;
  coinsEarned: number;
  matchesRewarded: number;
}

export interface MatchRewardWeights {
  readonly base: number;
  readonly win: number;
  readonly draw: number;
  readonly loss: number;
  readonly perGoal: number;
  readonly perAssist: number;
  readonly perSave: number;
  readonly mvp: number;
}

export const XP_CURVE_RULES = {
  minLevel: 1,
  maxLevel: 100,
  fastTrackMaxLevel: 10,
  fastTrackBaseXp: 100,
  fastTrackStepXp: 60,
  standardBaseXp: 640,
  standardStepXp: 95
} as const;

export const MATCH_REWARD_RULES = {
  minDurationSeconds: 60,
  statCaps: {
    goals: 25,
    assists: 25,
    saves: 50
  },
  ranked: {
    xp: {
      base: 90,
      win: 70,
      draw: 30,
      loss: 15,
      perGoal: 20,
      perAssist: 12,
      perSave: 8,
      mvp: 45
    } as MatchRewardWeights,
    coins: {
      base: 40,
      win: 35,
      draw: 15,
      loss: 5,
      perGoal: 8,
      perAssist: 5,
      perSave: 3,
      mvp: 25
    } as MatchRewardWeights
  },
  casual: {
    xp: {
      base: 45,
      win: 35,
      draw: 15,
      loss: 5,
      perGoal: 10,
      perAssist: 6,
      perSave: 4,
      mvp: 20
    } as MatchRewardWeights,
    coins: {
      base: 20,
      win: 15,
      draw: 6,
      loss: 2,
      perGoal: 4,
      perAssist: 2,
      perSave: 2,
      mvp: 10
    } as MatchRewardWeights
  }
} as const;

export const CASUAL_DAILY_CAPS = {
  maxXp: 600,
  maxCoins: 250,
  maxMatches: 12
} as const;

export type AchievementId = 'ach_goals_25' | 'ach_assists_15' | 'ach_saves_50' | 'ach_wins_20';
export type AchievementStatKey = 'goals' | 'assists' | 'saves' | 'wins';

export interface AchievementThresholdRule {
  readonly id: AchievementId;
  readonly stat: AchievementStatKey;
  readonly threshold: number;
}

export const ACHIEVEMENT_THRESHOLDS: readonly AchievementThresholdRule[] = [
  { id: 'ach_goals_25', stat: 'goals', threshold: 25 },
  { id: 'ach_assists_15', stat: 'assists', threshold: 15 },
  { id: 'ach_saves_50', stat: 'saves', threshold: 50 },
  { id: 'ach_wins_20', stat: 'wins', threshold: 20 }
] as const;

export type ProgressionUnlockRule =
  | { readonly cosmeticId: string; readonly kind: 'level'; readonly level: number }
  | { readonly cosmeticId: string; readonly kind: 'prestige'; readonly prestige: number }
  | {
      readonly cosmeticId: string;
      readonly kind: 'achievement';
      readonly achievementId: AchievementId;
      readonly stat: AchievementStatKey;
      readonly threshold: number;
    };

export const PROGRESSION_UNLOCK_RULES: readonly ProgressionUnlockRule[] = [
  { cosmeticId: 'frame_cyan_grid', kind: 'level', level: 5 },
  { cosmeticId: 'frame_neon_pulse', kind: 'level', level: 15 },
  { cosmeticId: 'tag_veterano', kind: 'level', level: 20 },
  { cosmeticId: 'frame_solar_flare', kind: 'level', level: 30 },
  { cosmeticId: 'frame_gold_crest', kind: 'level', level: 50 },
  { cosmeticId: 'tag_elite', kind: 'level', level: 50 },
  { cosmeticId: 'frame_prestige_prism', kind: 'prestige', prestige: 1 },
  { cosmeticId: 'tag_leyenda', kind: 'prestige', prestige: 1 },
  {
    cosmeticId: 'frame_power_striker',
    kind: 'achievement',
    achievementId: 'ach_goals_25',
    stat: 'goals',
    threshold: 25
  },
  {
    cosmeticId: 'tag_francotirador',
    kind: 'achievement',
    achievementId: 'ach_goals_25',
    stat: 'goals',
    threshold: 25
  },
  {
    cosmeticId: 'frame_curve_master',
    kind: 'achievement',
    achievementId: 'ach_assists_15',
    stat: 'assists',
    threshold: 15
  },
  {
    cosmeticId: 'tag_mago_curva',
    kind: 'achievement',
    achievementId: 'ach_assists_15',
    stat: 'assists',
    threshold: 15
  },
  {
    cosmeticId: 'frame_iron_wall',
    kind: 'achievement',
    achievementId: 'ach_saves_50',
    stat: 'saves',
    threshold: 50
  },
  {
    cosmeticId: 'tag_guante_oro',
    kind: 'achievement',
    achievementId: 'ach_saves_50',
    stat: 'saves',
    threshold: 50
  },
  {
    cosmeticId: 'tag_imparable',
    kind: 'achievement',
    achievementId: 'ach_wins_20',
    stat: 'wins',
    threshold: 20
  }
] as const;

export const AVATAR_UPLOAD_MIN_LEVEL = 3;
export const AVATAR_UPLOAD_COOLDOWN_SECONDS = 15;
export const AVATAR_UPLOAD_COOLDOWN_MS = AVATAR_UPLOAD_COOLDOWN_SECONDS * 1000;
export const AVATAR_MAX_BYTES = 153_600; // 150 KB

export const AVATAR_UPLOAD_RULES = {
  minLevel: AVATAR_UPLOAD_MIN_LEVEL,
  cooldownSeconds: AVATAR_UPLOAD_COOLDOWN_SECONDS,
  cooldownMs: AVATAR_UPLOAD_COOLDOWN_MS,
  maxBytes: AVATAR_MAX_BYTES
} as const;

export const CLUB_CREATION_COST_COINS = 500;
export const CLUB_CREATION_MIN_LEVEL = 5;

export const CLUB_CREATION_RULES = {
  costCoins: CLUB_CREATION_COST_COINS,
  minLevel: CLUB_CREATION_MIN_LEVEL
} as const;

export function xpRequiredForLevel(level: number): number {
  const safeLv = Math.max(
    XP_CURVE_RULES.minLevel,
    Math.min(XP_CURVE_RULES.maxLevel, Math.floor(level || XP_CURVE_RULES.minLevel))
  );
  if (safeLv <= XP_CURVE_RULES.fastTrackMaxLevel) {
    return XP_CURVE_RULES.fastTrackBaseXp + (safeLv - 1) * XP_CURVE_RULES.fastTrackStepXp;
  }
  return (
    XP_CURVE_RULES.standardBaseXp +
    (safeLv - XP_CURVE_RULES.fastTrackMaxLevel) * XP_CURVE_RULES.standardStepXp
  );
}

export function computeLevelProgress(rawTotalXp: number): LevelProgressInfo {
  const totalXp = Math.max(0, Math.floor(Number.isFinite(rawTotalXp) ? rawTotalXp : 0));
  let remaining = totalXp;
  let level: number = XP_CURVE_RULES.minLevel;
  let prestige = 0;

  while (true) {
    const need = xpRequiredForLevel(level);
    if (remaining < need) {
      return {
        totalXp,
        level,
        prestige,
        xpInLevel: remaining,
        xpForNextLevel: need,
        progressPct: Math.min(100, Math.max(0, Math.round((remaining / need) * 100)))
      };
    }
    remaining -= need;
    level += 1;
    if (level > XP_CURVE_RULES.maxLevel) {
      prestige += 1;
      level = XP_CURVE_RULES.minLevel;
    }
  }
}

function evaluateRewardFormula(
  weights: MatchRewardWeights,
  won: boolean,
  draw: boolean,
  goals: number,
  assists: number,
  saves: number,
  isMvp: boolean
): number {
  return (
    weights.base +
    (won ? weights.win : draw ? weights.draw : weights.loss) +
    goals * weights.perGoal +
    assists * weights.perAssist +
    saves * weights.perSave +
    (isMvp ? weights.mvp : 0)
  );
}

export function computeMatchRewards(input: MatchRewardInput): { xp: number; coins: number } {
  if (
    !Number.isFinite(input.durationSeconds) ||
    input.durationSeconds < MATCH_REWARD_RULES.minDurationSeconds
  ) {
    return { xp: 0, coins: 0 };
  }
  const goals = Math.max(
    0,
    Math.min(MATCH_REWARD_RULES.statCaps.goals, Math.floor(input.goals || 0))
  );
  const assists = Math.max(
    0,
    Math.min(MATCH_REWARD_RULES.statCaps.assists, Math.floor(input.assists || 0))
  );
  const saves = Math.max(
    0,
    Math.min(MATCH_REWARD_RULES.statCaps.saves, Math.floor(input.saves || 0))
  );

  const bucket = input.mode === 'ranked' ? MATCH_REWARD_RULES.ranked : MATCH_REWARD_RULES.casual;
  return {
    xp: evaluateRewardFormula(bucket.xp, input.won, input.draw, goals, assists, saves, input.isMvp),
    coins: evaluateRewardFormula(
      bucket.coins,
      input.won,
      input.draw,
      goals,
      assists,
      saves,
      input.isMvp
    )
  };
}

export function applyCasualDailyCap(
  reward: { xp: number; coins: number },
  usedToday: CasualDailyCapState
): { xp: number; coins: number; capped: boolean } {
  if (usedToday.matchesRewarded >= CASUAL_DAILY_CAPS.maxMatches) {
    return { xp: 0, coins: 0, capped: true };
  }
  const xp = Math.min(reward.xp, Math.max(0, CASUAL_DAILY_CAPS.maxXp - usedToday.xpEarned));
  const coins = Math.min(
    reward.coins,
    Math.max(0, CASUAL_DAILY_CAPS.maxCoins - usedToday.coinsEarned)
  );
  return {
    xp,
    coins,
    capped: xp < reward.xp || coins < reward.coins
  };
}

export function evaluateNewUnlocks(
  stats: { goals: number; assists: number; saves: number; wins: number },
  level: number,
  prestige: number,
  alreadyUnlocked: ReadonlySet<string>
): string[] {
  const newlyUnlocked: string[] = [];

  for (const rule of PROGRESSION_UNLOCK_RULES) {
    if (alreadyUnlocked.has(rule.cosmeticId)) continue;
    let unlocked = false;
    if (rule.kind === 'level') {
      unlocked = prestige > 0 || level >= rule.level;
    } else if (rule.kind === 'prestige') {
      unlocked = prestige >= rule.prestige;
    } else {
      unlocked = stats[rule.stat] >= rule.threshold;
    }
    if (unlocked) {
      newlyUnlocked.push(rule.cosmeticId);
    }
  }

  return newlyUnlocked;
}

export function canUploadCustomAvatar(opts: {
  isGuest: boolean;
  isVerified: boolean;
  level: number;
  prestige?: number;
  avatarUpdatedAt?: string | null;
  nowMs?: number;
}): { allowed: boolean; reason?: string; nextAllowedAtMs?: number } {
  if (opts.isGuest || !opts.isVerified) {
    return {
      allowed: false,
      reason: 'Inicia sesión con una cuenta verificada para subir una foto de perfil.'
    };
  }
  const prestige = opts.prestige ?? 0;
  if (prestige === 0 && opts.level < AVATAR_UPLOAD_MIN_LEVEL) {
    return {
      allowed: false,
      reason: `Requiere Nivel ${AVATAR_UPLOAD_MIN_LEVEL} para subir foto personalizada (actual: Nv ${opts.level}).`
    };
  }
  if (opts.avatarUpdatedAt) {
    const updatedMs = Date.parse(opts.avatarUpdatedAt);
    const now = opts.nowMs ?? Date.now();
    if (Number.isFinite(updatedMs) && updatedMs + AVATAR_UPLOAD_COOLDOWN_MS > now) {
      const nextAllowedAtMs = updatedMs + AVATAR_UPLOAD_COOLDOWN_MS;
      const secsLeft = Math.max(1, Math.ceil((nextAllowedAtMs - now) / 1000));
      return {
        allowed: false,
        reason: `Espera ${secsLeft} s antes de cambiar tu foto de nuevo.`,
        nextAllowedAtMs
      };
    }
  }
  return { allowed: true };
}
