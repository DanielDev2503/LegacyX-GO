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

export const CASUAL_DAILY_CAPS = {
  maxXp: 600,
  maxCoins: 250,
  maxMatches: 12
} as const;

export const AVATAR_UPLOAD_MIN_LEVEL = 3;
export const AVATAR_UPLOAD_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const AVATAR_MAX_BYTES = 153_600; // 150 KB

export function xpRequiredForLevel(level: number): number {
  const safeLv = Math.max(1, Math.min(100, Math.floor(level || 1)));
  if (safeLv <= 10) {
    return 100 + (safeLv - 1) * 60;
  }
  return 640 + (safeLv - 10) * 95;
}

export function computeLevelProgress(rawTotalXp: number): LevelProgressInfo {
  const totalXp = Math.max(0, Math.floor(Number.isFinite(rawTotalXp) ? rawTotalXp : 0));
  let remaining = totalXp;
  let level = 1;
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
    if (level > 100) {
      prestige += 1;
      level = 1;
    }
  }
}

export function computeMatchRewards(input: MatchRewardInput): { xp: number; coins: number } {
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < 60) {
    return { xp: 0, coins: 0 };
  }
  const goals = Math.max(0, Math.min(25, Math.floor(input.goals || 0)));
  const assists = Math.max(0, Math.min(25, Math.floor(input.assists || 0)));
  const saves = Math.max(0, Math.min(50, Math.floor(input.saves || 0)));

  if (input.mode === 'ranked') {
    const xp =
      90 +
      (input.won ? 70 : input.draw ? 30 : 15) +
      goals * 20 +
      assists * 12 +
      saves * 8 +
      (input.isMvp ? 45 : 0);
    const coins =
      40 +
      (input.won ? 35 : input.draw ? 15 : 5) +
      goals * 8 +
      assists * 5 +
      saves * 3 +
      (input.isMvp ? 25 : 0);
    return { xp, coins };
  }

  const xp =
    45 +
    (input.won ? 35 : input.draw ? 15 : 5) +
    goals * 10 +
    assists * 6 +
    saves * 4 +
    (input.isMvp ? 20 : 0);
  const coins =
    20 +
    (input.won ? 15 : input.draw ? 6 : 2) +
    goals * 4 +
    assists * 2 +
    saves * 2 +
    (input.isMvp ? 10 : 0);
  return { xp, coins };
}

export function applyCasualDailyCap(
  reward: { xp: number; coins: number },
  usedToday: CasualDailyCapState
): { xp: number; coins: number; capped: boolean } {
  if (usedToday.matchesRewarded >= CASUAL_DAILY_CAPS.maxMatches) {
    return { xp: 0, coins: 0, capped: true };
  }
  const xp = Math.min(reward.xp, Math.max(0, CASUAL_DAILY_CAPS.maxXp - usedToday.xpEarned));
  const coins = Math.min(reward.coins, Math.max(0, CASUAL_DAILY_CAPS.maxCoins - usedToday.coinsEarned));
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
  const check = (id: string, condition: boolean) => {
    if (condition && !alreadyUnlocked.has(id)) {
      newlyUnlocked.push(id);
    }
  };

  check('frame_cyan_grid', prestige > 0 || level >= 5);
  check('frame_neon_pulse', prestige > 0 || level >= 15);
  check('tag_veterano', prestige > 0 || level >= 20);
  check('frame_solar_flare', prestige > 0 || level >= 30);
  check('frame_gold_crest', prestige > 0 || level >= 50);
  check('tag_elite', prestige > 0 || level >= 50);
  check('frame_prestige_prism', prestige >= 1);
  check('tag_leyenda', prestige >= 1);

  check('frame_power_striker', stats.goals >= 25);
  check('tag_francotirador', stats.goals >= 25);
  check('frame_curve_master', stats.assists >= 15);
  check('tag_mago_curva', stats.assists >= 15);
  check('frame_iron_wall', stats.saves >= 50);
  check('tag_guante_oro', stats.saves >= 50);
  check('tag_imparable', stats.wins >= 20);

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
      const hoursLeft = Math.max(1, Math.ceil((nextAllowedAtMs - now) / (60 * 60 * 1000)));
      return {
        allowed: false,
        reason: `Podrás cambiar tu foto personalizada nuevamente en ~${hoursLeft} h (cooldown de 24h).`,
        nextAllowedAtMs
      };
    }
  }
  return { allowed: true };
}
