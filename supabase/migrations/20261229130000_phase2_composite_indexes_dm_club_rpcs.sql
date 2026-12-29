-- ============================================================================
-- Phase 2 Composite Indexes & Aligned DM / Club Leaderboard RPCs
-- 1. Four targeted composite B-tree indexes for friendships, club_invites,
--    club_announcements, and clubs leaderboard/directory queries
-- 2. Authenticated public.get_direct_messages RPC leveraging existing
--    idx_direct_messages_pair_created
-- 3. Top-N bounded public.get_club_leaderboard RPC counting club_members
--    only for the top clubs via club_members_pkey (club_id, user_id)
-- ============================================================================

-- 1. Composite B-tree indexes (idempotent)
CREATE INDEX IF NOT EXISTS idx_friendships_requester_status
  ON public.friendships (requester_id, status);

CREATE INDEX IF NOT EXISTS idx_club_invites_invitee_status
  ON public.club_invites (invitee_id, status);

CREATE INDEX IF NOT EXISTS idx_club_announcements_club_created
  ON public.club_announcements (club_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_clubs_leaderboard_sort
  ON public.clubs (club_elo DESC, wins DESC, created_at ASC);

-- 2. Authenticated direct message history RPC using idx_direct_messages_pair_created
CREATE OR REPLACE FUNCTION public.get_direct_messages(
  p_peer_user_id UUID,
  p_limit INTEGER DEFAULT 80
)
RETURNS TABLE (
  id UUID,
  sender_id UUID,
  receiver_id UUID,
  content TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid UUID := (select auth.uid());
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 80), 1), 100);
BEGIN
  IF v_uid IS NULL OR p_peer_user_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    dm.id,
    dm.sender_id,
    dm.receiver_id,
    dm.content,
    dm.read_at,
    dm.created_at
  FROM public.direct_messages dm
  WHERE LEAST(dm.sender_id, dm.receiver_id) = LEAST(v_uid, p_peer_user_id)
    AND GREATEST(dm.sender_id, dm.receiver_id) = GREATEST(v_uid, p_peer_user_id)
  ORDER BY dm.created_at DESC
  LIMIT v_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_direct_messages(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_direct_messages(uuid, integer) TO authenticated;

-- 3. Bounded top-N club leaderboard RPC
CREATE OR REPLACE FUNCTION public.get_club_leaderboard(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
  club_id UUID,
  name VARCHAR(24),
  acronym VARCHAR(4),
  crest_id TEXT,
  primary_color TEXT,
  accent_color TEXT,
  club_elo INTEGER,
  matches_played INTEGER,
  wins INTEGER,
  member_count BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH top_clubs AS (
    SELECT
      c.id,
      c.name,
      c.acronym,
      c.crest_id,
      c.primary_color,
      c.accent_color,
      c.club_elo,
      c.matches_played,
      c.wins,
      c.created_at
    FROM public.clubs c
    ORDER BY c.club_elo DESC, c.wins DESC, c.created_at ASC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100)
  )
  SELECT
    tc.id AS club_id,
    tc.name,
    tc.acronym,
    tc.crest_id,
    tc.primary_color,
    tc.accent_color,
    tc.club_elo,
    tc.matches_played,
    tc.wins,
    (
      SELECT COUNT(*)
      FROM public.club_members cm
      WHERE cm.club_id = tc.id
    )::BIGINT AS member_count
  FROM top_clubs tc
  ORDER BY tc.club_elo DESC, tc.wins DESC, tc.created_at ASC;
$function$;

GRANT EXECUTE ON FUNCTION public.get_club_leaderboard(integer) TO anon, authenticated;
