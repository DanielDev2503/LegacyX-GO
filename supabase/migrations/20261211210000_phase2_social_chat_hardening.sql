-- ============================================================================
-- LegacyX-GO Phase 2 Hardening Migration:
-- 1. Authenticated RPCs for Global Chat & Club Chat persistence (works with publishable key)
-- 2. DM privacy preference RPC (update_dm_privacy) & username search RPC (search_players_by_username)
-- 3. RLS INSERT policy on club_announcements + explicit GRANT EXECUTE permissions
-- 4. Retroactive XP/level backfill from player_rankings for existing verified accounts
-- ============================================================================

-- 1. Global Chat persistence RPC (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.post_global_chat_message(
  p_region TEXT,
  p_content TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_prof RECORD;
  v_region TEXT := UPPER(TRIM(COALESCE(p_region, 'LATAM')));
  v_clean TEXT := LEFT(TRIM(REGEXP_REPLACE(COALESCE(p_content, ''), '[\r\n\t]+', ' ', 'g')), 240);
  v_msg_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  IF v_region NOT IN ('LATAM', 'NA', 'EU') THEN
    v_region := 'LATAM';
  END IF;

  IF length(v_clean) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Mensaje vacío.');
  END IF;

  SELECT id, username, role, is_verified, level, prestige, avatar_url, avatar_preset_id, equipped_frame_id, equipped_tag_id
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden escribir en Chat Global.');
  END IF;

  IF v_prof.role NOT IN ('superadmin'::public.user_role, 'representante'::public.user_role)
     AND COALESCE(v_prof.prestige, 0) = 0
     AND COALESCE(v_prof.level, 1) < 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Alcanza Nivel 3 para escribir en el Chat Global.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_mutes um
    WHERE um.user_id = v_uid AND um.expires_at > NOW()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Estás silenciado temporalmente en el Chat Global.');
  END IF;

  INSERT INTO public.global_chat_messages (
    region,
    sender_id,
    sender_username,
    sender_level,
    sender_frame_id,
    sender_tag_id,
    sender_avatar_url,
    sender_avatar_preset_id,
    content
  )
  VALUES (
    v_region,
    v_prof.id,
    v_prof.username,
    GREATEST(1, COALESCE(v_prof.level, 1)),
    COALESCE(v_prof.equipped_frame_id, 'frame_default'),
    v_prof.equipped_tag_id,
    v_prof.avatar_url,
    COALESCE(v_prof.avatar_preset_id, 'preset_cyber_01'),
    v_clean
  )
  RETURNING id INTO v_msg_id;

  RETURN jsonb_build_object('success', true, 'id', v_msg_id, 'region', v_region);
END;
$function$;

-- 2. Club Chat persistence RPC (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.post_club_chat_message(
  p_club_id UUID,
  p_content TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_clean TEXT := LEFT(TRIM(REGEXP_REPLACE(COALESCE(p_content, ''), '[\r\n\t]+', ' ', 'g')), 400);
  v_msg_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  IF p_club_id IS NULL OR length(v_clean) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Club o mensaje inválido.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.club_members cm
    WHERE cm.club_id = p_club_id AND cm.user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'No perteneces a este Club.');
  END IF;

  INSERT INTO public.club_messages (club_id, sender_id, content)
  VALUES (p_club_id, v_uid, v_clean)
  RETURNING id INTO v_msg_id;

  RETURN jsonb_build_object('success', true, 'id', v_msg_id);
END;
$function$;

-- 3. DM privacy setting RPC
CREATE OR REPLACE FUNCTION public.update_dm_privacy(p_allow_dm_from TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_mode TEXT := LOWER(TRIM(COALESCE(p_allow_dm_from, '')));
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  IF v_mode NOT IN ('all', 'friends', 'none') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Preferencia inválida (all | friends | none).');
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);
  UPDATE public.profiles
  SET allow_dm_from = v_mode
  WHERE id = v_uid;

  RETURN jsonb_build_object('success', true, 'allow_dm_from', v_mode);
END;
$function$;

-- 4. Search verified players by username for Social/Friends discovery
CREATE OR REPLACE FUNCTION public.search_players_by_username(
  p_query TEXT,
  p_limit INTEGER DEFAULT 15
)
RETURNS TABLE (
  id UUID,
  username VARCHAR(15),
  avatar_url TEXT,
  avatar_preset_id TEXT,
  equipped_frame_id TEXT,
  equipped_tag_id TEXT,
  level INTEGER,
  prestige INTEGER,
  elo INTEGER
)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    p.id,
    p.username,
    p.avatar_url,
    p.avatar_preset_id,
    p.equipped_frame_id,
    p.equipped_tag_id,
    COALESCE(p.level, 1) AS level,
    COALESCE(p.prestige, 0) AS prestige,
    COALESCE(r.elo, 1000) AS elo
  FROM public.profiles p
  LEFT JOIN public.player_rankings r ON r.player_id = p.id
  WHERE p.is_verified = TRUE
    AND p.username NOT ILIKE 'inv_%'
    AND length(TRIM(COALESCE(p_query, ''))) >= 2
    AND p.username ILIKE '%' || TRIM(p_query) || '%'
  ORDER BY
    CASE WHEN LOWER(p.username) LIKE LOWER(TRIM(p_query)) || '%' THEN 0 ELSE 1 END,
    COALESCE(p.level, 1) DESC,
    p.username ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 15), 1), 25);
$function$;

-- 5. RLS INSERT policy for club_announcements so president/captains can post with user JWT
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'club_announcements' AND policyname = 'Club leadership posts announcements'
  ) THEN
    CREATE POLICY "Club leadership posts announcements"
      ON public.club_announcements FOR INSERT TO authenticated
      WITH CHECK (
        author_id = (select auth.uid())
        AND EXISTS (
          SELECT 1 FROM public.club_members cm
          WHERE cm.club_id = club_announcements.club_id
            AND cm.user_id = (select auth.uid())
            AND cm.role IN ('president', 'captain')
        )
      );
  END IF;
END $$;

-- 5b. Non-destructive upsert block_user, non-delete respond_club_invite, get_leaderboard_v2, and RLS DELETE fallbacks
CREATE OR REPLACE FUNCTION public.block_user(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Objetivo inválido.');
  END IF;

  INSERT INTO public.friendships (requester_id, addressee_id, status)
  VALUES (v_uid, p_target_user_id, 'blocked')
  ON CONFLICT ((LEAST(requester_id, addressee_id)), (GREATEST(requester_id, addressee_id)))
  DO UPDATE SET
    requester_id = v_uid,
    addressee_id = p_target_user_id,
    status = 'blocked',
    updated_at = NOW();

  RETURN jsonb_build_object('success', true, 'status', 'blocked');
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_club_invite(p_invite_id UUID, p_accept BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_inv RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT * INTO v_inv FROM public.club_invites WHERE id = p_invite_id FOR UPDATE;
  IF NOT FOUND OR v_inv.invitee_id <> v_uid OR v_inv.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invitación de club no válida.');
  END IF;

  IF NOT p_accept THEN
    UPDATE public.club_invites SET status = 'rejected' WHERE id = p_invite_id;
    RETURN jsonb_build_object('success', true, 'accepted', false);
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_members WHERE user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya perteneces a otro Club.');
  END IF;

  INSERT INTO public.club_members (club_id, user_id, role) VALUES (v_inv.club_id, v_uid, 'member');
  UPDATE public.club_invites SET status = 'accepted' WHERE invitee_id = v_uid AND status = 'pending';

  RETURN jsonb_build_object('success', true, 'accepted', true, 'club_id', v_inv.club_id);
END;
$function$;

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
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        CASE
          WHEN category = 'goals' THEN pr.goals
          WHEN category = 'assists' THEN pr.assists
          WHEN category = 'saves' THEN pr.saves
          ELSE pr.elo
        END DESC,
        pr.elo DESC,
        p.created_at ASC
    ) AS "position",
    p.id AS player_id,
    p.username,
    CASE
      WHEN category = 'goals' THEN pr.goals
      WHEN category = 'assists' THEN pr.assists
      WHEN category = 'saves' THEN pr.saves
      ELSE pr.elo
    END AS metric_value,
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
    AND p.username NOT ILIKE 'inv_%'
  LIMIT GREATEST(1, LEAST(COALESCE(limit_count, 50), 200));
END;
$function$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'friendships' AND policyname = 'Participants remove own friendships or requester unblocks'
  ) THEN
    CREATE POLICY "Participants remove own friendships or requester unblocks"
      ON public.friendships FOR DELETE TO authenticated
      USING (
        (status IN ('pending', 'accepted') AND (requester_id = (select auth.uid()) OR addressee_id = (select auth.uid())))
        OR (status = 'blocked' AND requester_id = (select auth.uid()))
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_invites' AND policyname = 'Invitees remove own club invites'
  ) THEN
    CREATE POLICY "Invitees remove own club invites"
      ON public.club_invites FOR DELETE TO authenticated
      USING (invitee_id = (select auth.uid()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'club_members' AND policyname = 'Members leave club self or leadership kicks'
  ) THEN
    CREATE POLICY "Members leave club self or leadership kicks"
      ON public.club_members FOR DELETE TO authenticated
      USING (
        user_id = (select auth.uid())
        OR (
          role <> 'president'
          AND EXISTS (
            SELECT 1 FROM public.club_members cm
            WHERE cm.club_id = club_members.club_id
              AND cm.user_id = (select auth.uid())
              AND cm.role IN ('president', 'captain')
          )
        )
      );
  END IF;
END $$;

GRANT EXECUTE ON FUNCTION public.get_leaderboard_v2(text, integer) TO anon, authenticated;

-- 6. Explicit RPC EXECUTE grants
REVOKE ALL ON FUNCTION public.purchase_cosmetic(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_cosmetic(text) TO authenticated;

REVOKE ALL ON FUNCTION public.send_friend_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_friend_request(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.respond_friend_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_friend_request(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.remove_friend(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_friend(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.block_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_user(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.unblock_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unblock_user(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.create_club(text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_club(text, text, text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.invite_to_club(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_to_club(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.respond_club_invite(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_club_invite(uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.update_club_identity(text, text, text, text, text, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_club_identity(text, text, text, text, text, text, jsonb, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.promote_club_member(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_club_member(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.leave_or_kick_club_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_or_kick_club_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.send_direct_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_direct_message(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.post_global_chat_message(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_global_chat_message(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.post_club_chat_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_club_chat_message(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.update_dm_privacy(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_dm_privacy(text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_club_leaderboard(integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_player_card(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_players_by_username(text, integer) TO anon, authenticated;

-- 7. Retroactive XP/Level backfill from existing player_rankings matches
DO $$
DECLARE
  r RECORD;
  v_xp INTEGER;
  v_lvl RECORD;
BEGIN
  PERFORM set_config('app.bypass_profile_guard', 'on', true);
  FOR r IN
    SELECT
      p.id,
      p.role,
      p.xp,
      COALESCE(pr.matches_played, 0) AS matches_played,
      COALESCE(pr.wins, 0) AS wins,
      COALESCE(pr.goals, 0) AS goals,
      COALESCE(pr.assists, 0) AS assists,
      COALESCE(pr.saves, 0) AS saves
    FROM public.profiles p
    LEFT JOIN public.player_rankings pr ON pr.player_id = p.id
    WHERE COALESCE(p.is_verified, FALSE) = TRUE
      AND p.username NOT ILIKE 'inv_%'
  LOOP
    v_xp := GREATEST(
      COALESCE(r.xp, 0),
      r.matches_played * 90 + r.wins * 50 + r.goals * 15 + r.assists * 10 + r.saves * 8
    );
    IF r.role IN ('superadmin'::public.user_role, 'representante'::public.user_role) AND v_xp < 400 THEN
      v_xp := 400;
    END IF;
    IF v_xp > COALESCE(r.xp, 0) THEN
      SELECT * INTO v_lvl FROM public.compute_progression_level(v_xp);
      UPDATE public.profiles
      SET xp = v_xp, level = v_lvl.level, prestige = v_lvl.prestige
      WHERE id = r.id;
    END IF;
  END LOOP;
END $$;
