-- ========================================================
-- GENOMA SALES PIPELINE ENHANCEMENTS MIGRATION SCRIPT
-- ========================================================
-- Run this in your Supabase SQL Editor to enable weighted forecasts,
-- stage types (open/won/lost), close timestamps, lost reasons, and follow-ups.

-- 1. Enhance pipeline_stages with stage_type and probability (0-100)
ALTER TABLE public.pipeline_stages
  ADD COLUMN IF NOT EXISTS stage_type text NOT NULL DEFAULT 'open'
    CHECK (stage_type = ANY (ARRAY['open'::text, 'won'::text, 'lost'::text])),
  ADD COLUMN IF NOT EXISTS probability integer NOT NULL DEFAULT 0
    CHECK (probability >= 0 AND probability <= 100);

-- Backfill stage_type and sensible default probabilities for existing stages
UPDATE public.pipeline_stages
SET
  stage_type = CASE
    WHEN lower(name) IN ('won', 'closed won', 'closed-won') THEN 'won'
    WHEN lower(name) IN ('lost', 'closed lost', 'closed-lost') THEN 'lost'
    ELSE 'open'
  END,
  probability = CASE
    WHEN lower(name) IN ('won', 'closed won', 'closed-won') THEN 100
    WHEN lower(name) IN ('lost', 'closed lost', 'closed-lost') THEN 0
    WHEN probability = 0 THEN 25
    ELSE probability
  END;

-- 2. Enhance leads with closing, loss tracking, and follow-up columns
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS closed_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS lost_reason text,
  ADD COLUMN IF NOT EXISTS next_follow_up_date date,
  ADD COLUMN IF NOT EXISTS next_action text;

-- Backfill closed_at for already Won/Lost leads
UPDATE public.leads
SET closed_at = COALESCE(updated_at, created_at, now())
WHERE closed_at IS NULL
  AND lower(status) IN ('won', 'closed won', 'closed-won', 'lost', 'closed lost', 'closed-lost');

-- 3. Ensure deleting a lead cascades to its activity timeline
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'lead_activities_lead_id_fkey'
      AND table_name = 'lead_activities'
  ) THEN
    ALTER TABLE public.lead_activities DROP CONSTRAINT lead_activities_lead_id_fkey;
  END IF;

  ALTER TABLE public.lead_activities
    ADD CONSTRAINT lead_activities_lead_id_fkey
    FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;
END $$;
