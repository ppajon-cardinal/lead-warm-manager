-- ==============================================================================
-- MIGRACIÓN 003: Tracking de Entregabilidad, Respuestas Entrantes & Circuit Breaker
-- ==============================================================================

-- 1. EXTENDER OUTREACH_LOGS con timestamps de eventos de Resend
ALTER TABLE outreach_logs
    ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS opened_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS clicked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS bounced_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS complained_at TIMESTAMPTZ;

-- 2. EXTENDER DOMAIN_WARMUP_SETTINGS con circuit breaker de rebotes y ventana horaria
ALTER TABLE domain_warmup_settings
    ADD COLUMN IF NOT EXISTS max_bounce_rate_pct NUMERIC(4, 2) NOT NULL DEFAULT 3.00,
    ADD COLUMN IF NOT EXISTS send_window_start_hour INT NOT NULL DEFAULT 8,
    ADD COLUMN IF NOT EXISTS send_window_end_hour INT NOT NULL DEFAULT 19,
    ADD COLUMN IF NOT EXISTS reply_to_email TEXT;

-- 3. TABLA: RESPUESTAS ENTRANTES (Detectadas vía Cloudflare Email Worker / Resend Inbound)
CREATE TABLE IF NOT EXISTS lead_replies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    from_email TEXT NOT NULL,
    subject TEXT,
    body_text TEXT,
    provider TEXT NOT NULL DEFAULT 'webhook',
    received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_replies_lead_id ON lead_replies(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_replies_received_at ON lead_replies(received_at DESC);

ALTER TABLE lead_replies ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    EXECUTE 'CREATE POLICY "Allow public read-write for lead_replies" ON lead_replies FOR ALL USING (true) WITH CHECK (true)';
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
