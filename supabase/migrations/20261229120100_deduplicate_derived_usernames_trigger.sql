-- Deduplicate derived usernames in public.handle_new_auth_user() to prevent
-- 23505 unique_violation failures during OAuth and email signups.

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_id_hex TEXT;
  v_base_username TEXT;
  v_fallback_username VARCHAR(15);
  v_candidate TEXT;
  v_suffix TEXT;
  v_username VARCHAR(15);
  v_display_name VARCHAR(20);
  v_code VARCHAR(6);
  v_is_verified BOOLEAN;
  v_provider TEXT;
  v_attempt INTEGER := 0;
  v_max_attempts CONSTANT INTEGER := 20;
  v_constraint_name TEXT;
BEGIN
  v_provider := COALESCE(NEW.raw_app_meta_data->>'provider', 'email');
  v_id_hex := REPLACE(NEW.id::TEXT, '-', '');
  v_fallback_username := 'usr_' || SUBSTRING(v_id_hex FROM 1 FOR 11);

  v_base_username := LEFT(
    REGEXP_REPLACE(
      COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'username'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'preferred_username'), ''),
        SPLIT_PART(COALESCE(NEW.email, ''), '@', 1)
      ),
      '[^a-zA-Z0-9_]', '', 'g'
    ),
    15
  );

  -- Strip reserved guest prefix (matches check_no_guest_prefix: username NOT ILIKE 'inv_%')
  WHILE v_base_username ILIKE 'inv_%' LOOP
    v_base_username := SUBSTRING(v_base_username FROM 5);
  END LOOP;

  IF v_base_username IS NULL OR LENGTH(v_base_username) < 3 THEN
    v_base_username := 'usr_' || SUBSTRING(v_id_hex FROM 1 FOR 8);
  END IF;

  v_code := NULLIF(
    LEFT(
      REGEXP_REPLACE(COALESCE(NEW.raw_user_meta_data->>'verification_code', ''), '[^0-9]', '', 'g'),
      6
    ),
    ''
  );

  IF v_provider != 'email' OR NEW.email_confirmed_at IS NOT NULL THEN
    v_is_verified := TRUE;
    v_code := NULL;
  ELSE
    v_is_verified := FALSE;
  END IF;

  LOOP
    IF v_attempt = 0 THEN
      v_suffix := '';
      v_candidate := v_base_username;
    ELSIF v_attempt < v_max_attempts THEN
      IF v_attempt <= 9 THEN
        v_suffix := '_' || v_attempt::TEXT;
      ELSIF v_attempt <= 14 THEN
        v_suffix := '_' || SUBSTRING(v_id_hex FROM ((v_attempt - 10) * 4 + 1) FOR 4);
      ELSE
        v_suffix := '_' || SUBSTRING(MD5(v_id_hex || ':' || v_attempt::TEXT) FROM 1 FOR 4);
      END IF;
      v_candidate := LEFT(v_base_username, 15 - LENGTH(v_suffix)) || v_suffix;
    ELSE
      v_suffix := '';
      v_candidate := v_fallback_username;
    END IF;

    -- Guard against check_no_guest_prefix (e.g. base 'inv' + suffix '_1' -> 'inv_1') and < 3 chars
    IF v_candidate ILIKE 'inv_%' OR LENGTH(v_candidate) < 3 THEN
      IF v_suffix <> '' THEN
        v_candidate := LEFT('u_' || v_base_username, 15 - LENGTH(v_suffix)) || v_suffix;
      END IF;
      IF v_candidate ILIKE 'inv_%' OR LENGTH(v_candidate) < 3 THEN
        v_candidate := v_fallback_username;
      END IF;
    END IF;

    -- Pre-check case-insensitive uniqueness via idx_profiles_username_lower
    IF v_attempt < v_max_attempts AND EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE LOWER(p.username) = LOWER(v_candidate)
         AND p.id <> NEW.id
    ) THEN
      v_attempt := v_attempt + 1;
      CONTINUE;
    END IF;

    v_username := LEFT(v_candidate, 15);

    v_display_name := LEFT(
      COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
        v_username
      ),
      20
    );

    BEGIN
      INSERT INTO public.profiles (
        id,
        username,
        display_name,
        email,
        role,
        is_verified,
        verification_code,
        code_expires_at
      ) VALUES (
        NEW.id,
        v_username,
        v_display_name,
        LOWER(NEW.email),
        'jugador'::public.user_role,
        v_is_verified,
        v_code,
        CASE WHEN v_code IS NOT NULL THEN NOW() + INTERVAL '15 minutes' ELSE NULL END
      )
      ON CONFLICT (id) DO UPDATE
      SET
        username = CASE
          WHEN public.profiles.username ILIKE 'usr\_%' ESCAPE '\'
            AND EXCLUDED.username NOT ILIKE 'usr\_%' ESCAPE '\'
          THEN EXCLUDED.username
          ELSE public.profiles.username
        END,
        display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), public.profiles.display_name),
        is_verified = public.profiles.is_verified OR EXCLUDED.is_verified,
        verification_code = COALESCE(EXCLUDED.verification_code, public.profiles.verification_code),
        code_expires_at = COALESCE(EXCLUDED.code_expires_at, public.profiles.code_expires_at);

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint_name = CONSTRAINT_NAME;
        IF v_constraint_name IS NULL
           OR (v_constraint_name <> 'profiles_username_key' AND v_constraint_name NOT ILIKE '%username%')
        THEN
          RAISE;
        END IF;

        IF v_attempt >= v_max_attempts THEN
          RAISE;
        END IF;

        v_attempt := v_attempt + 1;
    END;
  END LOOP;

  IF v_is_verified THEN
    INSERT INTO public.player_rankings (player_id, elo)
    VALUES (NEW.id, 1000)
    ON CONFLICT (player_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;
