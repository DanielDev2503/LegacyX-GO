-- ============================================================================
-- Separate public.user_blocks table with strict RLS and locked club departures
-- 1. Dedicated directed public.user_blocks table keyed by (blocker_id, blocked_id)
-- 2. Idempotent backfill of status = 'blocked' rows from public.friendships + cleanup
-- 3. Strict RLS on public.user_blocks (blocker-only SELECT and DELETE)
-- 4. Updated block_user, unblock_user, send_friend_request, send_direct_message RPCs
-- 5. Row-locked leave_or_kick_club_member RPC + peer-captain kick prevention
-- 6. Hardened public.club_members DELETE RLS policy
-- ============================================================================

-- 1. Dedicated directed user_blocks table
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT chk_user_blocks_distinct CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked_lookup
  ON public.user_blocks (blocked_id, blocker_id);

-- 2. Idempotently backfill existing blocked rows from public.friendships before deleting them
INSERT INTO public.user_blocks (blocker_id, blocked_id, created_at)
SELECT
  requester_id,
  addressee_id,
  COALESCE(updated_at, created_at, NOW())
FROM public.friendships
WHERE status = 'blocked'
  AND requester_id <> addressee_id
ON CONFLICT (blocker_id, blocked_id) DO NOTHING;

DELETE FROM public.friendships
WHERE status = 'blocked';

-- 3. Strict Row Level Security and privileges on public.user_blocks
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_blocks FROM PUBLIC, anon;
GRANT SELECT, DELETE ON TABLE public.user_blocks TO authenticated;

DROP POLICY IF EXISTS "Blockers read own blocks" ON public.user_blocks;
CREATE POLICY "Blockers read own blocks"
  ON public.user_blocks
  FOR SELECT
  TO authenticated
  USING (blocker_id = (select auth.uid()));

DROP POLICY IF EXISTS "Blockers delete own blocks" ON public.user_blocks;
CREATE POLICY "Blockers delete own blocks"
  ON public.user_blocks
  FOR DELETE
  TO authenticated
  USING (blocker_id = (select auth.uid()));

-- 4. Social RPCs backed by public.user_blocks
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

  DELETE FROM public.friendships
  WHERE status IN ('pending', 'accepted')
    AND LEAST(requester_id, addressee_id) = LEAST(v_uid, p_target_user_id)
    AND GREATEST(requester_id, addressee_id) = GREATEST(v_uid, p_target_user_id);

  INSERT INTO public.user_blocks (blocker_id, blocked_id)
  VALUES (v_uid, p_target_user_id)
  ON CONFLICT (blocker_id, blocked_id) DO NOTHING;

  RETURN jsonb_build_object('success', true, 'status', 'blocked');
END;
$function$;

CREATE OR REPLACE FUNCTION public.unblock_user(p_target_user_id UUID)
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

  DELETE FROM public.user_blocks
  WHERE blocker_id = v_uid
    AND blocked_id = p_target_user_id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.send_friend_request(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_existing RECORD;
  v_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Usuario objetivo inválido.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND is_verified = TRUE AND username NOT ILIKE 'inv\_%' ESCAPE '\'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden añadir amigos.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_target_user_id AND is_verified = TRUE AND username NOT ILIKE 'inv\_%' ESCAPE '\'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'El jugador objetivo no admite solicitudes.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE (blocker_id = v_uid AND blocked_id = p_target_user_id)
       OR (blocker_id = p_target_user_id AND blocked_id = v_uid)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'No es posible enviar solicitud a este usuario.');
  END IF;

  SELECT * INTO v_existing
  FROM public.friendships
  WHERE LEAST(requester_id, addressee_id) = LEAST(v_uid, p_target_user_id)
    AND GREATEST(requester_id, addressee_id) = GREATEST(v_uid, p_target_user_id)
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.status = 'blocked' THEN
      RETURN jsonb_build_object('success', false, 'error', 'No es posible enviar solicitud a este usuario.');
    END IF;
    IF v_existing.status = 'accepted' THEN
      RETURN jsonb_build_object('success', false, 'error', 'Ya son amigos.');
    END IF;
    IF v_existing.status = 'pending' AND v_existing.addressee_id = v_uid THEN
      UPDATE public.friendships SET status = 'accepted', updated_at = NOW() WHERE id = v_existing.id;
      RETURN jsonb_build_object('success', true, 'status', 'accepted', 'friendship_id', v_existing.id);
    END IF;
    RETURN jsonb_build_object('success', true, 'status', 'pending', 'friendship_id', v_existing.id);
  END IF;

  INSERT INTO public.friendships (requester_id, addressee_id, status)
  VALUES (v_uid, p_target_user_id, 'pending')
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('success', true, 'status', 'pending', 'friendship_id', v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.send_direct_message(p_receiver_id UUID, p_content TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_clean TEXT := TRIM(COALESCE(p_content, ''));
  v_rec RECORD;
  v_are_friends BOOLEAN := FALSE;
  v_msg_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND is_verified = TRUE AND username NOT ILIKE 'inv\_%' ESCAPE '\'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo cuentas verificadas pueden enviar mensajes privados.');
  END IF;
  IF p_receiver_id IS NULL OR p_receiver_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Destinatario inválido.');
  END IF;
  IF length(v_clean) < 1 OR length(v_clean) > 400 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Mensaje debe tener entre 1 y 400 caracteres.');
  END IF;

  SELECT id, allow_dm_from, is_verified, username INTO v_rec
  FROM public.profiles WHERE id = p_receiver_id;

  IF NOT FOUND OR NOT COALESCE(v_rec.is_verified, FALSE) OR v_rec.username ILIKE 'inv\_%' ESCAPE '\' THEN
    RETURN jsonb_build_object('success', false, 'error', 'El destinatario no admite mensajes privados.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE (blocker_id = v_uid AND blocked_id = p_receiver_id)
       OR (blocker_id = p_receiver_id AND blocked_id = v_uid)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'No puedes enviar mensajes privados a este usuario.');
  END IF;

  IF v_rec.allow_dm_from = 'none' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este jugador tiene desactivados los mensajes privados.');
  END IF;

  IF v_rec.allow_dm_from = 'friends' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.friendships
      WHERE status = 'accepted'
        AND LEAST(requester_id, addressee_id) = LEAST(v_uid, p_receiver_id)
        AND GREATEST(requester_id, addressee_id) = GREATEST(v_uid, p_receiver_id)
    ) INTO v_are_friends;
    IF NOT v_are_friends THEN
      RETURN jsonb_build_object('success', false, 'error', 'Este jugador solo recibe mensajes privados de amigos.');
    END IF;
  END IF;

  INSERT INTO public.direct_messages (sender_id, receiver_id, content)
  VALUES (v_uid, p_receiver_id, v_clean)
  RETURNING id INTO v_msg_id;

  RETURN jsonb_build_object('success', true, 'id', v_msg_id);
END;
$function$;

-- 5. Row-locked club departure & kick RPC with captain hierarchy enforcement
CREATE OR REPLACE FUNCTION public.leave_or_kick_club_member(p_target_user_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_club_id UUID;
  v_actor RECORD;
  v_target UUID := COALESCE(p_target_user_id, v_uid);
  v_target_member RECORD;
  v_next_owner UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No autenticado.');
  END IF;

  SELECT club_id INTO v_club_id
  FROM public.club_members
  WHERE user_id = v_uid;

  IF NOT FOUND OR v_club_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No perteneces a ningún club.');
  END IF;

  -- Lock parent club row first so all concurrent departures/kicks serialize cleanly
  SELECT id INTO v_club_id
  FROM public.clubs
  WHERE id = v_club_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'No perteneces a ningún club.');
  END IF;

  -- Re-read and lock actor membership row after acquiring club lock
  SELECT * INTO v_actor
  FROM public.club_members
  WHERE club_id = v_club_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'No perteneces a ningún club.');
  END IF;

  IF v_target <> v_uid AND v_actor.role NOT IN ('president', 'captain') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Sin permisos para expulsar miembros.');
  END IF;

  IF v_target = v_uid THEN
    v_target_member := v_actor;
  ELSE
    SELECT * INTO v_target_member
    FROM public.club_members
    WHERE club_id = v_club_id AND user_id = v_target
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'Miembro no encontrado en tu club.');
    END IF;
  END IF;

  IF v_target <> v_uid THEN
    IF v_target_member.role = 'president' THEN
      RETURN jsonb_build_object('success', false, 'error', 'El Presidente no puede ser expulsado.');
    END IF;
    IF v_actor.role = 'captain' AND v_target_member.role <> 'member' THEN
      RETURN jsonb_build_object('success', false, 'error', 'Los Capitanes solo pueden expulsar a miembros regulares.');
    END IF;
  END IF;

  DELETE FROM public.club_members
  WHERE club_id = v_club_id AND user_id = v_target;

  IF v_target_member.role = 'president' THEN
    SELECT user_id INTO v_next_owner
    FROM public.club_members
    WHERE club_id = v_club_id
    ORDER BY CASE WHEN role = 'captain' THEN 0 ELSE 1 END, joined_at ASC
    LIMIT 1
    FOR UPDATE;

    IF v_next_owner IS NULL THEN
      DELETE FROM public.clubs WHERE id = v_club_id;
    ELSE
      UPDATE public.club_members
      SET role = 'president'
      WHERE club_id = v_club_id AND user_id = v_next_owner;

      UPDATE public.clubs
      SET president_id = v_next_owner
      WHERE id = v_club_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

-- 6. Hardened public.club_members DELETE RLS policy
DROP POLICY IF EXISTS "Members leave club self or leadership kicks" ON public.club_members;
CREATE POLICY "Members leave club self or leadership kicks"
  ON public.club_members FOR DELETE TO authenticated
  USING (
    (user_id = (select auth.uid()) AND role <> 'president')
    OR (
      role IN ('captain', 'member')
      AND EXISTS (
        SELECT 1 FROM public.club_members cm
        WHERE cm.club_id = club_members.club_id
          AND cm.user_id = (select auth.uid())
          AND cm.role = 'president'
      )
    )
    OR (
      role = 'member'
      AND EXISTS (
        SELECT 1 FROM public.club_members cm
        WHERE cm.club_id = club_members.club_id
          AND cm.user_id = (select auth.uid())
          AND cm.role = 'captain'
      )
    )
  );

-- 7. Explicit RPC EXECUTE grants
REVOKE ALL ON FUNCTION public.block_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_user(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.unblock_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unblock_user(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.send_friend_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_friend_request(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.send_direct_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_direct_message(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.leave_or_kick_club_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_or_kick_club_member(uuid) TO authenticated;
