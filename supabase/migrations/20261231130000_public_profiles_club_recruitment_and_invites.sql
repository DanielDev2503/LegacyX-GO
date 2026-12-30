-- ============================================================================
-- PUBLIC PROFILES, CLUB RECRUITMENT, INVITE CODES & PLAYER REFERRALS
-- ============================================================================

-- 1. Extend public.clubs with recruitment_mode ('open', 'approval', 'invite_only')
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS recruitment_mode TEXT NOT NULL DEFAULT 'invite_only'
  CHECK (recruitment_mode IN ('open', 'approval', 'invite_only'));

-- 2. Club join requests (for approval-based clubs)
CREATE TABLE IF NOT EXISTS public.club_join_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  applicant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message TEXT NOT NULL DEFAULT '' CHECK (length(message) <= 240),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_club_join_requests_pending_unique
  ON public.club_join_requests (club_id, applicant_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_club_join_requests_club_status
  ON public.club_join_requests (club_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_club_join_requests_applicant_status
  ON public.club_join_requests (applicant_id, status, created_at DESC);

-- 3. Shareable club invite codes with expiration, usage limits & revocation
CREATE TABLE IF NOT EXISTS public.club_invite_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  code VARCHAR(24) NOT NULL UNIQUE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  max_uses INTEGER NOT NULL DEFAULT 25 CHECK (max_uses >= 1 AND max_uses <= 500),
  uses_count INTEGER NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  expires_at TIMESTAMPTZ NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_club_invite_codes_club_active
  ON public.club_invite_codes (club_id, created_at DESC)
  WHERE revoked_at IS NULL;

-- 4. Player referrals (attribution for /u/:username, /club/:acronym?ref=..., /invite/:code)
CREATE TABLE IF NOT EXISTS public.player_referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  referred_user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  club_id UUID NULL REFERENCES public.clubs(id) ON DELETE SET NULL,
  invite_code VARCHAR(24) NULL,
  source_type TEXT NOT NULL DEFAULT 'profile' CHECK (source_type IN ('profile', 'club', 'invite')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_referrals_referrer
  ON public.player_referrals (referrer_id, created_at DESC);

-- 5. Enable RLS and configure strict policies
ALTER TABLE public.club_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_invite_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_referrals ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'club_join_requests' AND policyname = 'Applicants and club managers read join requests'
  ) THEN
    CREATE POLICY "Applicants and club managers read join requests"
      ON public.club_join_requests FOR SELECT TO authenticated
      USING (
        applicant_id = (select auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.club_members cm
          WHERE cm.club_id = club_join_requests.club_id
            AND cm.user_id = (select auth.uid())
            AND cm.role IN ('president', 'captain')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'club_invite_codes' AND policyname = 'Club managers read invite codes'
  ) THEN
    CREATE POLICY "Club managers read invite codes"
      ON public.club_invite_codes FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.club_members cm
          WHERE cm.club_id = club_invite_codes.club_id
            AND cm.user_id = (select auth.uid())
            AND cm.role IN ('president', 'captain')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'player_referrals' AND policyname = 'Users read own referrals'
  ) THEN
    CREATE POLICY "Users read own referrals"
      ON public.player_referrals FOR SELECT TO authenticated
      USING (referred_user_id = (select auth.uid()) OR referrer_id = (select auth.uid()));
  END IF;
END $$;

-- ============================================================================
-- 6. PUBLIC READ-ONLY RPCs (strictly public gameplay fields only)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_public_player_profile(
  p_username TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_clean TEXT := TRIM(COALESCE(p_username, ''));
  v_prof RECORD;
  v_rank RECORD;
  v_club JSONB := NULL;
BEGIN
  IF length(v_clean) < 2 OR length(v_clean) > 32 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    p.id,
    p.username,
    p.display_name,
    p.avatar_url,
    p.avatar_preset_id,
    p.equipped_frame_id,
    p.equipped_tag_id,
    COALESCE(p.level, 1) AS level,
    COALESCE(p.prestige, 0) AS prestige,
    COALESCE(p.is_verified, FALSE) AS is_verified,
    p.created_at
  INTO v_prof
  FROM public.profiles p
  WHERE LOWER(p.username) = LOWER(v_clean)
    AND p.is_verified = TRUE
    AND p.username NOT ILIKE 'inv_%'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    COALESCE(r.elo, 1000) AS elo,
    COALESCE(r.matches_played, 0) AS matches_played,
    COALESCE(r.wins, 0) AS wins,
    COALESCE(r.losses, 0) AS losses,
    COALESCE(r.draws, 0) AS draws,
    COALESCE(r.goals, 0) AS goals,
    COALESCE(r.assists, 0) AS assists,
    COALESCE(r.saves, 0) AS saves,
    COALESCE(r.mvp_count, 0) AS mvp_count
  INTO v_rank
  FROM public.player_rankings r
  WHERE r.player_id = v_prof.id
  LIMIT 1;

  SELECT jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'acronym', c.acronym,
    'crestId', c.crest_id,
    'primaryColor', c.primary_color,
    'secondaryColor', c.secondary_color,
    'accentColor', c.accent_color,
    'clubElo', c.club_elo,
    'role', cm.role
  )
  INTO v_club
  FROM public.club_members cm
  JOIN public.clubs c ON c.id = cm.club_id
  WHERE cm.user_id = v_prof.id
  LIMIT 1;

  RETURN jsonb_build_object(
    'found', true,
    'id', v_prof.id,
    'username', v_prof.username,
    'displayName', COALESCE(v_prof.display_name, v_prof.username),
    'avatarUrl', v_prof.avatar_url,
    'avatarPresetId', COALESCE(v_prof.avatar_preset_id, 'preset_cyber_01'),
    'equippedFrameId', COALESCE(v_prof.equipped_frame_id, 'frame_default'),
    'equippedTagId', v_prof.equipped_tag_id,
    'level', v_prof.level,
    'prestige', v_prof.prestige,
    'elo', COALESCE(v_rank.elo, 1000),
    'matchesPlayed', COALESCE(v_rank.matches_played, 0),
    'wins', COALESCE(v_rank.wins, 0),
    'losses', COALESCE(v_rank.losses, 0),
    'draws', COALESCE(v_rank.draws, 0),
    'goals', COALESCE(v_rank.goals, 0),
    'assists', COALESCE(v_rank.assists, 0),
    'saves', COALESCE(v_rank.saves, 0),
    'mvpCount', COALESCE(v_rank.mvp_count, 0),
    'club', v_club,
    'createdAt', v_prof.created_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_club_profile(
  p_acronym TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_clean TEXT := UPPER(TRIM(COALESCE(p_acronym, '')));
  v_club RECORD;
  v_roster JSONB := '[]'::jsonb;
  v_member_count INTEGER := 0;
BEGIN
  IF length(v_clean) < 2 OR length(v_clean) > 8 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    c.id,
    c.name,
    c.acronym,
    c.crest_id,
    c.primary_color,
    c.secondary_color,
    c.accent_color,
    c.description,
    c.club_elo,
    c.matches_played,
    c.wins,
    c.recruitment_mode,
    c.created_at
  INTO v_club
  FROM public.clubs c
  WHERE UPPER(c.acronym) = v_clean
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_member_count
  FROM public.club_members cm
  WHERE cm.club_id = v_club.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'userId', row_data.user_id,
        'username', row_data.username,
        'role', row_data.role,
        'avatarUrl', row_data.avatar_url,
        'avatarPresetId', row_data.avatar_preset_id,
        'equippedFrameId', row_data.equipped_frame_id,
        'level', row_data.level,
        'prestige', row_data.prestige,
        'elo', row_data.elo,
        'joinedAt', row_data.joined_at
      )
      ORDER BY row_data.elo DESC, row_data.level DESC, row_data.username ASC
    ),
    '[]'::jsonb
  )
  INTO v_roster
  FROM (
    SELECT
      cm.user_id,
      p.username,
      cm.role,
      p.avatar_url,
      COALESCE(p.avatar_preset_id, 'preset_cyber_01') AS avatar_preset_id,
      COALESCE(p.equipped_frame_id, 'frame_default') AS equipped_frame_id,
      COALESCE(p.level, 1) AS level,
      COALESCE(p.prestige, 0) AS prestige,
      COALESCE(r.elo, 1000) AS elo,
      cm.joined_at
    FROM public.club_members cm
    JOIN public.profiles p ON p.id = cm.user_id
    LEFT JOIN public.player_rankings r ON r.player_id = p.id
    WHERE cm.club_id = v_club.id
    LIMIT 50
  ) AS row_data;

  RETURN jsonb_build_object(
    'found', true,
    'id', v_club.id,
    'name', v_club.name,
    'acronym', v_club.acronym,
    'crestId', v_club.crest_id,
    'primaryColor', v_club.primary_color,
    'secondaryColor', v_club.secondary_color,
    'accentColor', v_club.accent_color,
    'description', COALESCE(v_club.description, ''),
    'clubElo', v_club.club_elo,
    'matchesPlayed', v_club.matches_played,
    'wins', v_club.wins,
    'recruitmentMode', v_club.recruitment_mode,
    'memberCount', v_member_count,
    'roster', v_roster,
    'createdAt', v_club.created_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_invite_preview(
  p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_clean TEXT := UPPER(TRIM(COALESCE(p_code, '')));
  v_inv RECORD;
  v_member_count INTEGER := 0;
  v_inviter_username TEXT := NULL;
  v_is_valid BOOLEAN := FALSE;
  v_reason TEXT := NULL;
BEGIN
  IF length(v_clean) < 4 OR length(v_clean) > 24 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    ic.id,
    ic.code,
    ic.club_id,
    ic.created_by,
    ic.max_uses,
    ic.uses_count,
    ic.expires_at,
    ic.revoked_at,
    c.name AS club_name,
    c.acronym AS club_acronym,
    c.crest_id,
    c.primary_color,
    c.secondary_color,
    c.accent_color,
    c.description,
    c.club_elo,
    c.matches_played,
    c.wins,
    c.recruitment_mode
  INTO v_inv
  FROM public.club_invite_codes ic
  JOIN public.clubs c ON c.id = ic.club_id
  WHERE UPPER(ic.code) = v_clean
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_member_count
  FROM public.club_members cm
  WHERE cm.club_id = v_inv.club_id;

  SELECT p.username INTO v_inviter_username
  FROM public.profiles p
  WHERE p.id = v_inv.created_by
  LIMIT 1;

  IF v_inv.revoked_at IS NOT NULL THEN
    v_is_valid := FALSE;
    v_reason := 'revoked';
  ELSIF v_inv.expires_at IS NOT NULL AND v_inv.expires_at <= NOW() THEN
    v_is_valid := FALSE;
    v_reason := 'expired';
  ELSIF v_inv.uses_count >= v_inv.max_uses THEN
    v_is_valid := FALSE;
    v_reason := 'exhausted';
  ELSE
    v_is_valid := TRUE;
    v_reason := NULL;
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'code', v_inv.code,
    'valid', v_is_valid,
    'invalidReason', v_reason,
    'usesRemaining', GREATEST(0, v_inv.max_uses - v_inv.uses_count),
    'maxUses', v_inv.max_uses,
    'expiresAt', v_inv.expires_at,
    'inviterUsername', v_inviter_username,
    'club', jsonb_build_object(
      'id', v_inv.club_id,
      'name', v_inv.club_name,
      'acronym', v_inv.club_acronym,
      'crestId', v_inv.crest_id,
      'primaryColor', v_inv.primary_color,
      'secondaryColor', v_inv.secondary_color,
      'accentColor', v_inv.accent_color,
      'description', COALESCE(v_inv.description, ''),
      'clubElo', v_inv.club_elo,
      'matchesPlayed', v_inv.matches_played,
      'wins', v_inv.wins,
      'recruitmentMode', v_inv.recruitment_mode,
      'memberCount', v_member_count
    )
  );
END;
$function$;

-- ============================================================================
-- 7. CLUB RECRUITMENT, JOIN REQUESTS, INVITE CODES & REFERRAL RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_club_recruitment_mode(
  p_mode TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_mode TEXT := LOWER(TRIM(COALESCE(p_mode, '')));
  v_mem RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  IF v_mode NOT IN ('open', 'approval', 'invite_only') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Modo de reclutamiento inválido.');
  END IF;

  SELECT club_id, role INTO v_mem
  FROM public.club_members
  WHERE user_id = v_uid
  LIMIT 1;

  IF NOT FOUND OR v_mem.role NOT IN ('president', 'captain') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo el presidente o capitán puede cambiar el reclutamiento.');
  END IF;

  UPDATE public.clubs
  SET recruitment_mode = v_mode
  WHERE id = v_mem.club_id;

  RETURN jsonb_build_object('success', true, 'recruitmentMode', v_mode);
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_open_club(
  p_club_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_prof RECORD;
  v_club RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión para unirte a un club.');
  END IF;

  SELECT id, username, is_verified INTO v_prof
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cuenta oficial verificada requerida.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_members WHERE user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya perteneces a un club.');
  END IF;

  SELECT id, name, acronym, recruitment_mode INTO v_club
  FROM public.clubs
  WHERE id = p_club_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Club no encontrado.');
  END IF;

  IF v_club.recruitment_mode <> 'open' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este club no tiene ingreso abierto.');
  END IF;

  INSERT INTO public.club_members (club_id, user_id, role)
  VALUES (v_club.id, v_uid, 'member');

  UPDATE public.club_join_requests
  SET status = 'cancelled', reviewed_at = NOW()
  WHERE applicant_id = v_uid AND status = 'pending';

  RETURN jsonb_build_object('success', true, 'clubId', v_club.id, 'acronym', v_club.acronym);
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_club_join_request(
  p_club_id UUID,
  p_message TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_prof RECORD;
  v_club RECORD;
  v_req_id UUID;
  v_clean_msg TEXT := LEFT(TRIM(COALESCE(p_message, '')), 240);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión para solicitar ingreso.');
  END IF;

  SELECT id, username, is_verified INTO v_prof
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cuenta oficial verificada requerida.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_members WHERE user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya perteneces a un club.');
  END IF;

  SELECT id, recruitment_mode INTO v_club
  FROM public.clubs
  WHERE id = p_club_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Club no encontrado.');
  END IF;

  IF v_club.recruitment_mode = 'invite_only' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este club es solo por invitación.');
  END IF;

  IF v_club.recruitment_mode = 'open' THEN
    RETURN public.join_open_club(p_club_id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.club_join_requests
    WHERE club_id = p_club_id AND applicant_id = v_uid AND status = 'pending'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya tienes una solicitud pendiente en este club.');
  END IF;

  INSERT INTO public.club_join_requests (club_id, applicant_id, message, status)
  VALUES (p_club_id, v_uid, v_clean_msg, 'pending')
  RETURNING id INTO v_req_id;

  RETURN jsonb_build_object('success', true, 'requestId', v_req_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.review_club_join_request(
  p_request_id UUID,
  p_approve BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_mem RECORD;
  v_req RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT id, club_id, applicant_id, status INTO v_req
  FROM public.club_join_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solicitud no encontrada o ya procesada.');
  END IF;

  SELECT club_id, role INTO v_mem
  FROM public.club_members
  WHERE user_id = v_uid AND club_id = v_req.club_id
  LIMIT 1;

  IF NOT FOUND OR v_mem.role NOT IN ('president', 'captain') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo el presidente o capitán puede revisar solicitudes.');
  END IF;

  IF p_approve THEN
    IF EXISTS (SELECT 1 FROM public.club_members WHERE user_id = v_req.applicant_id) THEN
      UPDATE public.club_join_requests
      SET status = 'rejected', reviewed_by = v_uid, reviewed_at = NOW()
      WHERE id = v_req.id;
      RETURN jsonb_build_object('success', false, 'error', 'El jugador ya pertenece a otro club.');
    END IF;

    INSERT INTO public.club_members (club_id, user_id, role)
    VALUES (v_req.club_id, v_req.applicant_id, 'member');

    UPDATE public.club_join_requests
    SET status = 'approved', reviewed_by = v_uid, reviewed_at = NOW()
    WHERE id = v_req.id;

    UPDATE public.club_join_requests
    SET status = 'cancelled', reviewed_at = NOW()
    WHERE applicant_id = v_req.applicant_id AND id <> v_req.id AND status = 'pending';

    RETURN jsonb_build_object('success', true, 'status', 'approved');
  ELSE
    UPDATE public.club_join_requests
    SET status = 'rejected', reviewed_by = v_uid, reviewed_at = NOW()
    WHERE id = v_req.id;

    RETURN jsonb_build_object('success', true, 'status', 'rejected');
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_club_invite_code(
  p_max_uses INTEGER DEFAULT 25,
  p_expires_in_hours INTEGER DEFAULT 168
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_mem RECORD;
  v_acronym TEXT;
  v_code TEXT;
  v_max_uses INTEGER := LEAST(GREATEST(COALESCE(p_max_uses, 25), 1), 500);
  v_expires_at TIMESTAMPTZ := NULL;
  v_row RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT cm.club_id, cm.role, c.acronym INTO v_mem
  FROM public.club_members cm
  JOIN public.clubs c ON c.id = cm.club_id
  WHERE cm.user_id = v_uid
  LIMIT 1;

  IF NOT FOUND OR v_mem.role NOT IN ('president', 'captain') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo el presidente o capitán puede crear enlaces de invitación.');
  END IF;

  IF p_expires_in_hours IS NOT NULL AND p_expires_in_hours > 0 THEN
    v_expires_at := NOW() + make_interval(hours => LEAST(p_expires_in_hours, 24 * 90));
  END IF;

  v_acronym := UPPER(REGEXP_REPLACE(COALESCE(v_mem.acronym, 'CLB'), '[^A-Z0-9]', '', 'g'));
  v_code := v_acronym || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 8));

  INSERT INTO public.club_invite_codes (club_id, code, created_by, max_uses, expires_at)
  VALUES (v_mem.club_id, v_code, v_uid, v_max_uses, v_expires_at)
  RETURNING id, club_id, code, max_uses, uses_count, expires_at, revoked_at, created_at
  INTO v_row;

  RETURN jsonb_build_object(
    'success', true,
    'inviteCode', jsonb_build_object(
      'id', v_row.id,
      'clubId', v_row.club_id,
      'code', v_row.code,
      'maxUses', v_row.max_uses,
      'usesCount', v_row.uses_count,
      'expiresAt', v_row.expires_at,
      'revokedAt', v_row.revoked_at,
      'createdAt', v_row.created_at
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_club_invite_code(
  p_code_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_mem RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT club_id, role INTO v_mem
  FROM public.club_members
  WHERE user_id = v_uid
  LIMIT 1;

  IF NOT FOUND OR v_mem.role NOT IN ('president', 'captain') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo el presidente o capitán puede revocar códigos.');
  END IF;

  UPDATE public.club_invite_codes
  SET revoked_at = NOW()
  WHERE id = p_code_id
    AND club_id = v_mem.club_id
    AND revoked_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Código de invitación no encontrado o ya revocado.');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.redeem_club_invite_code(
  p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_clean TEXT := UPPER(TRIM(COALESCE(p_code, '')));
  v_prof RECORD;
  v_inv RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Debes iniciar sesión para canjear la invitación.');
  END IF;

  SELECT id, username, is_verified INTO v_prof
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_prof.is_verified, FALSE) OR v_prof.username ILIKE 'inv_%' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cuenta oficial verificada requerida.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_members WHERE user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya perteneces a un club.');
  END IF;

  SELECT ic.id, ic.club_id, ic.max_uses, ic.uses_count, ic.expires_at, ic.revoked_at, c.acronym, c.name
  INTO v_inv
  FROM public.club_invite_codes ic
  JOIN public.clubs c ON c.id = ic.club_id
  WHERE UPPER(ic.code) = v_clean
  FOR UPDATE OF ic;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Código de invitación no encontrado.');
  END IF;

  IF v_inv.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este enlace de invitación fue revocado.');
  END IF;

  IF v_inv.expires_at IS NOT NULL AND v_inv.expires_at <= NOW() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este enlace de invitación ha expirado.');
  END IF;

  IF v_inv.uses_count >= v_inv.max_uses THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este enlace alcanzó su límite máximo de usos.');
  END IF;

  INSERT INTO public.club_members (club_id, user_id, role)
  VALUES (v_inv.club_id, v_uid, 'member');

  UPDATE public.club_invite_codes
  SET uses_count = uses_count + 1
  WHERE id = v_inv.id;

  UPDATE public.club_join_requests
  SET status = 'cancelled', reviewed_at = NOW()
  WHERE applicant_id = v_uid AND status = 'pending';

  RETURN jsonb_build_object('success', true, 'clubId', v_inv.club_id, 'acronym', v_inv.acronym, 'clubName', v_inv.name);
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_player_referral(
  p_referrer_username TEXT DEFAULT NULL,
  p_club_acronym TEXT DEFAULT NULL,
  p_invite_code TEXT DEFAULT NULL,
  p_source_type TEXT DEFAULT 'profile'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_referrer_id UUID := NULL;
  v_club_id UUID := NULL;
  v_source TEXT := CASE
    WHEN p_source_type IN ('profile', 'club', 'invite') THEN p_source_type
    ELSE 'profile'
  END;
  v_clean_code VARCHAR(24) := NULLIF(UPPER(LEFT(TRIM(COALESCE(p_invite_code, '')), 24)), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  IF NULLIF(TRIM(COALESCE(p_referrer_username, '')), '') IS NOT NULL THEN
    SELECT id INTO v_referrer_id
    FROM public.profiles
    WHERE LOWER(username) = LOWER(TRIM(p_referrer_username))
      AND id <> v_uid
    LIMIT 1;
  END IF;

  IF NULLIF(TRIM(COALESCE(p_club_acronym, '')), '') IS NOT NULL THEN
    SELECT id INTO v_club_id
    FROM public.clubs
    WHERE UPPER(acronym) = UPPER(TRIM(p_club_acronym))
    LIMIT 1;
  END IF;

  IF v_club_id IS NULL AND v_clean_code IS NOT NULL THEN
    SELECT club_id INTO v_club_id
    FROM public.club_invite_codes
    WHERE UPPER(code) = v_clean_code
    LIMIT 1;
  END IF;

  INSERT INTO public.player_referrals (referrer_id, referred_user_id, club_id, invite_code, source_type)
  VALUES (v_referrer_id, v_uid, v_club_id, v_clean_code, v_source)
  ON CONFLICT (referred_user_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'referrerId', v_referrer_id,
    'clubId', v_club_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_club_recruitment_mode(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_open_club(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_club_join_request(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_club_join_request(UUID, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_club_invite_code(INTEGER, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_club_invite_code(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.redeem_club_invite_code(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_player_referral(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_public_player_profile(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_club_profile(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_invite_preview(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_club_recruitment_mode(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_open_club(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_club_join_request(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_club_join_request(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_club_invite_code(INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_club_invite_code(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_club_invite_code(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_player_referral(TEXT, TEXT, TEXT, TEXT) TO authenticated;
