-- ============================================================================
-- Composite b-tree indexes and index-friendly top-N / rank-summary RPCs
-- Eliminates full-table O(U log U) dynamic CASE + cross-table sorts on
-- public.player_season_rankings and public.player_rankings while preserving
-- SECURITY DEFINER, search_path, return signatures, and inv\_% filtering.
-- ============================================================================

-- 1. Composite indexes on public.player_season_rankings
CREATE INDEX IF NOT EXISTS idx_season_rankings_elo_pid
  ON public.player_season_rankings (season_id, elo DESC, player_id ASC);
CREATE INDEX IF NOT EXISTS idx_season_rankings_goals_elo_pid
  ON public.player_season_rankings (season_id, goals DESC, elo DESC, player_id ASC);
CREATE INDEX IF NOT EXISTS idx_season_rankings_assists_elo_pid
  ON public.player_season_rankings (season_id, assists DESC, elo DESC, player_id ASC);
CREATE INDEX IF NOT EXISTS idx_season_rankings_saves_elo_pid
  ON public.player_season_rankings (season_id, saves DESC, elo DESC, player_id ASC);

DROP INDEX IF EXISTS public.idx_season_rankings_elo;
DROP INDEX IF EXISTS public.idx_season_rankings_goals;
DROP INDEX IF EXISTS public.idx_season_rankings_assists;
DROP INDEX IF EXISTS public.idx_season_rankings_saves;

-- 2. Composite indexes on public.player_rankings
CREATE INDEX IF NOT EXISTS idx_rankings_elo_pid
  ON public.player_rankings (elo DESC, player_id ASC);
CREATE INDEX IF NOT EXISTS idx_rankings_goals_elo_pid
  ON public.player_rankings (goals DESC, elo DESC, player_id ASC);
CREATE INDEX IF NOT EXISTS idx_rankings_assists_elo_pid
  ON public.player_rankings (assists DESC, elo DESC, player_id ASC);
CREATE INDEX IF NOT EXISTS idx_rankings_saves_elo_pid
  ON public.player_rankings (saves DESC, elo DESC, player_id ASC);

DROP INDEX IF EXISTS public.idx_rankings_elo;
DROP INDEX IF EXISTS public.idx_rankings_goals;
DROP INDEX IF EXISTS public.idx_rankings_assists;
DROP INDEX IF EXISTS public.idx_rankings_saves;

-- 3. Rewrite public.get_leaderboard_v3 with category-branched index-order top-N queries
CREATE OR REPLACE FUNCTION public.get_leaderboard_v3(
  p_category TEXT DEFAULT 'elo',
  p_scope TEXT DEFAULT 'season',
  p_season_id TEXT DEFAULT NULL,
  p_limit INT DEFAULT 50
)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER,
  avatar_url TEXT,
  avatar_preset_id TEXT,
  equipped_frame_id TEXT,
  equipped_tag_id TEXT,
  level INTEGER,
  prestige INTEGER,
  season_id TEXT,
  season_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_category TEXT := LOWER(TRIM(COALESCE(p_category, 'elo')));
  v_scope TEXT := LOWER(TRIM(COALESCE(p_scope, 'season')));
  v_season_id TEXT := NULLIF(TRIM(COALESCE(p_season_id, '')), '');
  v_season_name TEXT := 'ALL-TIME';
  v_limit INT := GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));
BEGIN
  IF v_scope <> 'all_time' THEN
    IF v_season_id IS NULL THEN
      SELECT s.id, s.name INTO v_season_id, v_season_name
      FROM public.seasons s
      WHERE s.is_active = TRUE
      ORDER BY s.started_at DESC
      LIMIT 1;
    ELSE
      SELECT s.id, s.name INTO v_season_id, v_season_name
      FROM public.seasons s
      WHERE s.id = v_season_id OR s.code = v_season_id
      LIMIT 1;
    END IF;

    IF v_season_id IS NULL THEN
      v_season_id := 'preseason';
      v_season_name := 'PRE-TEMPORADA';
    END IF;

    IF v_category = 'goals' THEN
      RETURN QUERY
      SELECT
        ROW_NUMBER() OVER (ORDER BY psr.goals DESC, psr.elo DESC, psr.player_id ASC) AS "position",
        p.id AS player_id,
        p.username,
        psr.goals AS metric_value,
        psr.elo,
        p.avatar_url,
        p.avatar_preset_id,
        p.equipped_frame_id,
        p.equipped_tag_id,
        p.level,
        p.prestige,
        v_season_id AS season_id,
        v_season_name AS season_name
      FROM public.player_season_rankings psr
      JOIN public.profiles p ON p.id = psr.player_id
      WHERE psr.season_id = v_season_id
        AND p.is_verified = TRUE
        AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
      ORDER BY psr.goals DESC, psr.elo DESC, psr.player_id ASC
      LIMIT v_limit;
    ELSIF v_category = 'assists' THEN
      RETURN QUERY
      SELECT
        ROW_NUMBER() OVER (ORDER BY psr.assists DESC, psr.elo DESC, psr.player_id ASC) AS "position",
        p.id AS player_id,
        p.username,
        psr.assists AS metric_value,
        psr.elo,
        p.avatar_url,
        p.avatar_preset_id,
        p.equipped_frame_id,
        p.equipped_tag_id,
        p.level,
        p.prestige,
        v_season_id AS season_id,
        v_season_name AS season_name
      FROM public.player_season_rankings psr
      JOIN public.profiles p ON p.id = psr.player_id
      WHERE psr.season_id = v_season_id
        AND p.is_verified = TRUE
        AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
      ORDER BY psr.assists DESC, psr.elo DESC, psr.player_id ASC
      LIMIT v_limit;
    ELSIF v_category = 'saves' THEN
      RETURN QUERY
      SELECT
        ROW_NUMBER() OVER (ORDER BY psr.saves DESC, psr.elo DESC, psr.player_id ASC) AS "position",
        p.id AS player_id,
        p.username,
        psr.saves AS metric_value,
        psr.elo,
        p.avatar_url,
        p.avatar_preset_id,
        p.equipped_frame_id,
        p.equipped_tag_id,
        p.level,
        p.prestige,
        v_season_id AS season_id,
        v_season_name AS season_name
      FROM public.player_season_rankings psr
      JOIN public.profiles p ON p.id = psr.player_id
      WHERE psr.season_id = v_season_id
        AND p.is_verified = TRUE
        AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
      ORDER BY psr.saves DESC, psr.elo DESC, psr.player_id ASC
      LIMIT v_limit;
    ELSE
      RETURN QUERY
      SELECT
        ROW_NUMBER() OVER (ORDER BY psr.elo DESC, psr.player_id ASC) AS "position",
        p.id AS player_id,
        p.username,
        psr.elo AS metric_value,
        psr.elo,
        p.avatar_url,
        p.avatar_preset_id,
        p.equipped_frame_id,
        p.equipped_tag_id,
        p.level,
        p.prestige,
        v_season_id AS season_id,
        v_season_name AS season_name
      FROM public.player_season_rankings psr
      JOIN public.profiles p ON p.id = psr.player_id
      WHERE psr.season_id = v_season_id
        AND p.is_verified = TRUE
        AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
      ORDER BY psr.elo DESC, psr.player_id ASC
      LIMIT v_limit;
    END IF;
    RETURN;
  END IF;

  IF v_category = 'goals' THEN
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.goals DESC, pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.goals AS metric_value,
      pr.elo,
      p.avatar_url,
      p.avatar_preset_id,
      p.equipped_frame_id,
      p.equipped_tag_id,
      p.level,
      p.prestige,
      'all_time'::TEXT AS season_id,
      'ALL-TIME'::TEXT AS season_name
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.goals DESC, pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  ELSIF v_category = 'assists' THEN
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.assists DESC, pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.assists AS metric_value,
      pr.elo,
      p.avatar_url,
      p.avatar_preset_id,
      p.equipped_frame_id,
      p.equipped_tag_id,
      p.level,
      p.prestige,
      'all_time'::TEXT AS season_id,
      'ALL-TIME'::TEXT AS season_name
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.assists DESC, pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  ELSIF v_category = 'saves' THEN
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.saves DESC, pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.saves AS metric_value,
      pr.elo,
      p.avatar_url,
      p.avatar_preset_id,
      p.equipped_frame_id,
      p.equipped_tag_id,
      p.level,
      p.prestige,
      'all_time'::TEXT AS season_id,
      'ALL-TIME'::TEXT AS season_name
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.saves DESC, pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  ELSE
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.elo AS metric_value,
      pr.elo,
      p.avatar_url,
      p.avatar_preset_id,
      p.equipped_frame_id,
      p.equipped_tag_id,
      p.level,
      p.prestige,
      'all_time'::TEXT AS season_id,
      'ALL-TIME'::TEXT AS season_name
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  END IF;
END;
$function$;

-- 4. Rewrite public.get_player_rank_summary (PK lookup + index-assisted count)
CREATE OR REPLACE FUNCTION public.get_player_rank_summary(
  target_player_id UUID,
  category TEXT DEFAULT 'elo'
)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER,
  matches_played INTEGER,
  wins INTEGER,
  losses INTEGER,
  draws INTEGER,
  goals INTEGER,
  assists INTEGER,
  saves INTEGER,
  mvp_count INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_category TEXT := LOWER(TRIM(COALESCE(category, 'elo')));
  v_target RECORD;
  v_higher_count BIGINT := 0;
  v_metric_value INTEGER;
BEGIN
  SELECT
    p.id AS player_id,
    p.username,
    pr.elo,
    pr.matches_played,
    pr.wins,
    pr.losses,
    pr.draws,
    pr.goals,
    pr.assists,
    pr.saves,
    pr.mvp_count
  INTO v_target
  FROM public.player_rankings pr
  JOIN public.profiles p ON p.id = pr.player_id
  WHERE pr.player_id = target_player_id
    AND p.is_verified = TRUE
    AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_category = 'goals' THEN
    v_metric_value := v_target.goals;
    SELECT COUNT(*) INTO v_higher_count
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE pr.goals >= v_target.goals
      AND (
        pr.goals > v_target.goals
        OR (pr.goals = v_target.goals AND pr.elo > v_target.elo)
        OR (pr.goals = v_target.goals AND pr.elo = v_target.elo AND pr.player_id < v_target.player_id)
      )
      AND p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';
  ELSIF v_category = 'assists' THEN
    v_metric_value := v_target.assists;
    SELECT COUNT(*) INTO v_higher_count
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE pr.assists >= v_target.assists
      AND (
        pr.assists > v_target.assists
        OR (pr.assists = v_target.assists AND pr.elo > v_target.elo)
        OR (pr.assists = v_target.assists AND pr.elo = v_target.elo AND pr.player_id < v_target.player_id)
      )
      AND p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';
  ELSIF v_category = 'saves' THEN
    v_metric_value := v_target.saves;
    SELECT COUNT(*) INTO v_higher_count
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE pr.saves >= v_target.saves
      AND (
        pr.saves > v_target.saves
        OR (pr.saves = v_target.saves AND pr.elo > v_target.elo)
        OR (pr.saves = v_target.saves AND pr.elo = v_target.elo AND pr.player_id < v_target.player_id)
      )
      AND p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';
  ELSE
    v_metric_value := v_target.elo;
    SELECT COUNT(*) INTO v_higher_count
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE pr.elo >= v_target.elo
      AND (
        pr.elo > v_target.elo
        OR (pr.elo = v_target.elo AND pr.player_id < v_target.player_id)
      )
      AND p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';
  END IF;

  RETURN QUERY
  SELECT
    v_higher_count + 1,
    v_target.player_id,
    v_target.username,
    v_metric_value,
    v_target.elo,
    v_target.matches_played,
    v_target.wins,
    v_target.losses,
    v_target.draws,
    v_target.goals,
    v_target.assists,
    v_target.saves,
    v_target.mvp_count;
END;
$function$;

-- 5. Rewrite public.get_player_rank_summary_v3 (PK lookup + index-assisted count)
CREATE OR REPLACE FUNCTION public.get_player_rank_summary_v3(
  p_target_player_id UUID,
  p_category TEXT DEFAULT 'elo',
  p_scope TEXT DEFAULT 'season',
  p_season_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER,
  matches_played INTEGER,
  wins INTEGER,
  losses INTEGER,
  draws INTEGER,
  goals INTEGER,
  assists INTEGER,
  saves INTEGER,
  mvp_count INTEGER,
  season_id TEXT,
  season_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_category TEXT := LOWER(TRIM(COALESCE(p_category, 'elo')));
  v_scope TEXT := LOWER(TRIM(COALESCE(p_scope, 'season')));
  v_season_id TEXT := NULLIF(TRIM(COALESCE(p_season_id, '')), '');
  v_season_name TEXT := 'ALL-TIME';
  v_target RECORD;
  v_higher_count BIGINT := 0;
  v_metric_value INTEGER;
BEGIN
  IF v_scope <> 'all_time' THEN
    IF v_season_id IS NULL THEN
      SELECT s.id, s.name INTO v_season_id, v_season_name
      FROM public.seasons s
      WHERE s.is_active = TRUE
      ORDER BY s.started_at DESC
      LIMIT 1;
    ELSE
      SELECT s.id, s.name INTO v_season_id, v_season_name
      FROM public.seasons s
      WHERE s.id = v_season_id OR s.code = v_season_id
      LIMIT 1;
    END IF;

    IF v_season_id IS NULL THEN
      v_season_id := 'preseason';
      v_season_name := 'PRE-TEMPORADA';
    END IF;

    SELECT
      p.id AS player_id,
      p.username,
      psr.elo,
      psr.matches_played,
      psr.wins,
      psr.losses,
      psr.draws,
      psr.goals,
      psr.assists,
      psr.saves,
      psr.mvp_count
    INTO v_target
    FROM public.player_season_rankings psr
    JOIN public.profiles p ON p.id = psr.player_id
    WHERE psr.season_id = v_season_id
      AND psr.player_id = p_target_player_id
      AND p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';

    IF NOT FOUND THEN
      RETURN;
    END IF;

    IF v_category = 'goals' THEN
      v_metric_value := v_target.goals;
      SELECT COUNT(*) INTO v_higher_count
      FROM public.player_season_rankings psr
      JOIN public.profiles p ON p.id = psr.player_id
      WHERE psr.season_id = v_season_id
        AND psr.goals >= v_target.goals
        AND (
          psr.goals > v_target.goals
          OR (psr.goals = v_target.goals AND psr.elo > v_target.elo)
          OR (psr.goals = v_target.goals AND psr.elo = v_target.elo AND psr.player_id < v_target.player_id)
        )
        AND p.is_verified = TRUE
        AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';
    ELSIF v_category = 'assists' THEN
      v_metric_value := v_target.assists;
      SELECT COUNT(*) INTO v_higher_count
      FROM public.player_season_rankings psr
      JOIN public.profiles p ON p.id = psr.player_id
      WHERE psr.season_id = v_season_id
        AND psr.assists >= v_target.assists
        AND (
          psr.assists > v_target.assists
          OR (psr.assists = v_target.assists AND psr.elo > v_target.elo)
          OR (psr.assists = v_target.assists AND psr.elo = v_target.elo AND psr.player_id < v_target.player_id)
        )
        AND p.is_verified = TRUE
        AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';
    ELSIF v_category = 'saves' THEN
      v_metric_value := v_target.saves;
      SELECT COUNT(*) INTO v_higher_count
      FROM public.player_season_rankings psr
      JOIN public.profiles p ON p.id = psr.player_id
      WHERE psr.season_id = v_season_id
        AND psr.saves >= v_target.saves
        AND (
          psr.saves > v_target.saves
          OR (psr.saves = v_target.saves AND psr.elo > v_target.elo)
          OR (psr.saves = v_target.saves AND psr.elo = v_target.elo AND psr.player_id < v_target.player_id)
        )
        AND p.is_verified = TRUE
        AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';
    ELSE
      v_metric_value := v_target.elo;
      SELECT COUNT(*) INTO v_higher_count
      FROM public.player_season_rankings psr
      JOIN public.profiles p ON p.id = psr.player_id
      WHERE psr.season_id = v_season_id
        AND psr.elo >= v_target.elo
        AND (
          psr.elo > v_target.elo
          OR (psr.elo = v_target.elo AND psr.player_id < v_target.player_id)
        )
        AND p.is_verified = TRUE
        AND p.username NOT ILIKE 'inv\_%' ESCAPE '\';
    END IF;

    RETURN QUERY
    SELECT
      v_higher_count + 1,
      v_target.player_id,
      v_target.username,
      v_metric_value,
      v_target.elo,
      v_target.matches_played,
      v_target.wins,
      v_target.losses,
      v_target.draws,
      v_target.goals,
      v_target.assists,
      v_target.saves,
      v_target.mvp_count,
      v_season_id AS season_id,
      v_season_name AS season_name;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    r."position",
    r.player_id,
    r.username,
    r.metric_value,
    r.elo,
    r.matches_played,
    r.wins,
    r.losses,
    r.draws,
    r.goals,
    r.assists,
    r.saves,
    r.mvp_count,
    'all_time'::TEXT AS season_id,
    'ALL-TIME'::TEXT AS season_name
  FROM public.get_player_rank_summary(p_target_player_id, v_category) r;
END;
$function$;

-- 6. Rewrite fallback RPC public.get_leaderboard_v2 with category-branched top-N queries
CREATE OR REPLACE FUNCTION public.get_leaderboard_v2(category TEXT, limit_count INT DEFAULT 50)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER,
  avatar_url TEXT,
  avatar_preset_id TEXT,
  equipped_frame_id TEXT,
  equipped_tag_id TEXT,
  level INTEGER,
  prestige INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_category TEXT := LOWER(TRIM(COALESCE(category, 'elo')));
  v_limit INT := GREATEST(1, LEAST(COALESCE(limit_count, 50), 200));
BEGIN
  IF v_category = 'goals' THEN
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.goals DESC, pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.goals AS metric_value,
      pr.elo,
      p.avatar_url,
      p.avatar_preset_id,
      p.equipped_frame_id,
      p.equipped_tag_id,
      p.level,
      p.prestige
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.goals DESC, pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  ELSIF v_category = 'assists' THEN
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.assists DESC, pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.assists AS metric_value,
      pr.elo,
      p.avatar_url,
      p.avatar_preset_id,
      p.equipped_frame_id,
      p.equipped_tag_id,
      p.level,
      p.prestige
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.assists DESC, pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  ELSIF v_category = 'saves' THEN
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.saves DESC, pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.saves AS metric_value,
      pr.elo,
      p.avatar_url,
      p.avatar_preset_id,
      p.equipped_frame_id,
      p.equipped_tag_id,
      p.level,
      p.prestige
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.saves DESC, pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  ELSE
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.elo AS metric_value,
      pr.elo,
      p.avatar_url,
      p.avatar_preset_id,
      p.equipped_frame_id,
      p.equipped_tag_id,
      p.level,
      p.prestige
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  END IF;
END;
$function$;

-- 7. Rewrite fallback RPC public.get_leaderboard with category-branched top-N queries
CREATE OR REPLACE FUNCTION public.get_leaderboard(category TEXT, limit_count INT DEFAULT 50)
RETURNS TABLE (
  "position" BIGINT,
  player_id UUID,
  username VARCHAR(15),
  metric_value INTEGER,
  elo INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_category TEXT := LOWER(TRIM(COALESCE(category, 'elo')));
  v_limit INT := GREATEST(1, LEAST(COALESCE(limit_count, 50), 200));
BEGIN
  IF v_category = 'goals' THEN
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.goals DESC, pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.goals AS metric_value,
      pr.elo
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.goals DESC, pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  ELSIF v_category = 'assists' THEN
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.assists DESC, pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.assists AS metric_value,
      pr.elo
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.assists DESC, pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  ELSIF v_category = 'saves' THEN
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.saves DESC, pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.saves AS metric_value,
      pr.elo
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.saves DESC, pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  ELSE
    RETURN QUERY
    SELECT
      ROW_NUMBER() OVER (ORDER BY pr.elo DESC, pr.player_id ASC) AS "position",
      p.id AS player_id,
      p.username,
      pr.elo AS metric_value,
      pr.elo
    FROM public.player_rankings pr
    JOIN public.profiles p ON p.id = pr.player_id
    WHERE p.is_verified = TRUE
      AND p.username NOT ILIKE 'inv\_%' ESCAPE '\'
    ORDER BY pr.elo DESC, pr.player_id ASC
    LIMIT v_limit;
  END IF;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_leaderboard(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_leaderboard_v2(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_leaderboard_v3(text, text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_player_rank_summary(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_player_rank_summary_v3(uuid, text, text, text) TO anon, authenticated;
