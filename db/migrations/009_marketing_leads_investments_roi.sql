-- ==============================================================================
-- MIGRACIÓN 009: Leads Comerciales, Inversiones USD, Seguimiento Odoo & ROI
-- ==============================================================================

-- 1. TABLA: LEADS DERIVADOS A COMERCIAL (Hito formal de Marketing)
CREATE TABLE IF NOT EXISTS marketing_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
    source_id UUID REFERENCES lead_sources(id) ON DELETE SET NULL,
    import_batch_id UUID REFERENCES import_batches(id) ON DELETE SET NULL,
    contact_name TEXT NOT NULL,
    contact_email TEXT,
    company_name TEXT,
    country TEXT,
    channel TEXT NOT NULL DEFAULT 'email_reply'
        CHECK (channel IN ('email_reply', 'whatsapp', 'fair_event', 'linkedin', 'web', 'manual')),
    delivered_to_email TEXT,
    delivered_by TEXT,
    delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    handoff_note TEXT,
    commercial_stage TEXT NOT NULL DEFAULT 'delivered'
        CHECK (commercial_stage IN ('delivered', 'contacted', 'quoted', 'won', 'lost', 'disqualified')),
    quoted_amount_usd NUMERIC(12, 2),
    won_amount_usd NUMERIC(12, 2),
    won_at TIMESTAMPTZ,
    stage_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    stage_updated_by TEXT,
    odoo_reference TEXT,
    lost_reason TEXT,
    sales_feedback_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Evitar duplicar el conteo si se reenvía otro mensaje del mismo contacto
CREATE UNIQUE INDEX IF NOT EXISTS uq_marketing_leads_lead_id
    ON marketing_leads(lead_id)
    WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_marketing_leads_source_id ON marketing_leads(source_id);
CREATE INDEX IF NOT EXISTS idx_marketing_leads_stage ON marketing_leads(commercial_stage);
CREATE INDEX IF NOT EXISTS idx_marketing_leads_delivered_at ON marketing_leads(delivered_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketing_leads_sales_email ON marketing_leads(delivered_to_email);

DROP TRIGGER IF EXISTS set_marketing_leads_updated_at ON marketing_leads;
CREATE TRIGGER set_marketing_leads_updated_at
BEFORE UPDATE ON marketing_leads
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. TABLA: INVERSIONES DE MARKETING EN USD
CREATE TABLE IF NOT EXISTS marketing_investments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    incurred_date DATE NOT NULL DEFAULT CURRENT_DATE,
    source_id UUID REFERENCES lead_sources(id) ON DELETE SET NULL,
    category TEXT NOT NULL DEFAULT 'herramienta'
        CHECK (category IN ('herramienta', 'pauta_ads', 'feria_evento', 'contenido_agencia', 'infraestructura', 'otro')),
    concept TEXT NOT NULL,
    amount_usd NUMERIC(12, 2) NOT NULL CHECK (amount_usd >= 0),
    notes TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_marketing_investments_date ON marketing_investments(incurred_date DESC);
CREATE INDEX IF NOT EXISTS idx_marketing_investments_source_id ON marketing_investments(source_id);

DROP TRIGGER IF EXISTS set_marketing_investments_updated_at ON marketing_investments;
CREATE TRIGGER set_marketing_investments_updated_at
BEFORE UPDATE ON marketing_investments
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 3. BACKFILL INICIAL DESDE DERIVACIONES PREVIAS Y COSTOS DE FUENTES
INSERT INTO marketing_leads (
    lead_id,
    source_id,
    import_batch_id,
    contact_name,
    contact_email,
    company_name,
    country,
    channel,
    delivered_to_email,
    delivered_by,
    delivered_at,
    handoff_note,
    commercial_stage
)
SELECT
    l.id,
    l.source_id,
    l.import_batch_id,
    COALESCE(NULLIF(TRIM(CONCAT_WS(' ', l.first_name, l.last_name)), ''), l.email),
    l.email,
    c.name,
    c.country,
    'email_reply',
    lr_latest.forwarded_to,
    lr_latest.forwarded_by,
    COALESCE(lr_latest.forwarded_at, l.updated_at, now()),
    lr_latest.handoff_note,
    'delivered'
FROM leads l
LEFT JOIN companies c ON c.id = l.company_id
LEFT JOIN LATERAL (
    SELECT forwarded_to, forwarded_by, forwarded_at, handoff_note
    FROM lead_replies
    WHERE lead_id = l.id AND forwarded_at IS NOT NULL
    ORDER BY forwarded_at DESC
    LIMIT 1
) lr_latest ON true
WHERE l.status = 'assigned_to_sales' OR lr_latest.forwarded_at IS NOT NULL
ON CONFLICT (lead_id) WHERE lead_id IS NOT NULL DO NOTHING;

-- Migrar costos anuales existentes (> 0) de lead_sources a marketing_investments solo si aún no hay registros
INSERT INTO marketing_investments (incurred_date, source_id, category, concept, amount_usd, notes, created_by)
SELECT
    COALESCE(created_at::date, CURRENT_DATE),
    id,
    'herramienta',
    'Inversión base registrada: ' || name,
    annual_cost_usd,
    'Migrado automáticamente desde la configuración inicial de fuentes',
    'system'
FROM lead_sources
WHERE annual_cost_usd > 0
  AND NOT EXISTS (SELECT 1 FROM marketing_investments);
