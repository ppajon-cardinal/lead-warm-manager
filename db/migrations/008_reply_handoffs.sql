-- ==============================================================================
-- MIGRACIÓN 008: Bandeja de Respuestas y Reenvío / Derivación a Comercial
-- ==============================================================================

ALTER TABLE lead_replies
    ADD COLUMN IF NOT EXISTS forwarded_to TEXT,
    ADD COLUMN IF NOT EXISTS forwarded_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS forwarded_by TEXT,
    ADD COLUMN IF NOT EXISTS handoff_note TEXT;

ALTER TABLE domain_warmup_settings
    ADD COLUMN IF NOT EXISTS default_sales_email TEXT;
