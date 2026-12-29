-- LegacyX-GO Local Development Seed (Idempotent)
-- Aligned with supabase/migrations/ for local `supabase db reset` and `supabase start`.

-- 1. Ensure storage buckets exist
INSERT INTO storage.buckets (id, name, public)
VALUES ('replays', 'replays', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Ensure active local preseason exists
INSERT INTO public.seasons (id, code, name, is_active, started_at, ended_at)
VALUES ('preseason', 'preseason', 'PRE-TEMPORADA', TRUE, NOW(), NULL)
ON CONFLICT (id) DO NOTHING;

-- 3. Seed deterministic local development users, profiles, and rankings
DO $$
DECLARE
  v_admin_id UUID := '00000000-0000-4000-8000-000000000001';
  v_player_id UUID := '00000000-0000-4000-8000-000000000002';
  v_password_hash TEXT;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    v_password_hash := extensions.crypt('LegacyXLocal123!', extensions.gen_salt('bf'));

    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token
    )
    VALUES
      (
        '00000000-0000-0000-0000-000000000000',
        v_admin_id,
        'authenticated',
        'authenticated',
        'admin@legacyx.local',
        v_password_hash,
        NOW(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{"username":"dev_admin","display_name":"Dev Admin"}'::jsonb,
        NOW(),
        NOW(),
        '',
        '',
        '',
        ''
      ),
      (
        '00000000-0000-0000-0000-000000000000',
        v_player_id,
        'authenticated',
        'authenticated',
        'player@legacyx.local',
        v_password_hash,
        NOW(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{"username":"dev_player","display_name":"Dev Player"}'::jsonb,
        NOW(),
        NOW(),
        '',
        '',
        '',
        ''
      )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profiles (
      id,
      username,
      display_name,
      email,
      role,
      is_verified
    )
    VALUES
      (
        v_admin_id,
        'dev_admin',
        'Dev Admin',
        'admin@legacyx.local',
        'superadmin'::public.user_role,
        TRUE
      ),
      (
        v_player_id,
        'dev_player',
        'Dev Player',
        'player@legacyx.local',
        'jugador'::public.user_role,
        TRUE
      )
    ON CONFLICT (id) DO UPDATE
    SET
      role = EXCLUDED.role,
      is_verified = TRUE;

    INSERT INTO public.player_rankings (player_id, elo)
    VALUES
      (v_admin_id, 1200),
      (v_player_id, 1000)
    ON CONFLICT (player_id) DO NOTHING;

    INSERT INTO public.player_season_rankings (season_id, player_id, elo)
    VALUES
      ('preseason', v_admin_id, 1200),
      ('preseason', v_player_id, 1000)
    ON CONFLICT (season_id, player_id) DO NOTHING;
  END IF;
END $$;
