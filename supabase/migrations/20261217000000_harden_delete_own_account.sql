-- Harden permanent self-service account deletion against Phase 1-2 foreign keys
-- Ensures ranked_matches.host_id allows NULL with ON DELETE SET NULL and transfers/removes owned clubs before deleting profiles/auth.users.

DO $$
DECLARE
  v_fk RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ranked_matches' AND column_name = 'host_id'
  ) THEN
    ALTER TABLE public.ranked_matches ALTER COLUMN host_id DROP NOT NULL;

    FOR v_fk IN
      SELECT tc.constraint_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name AND ccu.constraint_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
        AND tc.table_name = 'ranked_matches'
        AND kcu.column_name = 'host_id'
        AND ccu.table_schema = 'public'
        AND ccu.table_name = 'profiles'
    LOOP
      EXECUTE format('ALTER TABLE public.ranked_matches DROP CONSTRAINT IF EXISTS %I', v_fk.constraint_name);
    END LOOP;

    ALTER TABLE public.ranked_matches
      ADD CONSTRAINT ranked_matches_host_id_fkey
      FOREIGN KEY (host_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_club RECORD;
  v_next_member UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Debes iniciar sesión para eliminar tu cuenta.'
    );
  END IF;

  PERFORM set_config('app.bypass_profile_guard', 'on', true);

  -- Transfer presidency of owned clubs to the longest-standing captain/member, or remove empty clubs
  IF to_regclass('public.clubs') IS NOT NULL THEN
    FOR v_club IN
      SELECT id FROM public.clubs WHERE president_id = v_uid FOR UPDATE
    LOOP
      v_next_member := NULL;
      IF to_regclass('public.club_members') IS NOT NULL THEN
        SELECT user_id
        INTO v_next_member
        FROM public.club_members
        WHERE club_id = v_club.id
          AND user_id <> v_uid
        ORDER BY CASE WHEN role = 'captain' THEN 0 ELSE 1 END, joined_at ASC
        LIMIT 1;
      END IF;

      IF v_next_member IS NOT NULL THEN
        UPDATE public.clubs
        SET president_id = v_next_member
        WHERE id = v_club.id;

        UPDATE public.club_members
        SET role = 'president'
        WHERE club_id = v_club.id
          AND user_id = v_next_member;
      ELSE
        DELETE FROM public.clubs WHERE id = v_club.id;
      END IF;
    END LOOP;
  END IF;

  IF to_regclass('public.ranked_matches') IS NOT NULL THEN
    UPDATE public.ranked_matches SET host_id = NULL WHERE host_id = v_uid;
  END IF;

  DELETE FROM public.user_replays WHERE user_id = v_uid;
  DELETE FROM public.player_rankings WHERE player_id = v_uid;
  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;

  RETURN jsonb_build_object(
    'success', true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_own_account() FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
