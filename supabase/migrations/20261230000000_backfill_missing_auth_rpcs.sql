-- Backfill missing legacy auth & role RPCs so supabase/migrations/ contains
-- every RPC invoked by @legacyx/server and @legacyx/client.
--
-- Exact definitions captured from live production pg_proc (project jeopwutoxmaagxlebpsl).
-- Note: Two other historically backfilled RPCs are already defined in earlier
-- migrations and are intentionally not overwritten here:
--   - public.report_ranked_match  -> 20261215190000_phase3_seasons_channels_hardening.sql
--   - public.get_player_rank_summary -> 20261228120000_restrict_profiles_rls_hide_otp.sql
--                                       & 20261229130100_index_leaderboard_rpcs.sql

-- 1. check_account_availability(p_username text, p_email text)
CREATE OR REPLACE FUNCTION public.check_account_availability(p_username text, p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_username_taken BOOLEAN;
  v_email_taken BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE LOWER(username) = LOWER(TRIM(p_username))
  ) INTO v_username_taken;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE LOWER(email) = LOWER(TRIM(p_email))
  ) INTO v_email_taken;

  RETURN jsonb_build_object(
    'username_taken', v_username_taken,
    'email_taken', v_email_taken
  );
END;
$function$;

-- 2. resolve_login_identifier(p_identifier text)
CREATE OR REPLACE FUNCTION public.resolve_login_identifier(p_identifier text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_rec RECORD;
BEGIN
  SELECT id, username, display_name, email, role, is_verified
  INTO v_rec
  FROM public.profiles
  WHERE LOWER(username) = LOWER(TRIM(p_identifier))
     OR LOWER(email) = LOWER(TRIM(p_identifier))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'id', v_rec.id,
    'username', v_rec.username,
    'display_name', v_rec.display_name,
    'email', v_rec.email,
    'role', v_rec.role,
    'is_verified', v_rec.is_verified
  );
END;
$function$;

-- 3. refresh_verification_code(p_email text, p_new_code text)
CREATE OR REPLACE FUNCTION public.refresh_verification_code(p_email text, p_new_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF p_new_code IS NULL OR p_new_code !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Formato de código inválido.');
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE LOWER(email) = LOWER(TRIM(p_email))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cuenta no encontrada.');
  END IF;

  IF v_profile.is_verified THEN
    RETURN jsonb_build_object('success', false, 'error', 'Esta cuenta ya está verificada.');
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.profiles
  SET
    verification_code = p_new_code,
    code_expires_at = NOW() + INTERVAL '15 minutes'
  WHERE id = v_profile.id;

  UPDATE auth.users
  SET raw_user_meta_data = jsonb_set(
    COALESCE(raw_user_meta_data, '{}'::jsonb),
    '{verification_code}',
    to_jsonb(p_new_code)
  )
  WHERE id = v_profile.id;

  RETURN jsonb_build_object('success', true, 'expires_in_minutes', 15);
END;
$function$;

-- 4. verify_account_code(p_email text, p_code text)
CREATE OR REPLACE FUNCTION public.verify_account_code(p_email text, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF p_code IS NULL OR p_code !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Código inválido. Debe contener 6 dígitos numéricos.');
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE LOWER(email) = LOWER(TRIM(p_email))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'No se encontró una cuenta asociada a este correo.');
  END IF;

  IF v_profile.is_verified THEN
    INSERT INTO public.player_rankings (player_id, elo)
    VALUES (v_profile.id, 1000)
    ON CONFLICT (player_id) DO NOTHING;

    RETURN jsonb_build_object(
      'success', true,
      'already_verified', true,
      'user_id', v_profile.id,
      'username', v_profile.username,
      'display_name', v_profile.display_name,
      'role', v_profile.role
    );
  END IF;

  IF v_profile.verification_code IS NULL OR v_profile.verification_code <> p_code THEN
    RETURN jsonb_build_object('success', false, 'error', 'El código de verificación es incorrecto.');
  END IF;

  IF v_profile.code_expires_at IS NULL OR v_profile.code_expires_at < NOW() THEN
    RETURN jsonb_build_object('success', false, 'error', 'El código de verificación ha expirado (15 min). Solicita uno nuevo.');
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.profiles
  SET
    is_verified = TRUE,
    verification_code = NULL,
    code_expires_at = NULL
  WHERE id = v_profile.id;

  UPDATE auth.users
  SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
  WHERE id = v_profile.id;

  INSERT INTO public.player_rankings (player_id, elo)
  VALUES (v_profile.id, 1000)
  ON CONFLICT (player_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_profile.id,
    'username', v_profile.username,
    'display_name', v_profile.display_name,
    'email', v_profile.email,
    'role', v_profile.role,
    'elo', 1000
  );
END;
$function$;

-- 5. admin_set_user_role(p_target_username text, p_new_role public.user_role)
CREATE OR REPLACE FUNCTION public.admin_set_user_role(p_target_username text, p_new_role public.user_role)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller_id UUID;
  v_caller_role public.user_role;
  v_jwt_role TEXT;
  v_target_id UUID;
BEGIN
  v_jwt_role := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_caller_id := (select auth.uid());

  IF v_jwt_role <> 'service_role' THEN
    IF v_caller_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
    END IF;

    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id AND is_verified = TRUE;

    IF v_caller_role IS DISTINCT FROM 'superadmin'::public.user_role THEN
      RETURN jsonb_build_object('success', false, 'error', 'Solo superadmin puede asignar roles.');
    END IF;
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  UPDATE public.profiles
  SET role = p_new_role
  WHERE LOWER(username) = LOWER(TRIM(p_target_username))
  RETURNING id INTO v_target_id;

  IF v_target_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Usuario no encontrado.');
  END IF;

  RETURN jsonb_build_object('success', true, 'user_id', v_target_id, 'role', p_new_role);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.check_account_availability(text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_login_identifier(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.refresh_verification_code(text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_account_code(text, text) TO anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_role(text, public.user_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(text, public.user_role) TO authenticated, service_role;
