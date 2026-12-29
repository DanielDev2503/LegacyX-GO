-- Backfill missing legacy auth & role RPCs so supabase/migrations/ contains
-- every RPC invoked by @legacyx/server and @legacyx/client.
--
-- Note: Two other historically backfilled RPCs are already defined in earlier
-- migrations and are intentionally not overwritten here:
--   - public.report_ranked_match  -> 20261215190000_phase3_seasons_channels_hardening.sql
--   - public.get_player_rank_summary -> 20261228120000_restrict_profiles_rls_hide_otp.sql
--                                       & 20261229130100_index_leaderboard_rpcs.sql
--
-- All functions below use CREATE OR REPLACE FUNCTION, SECURITY DEFINER, and
-- SET search_path = public, pg_temp for idempotent, RLS-safe execution.

-- 1. check_account_availability(p_username TEXT, p_email TEXT)
CREATE OR REPLACE FUNCTION public.check_account_availability(
  p_username TEXT,
  p_email TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_clean_username TEXT := LOWER(TRIM(COALESCE(p_username, '')));
  v_clean_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_username_taken BOOLEAN := FALSE;
  v_email_taken BOOLEAN := FALSE;
BEGIN
  IF v_clean_username <> '' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE LOWER(p.username) = v_clean_username
    ) INTO v_username_taken;
  END IF;

  IF v_clean_email <> '' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE LOWER(p.email) = v_clean_email
    ) INTO v_email_taken;
  END IF;

  RETURN jsonb_build_object(
    'username_taken', v_username_taken,
    'email_taken', v_email_taken
  );
END;
$function$;

-- 2. resolve_login_identifier(p_identifier TEXT)
CREATE OR REPLACE FUNCTION public.resolve_login_identifier(
  p_identifier TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_clean TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
  v_profile RECORD;
BEGIN
  IF v_clean = '' THEN
    RETURN jsonb_build_object('found', FALSE);
  END IF;

  SELECT p.id, p.username, p.email, p.is_verified
  INTO v_profile
  FROM public.profiles p
  WHERE LOWER(p.username) = v_clean
     OR LOWER(p.email) = v_clean
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', FALSE);
  END IF;

  RETURN jsonb_build_object(
    'found', TRUE,
    'id', v_profile.id,
    'username', v_profile.username,
    'email', v_profile.email,
    'is_verified', COALESCE(v_profile.is_verified, FALSE)
  );
END;
$function$;

-- 3. refresh_verification_code(p_email TEXT, p_new_code TEXT)
CREATE OR REPLACE FUNCTION public.refresh_verification_code(
  p_email TEXT,
  p_new_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_clean_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_clean_code TEXT := TRIM(COALESCE(p_new_code, ''));
  v_updated_id UUID;
BEGIN
  IF v_clean_email = '' OR v_clean_code !~ '^\d{6}$' THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', 'Correo o código de verificación inválido.'
    );
  END IF;

  UPDATE public.profiles
  SET verification_code = v_clean_code,
      code_expires_at = NOW() + INTERVAL '15 minutes'
  WHERE LOWER(email) = v_clean_email
    AND COALESCE(is_verified, FALSE) = FALSE
  RETURNING id INTO v_updated_id;

  IF v_updated_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', 'Cuenta no encontrada o ya verificada.'
    );
  END IF;

  RETURN jsonb_build_object('success', TRUE);
END;
$function$;

-- 4. verify_account_code(p_email TEXT, p_code TEXT)
CREATE OR REPLACE FUNCTION public.verify_account_code(
  p_email TEXT,
  p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_clean_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_clean_code TEXT := TRIM(COALESCE(p_code, ''));
  v_profile RECORD;
BEGIN
  IF v_clean_email = '' OR v_clean_code !~ '^\d{6}$' THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', 'Código de verificación inválido o expirado.'
    );
  END IF;

  SELECT p.id, p.username, p.is_verified, p.verification_code, p.code_expires_at
  INTO v_profile
  FROM public.profiles p
  WHERE LOWER(p.email) = v_clean_email
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', 'Cuenta no encontrada.'
    );
  END IF;

  IF COALESCE(v_profile.is_verified, FALSE) = TRUE THEN
    INSERT INTO public.player_rankings (player_id)
    VALUES (v_profile.id)
    ON CONFLICT (player_id) DO NOTHING;

    RETURN jsonb_build_object(
      'success', TRUE,
      'user_id', v_profile.id,
      'username', v_profile.username
    );
  END IF;

  IF v_profile.verification_code IS NULL
     OR v_profile.verification_code <> v_clean_code
     OR (v_profile.code_expires_at IS NOT NULL AND v_profile.code_expires_at < NOW()) THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', 'Código de verificación inválido o expirado.'
    );
  END IF;

  UPDATE public.profiles
  SET is_verified = TRUE,
      verification_code = NULL,
      code_expires_at = NULL
  WHERE id = v_profile.id;

  INSERT INTO public.player_rankings (player_id)
  VALUES (v_profile.id)
  ON CONFLICT (player_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', TRUE,
    'user_id', v_profile.id,
    'username', v_profile.username
  );
END;
$function$;

-- 5. admin_set_user_role(p_target_username TEXT, p_new_role TEXT)
CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  p_target_username TEXT,
  p_new_role TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_role public.user_role;
  v_clean_username TEXT := TRIM(COALESCE(p_target_username, ''));
  v_clean_role TEXT := LOWER(TRIM(COALESCE(p_new_role, '')));
  v_target RECORD;
BEGIN
  IF v_clean_username = '' THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Nombre de usuario objetivo requerido.');
  END IF;

  IF v_clean_role NOT IN ('superadmin', 'representante', 'jugador') THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', 'Rol inválido. Valores permitidos: superadmin, representante, jugador.'
    );
  END IF;

  -- Allow service_role (no auth.uid) or authenticated superadmin callers
  IF v_caller_id IS NOT NULL THEN
    SELECT p.role INTO v_caller_role
    FROM public.profiles p
    WHERE p.id = v_caller_id;

    IF v_caller_role IS DISTINCT FROM 'superadmin'::public.user_role THEN
      RETURN jsonb_build_object(
        'success', FALSE,
        'error', 'Permisos insuficientes. Se requiere rol superadmin.'
      );
    END IF;
  END IF;

  UPDATE public.profiles
  SET role = v_clean_role::public.user_role
  WHERE LOWER(username) = LOWER(v_clean_username)
  RETURNING id, username, role INTO v_target;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Usuario objetivo no encontrado.');
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'user_id', v_target.id,
    'username', v_target.username,
    'role', v_target.role::TEXT
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.check_account_availability(TEXT, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_login_identifier(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refresh_verification_code(TEXT, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_account_code(TEXT, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(TEXT, TEXT) TO authenticated, service_role;
