-- Opt-in public sharing for cloud replays (/replay/:id)
ALTER TABLE public.user_replays
ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_user_replays_public_id
  ON public.user_replays (id)
  WHERE is_public = TRUE;
