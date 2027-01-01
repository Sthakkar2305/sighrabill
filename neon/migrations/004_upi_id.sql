-- ============================================================================
-- Migration 004: Optional Shop UPI ID for Direct Tap-to-Pay Links
-- ============================================================================
ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS upi_id TEXT
  CHECK (upi_id IS NULL OR char_length(btrim(upi_id)) BETWEEN 3 AND 100);
