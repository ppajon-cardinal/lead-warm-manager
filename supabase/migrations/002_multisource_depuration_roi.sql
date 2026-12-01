-- ==============================================================================
-- MIGRACIÓN 002: Multi-Origen, Trazabilidad ROI, Depuración MX/Relevancia & Supresión
-- Compatible con Coolify + Supabase (PostgreSQL)
-- ==============================================================================

-- 1. TABLA: FUENTES DE LEADS (Multi-origen + Costo para cálculo de ROI)
CREATE TABLE IF NOT EXISTS lead_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    annual_cost_usd NUMERIC(10, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER set_lead_sources_updated_at
BEFORE UPDATE ON lead_sources
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Semilla de fuentes iniciales (extensible desde la app)
INSERT INTO lead_sources (slug, name, description, annual_cost_usd) VALUES
    ('mailerfind', 'Mailerfind (Instagram)', 'Extracción de contactos y perfiles B2B desde Instagram vía Mailerfind', 140.00),
    ('manual', 'Carga Manual', 'Contactos agregados manualmente por el equipo comercial', 0.00),
    ('feria', 'Ferias y Eventos', 'Contactos recopilados en ferias internacionales de turismo (WTM, FITUR, ITB, LATA)', 0.00),
    ('linkedin', 'LinkedIn', 'Prospección directa desde LinkedIn / Sales Navigator', 0.00),
    ('web', 'Web / Formularios', 'Leads entrantes desde sitio web o landing pages', 0.00),
    ('referido', 'Referidos / Partners', 'Recomendaciones de agencias aliadas o clientes', 0.00)
ON CONFLICT (slug) DO NOTHING;

-- 2. TABLA: LOTES DE IMPORTACIÓN (Trazabilidad por archivo / campaña)
CREATE TABLE IF NOT EXISTS import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id UUID REFERENCES lead_sources(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    filename TEXT,
    total_rows INT NOT NULL DEFAULT 0,
    valid_rows INT NOT NULL DEFAULT 0,
    mx_valid_rows INT NOT NULL DEFAULT 0,
    mx_invalid_rows INT NOT NULL DEFAULT 0,
    suppressed_rows INT NOT NULL DEFAULT 0,
    duplicate_rows INT NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_import_batches_source_id ON import_batches(source_id);

-- 3. TABLA: LISTA DE SUPRESIÓN / BLACKLIST GLOBAL
-- Impide volver a importar o enviar correos a rebotes, bajas o competencia descartada
CREATE TABLE IF NOT EXISTS suppression_list (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    reason TEXT NOT NULL CHECK (reason IN ('bounced', 'unsubscribed', 'complained', 'manual_block', 'invalid_mx', 'competitor')),
    source_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_suppression_list_email ON suppression_list(email);

-- 4. EXTENDER TABLA LEADS (Campos multi-origen, depuración, relevancia y puente Brevo)
ALTER TABLE leads
    ADD COLUMN IF NOT EXISTS source_id UUID REFERENCES lead_sources(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS import_batch_id UUID REFERENCES import_batches(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS phone TEXT,
    ADD COLUMN IF NOT EXISTS instagram_handle TEXT,
    ADD COLUMN IF NOT EXISTS validation_status TEXT NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS relevance_tier TEXT NOT NULL DEFAULT 'unscored',
    ADD COLUMN IF NOT EXISTS relevance_reason TEXT,
    ADD COLUMN IF NOT EXISTS brevo_contact_id TEXT,
    ADD COLUMN IF NOT EXISTS brevo_synced_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS unsubscribed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Normalizar estados heredados si existieran antes de aplicar CHECK constraint
UPDATE leads SET status = 'in_sequence' WHERE status IN ('contacted', 'in_cadence');
UPDATE leads SET status = 'replied' WHERE status = 'qualified';
UPDATE leads SET status = 'added_to_master' WHERE status = 'won';
UPDATE leads SET status = 'unresponsive' WHERE status = 'lost';

-- Asegurar constraints consistentes entre Postgres y TypeScript
DO $$
BEGIN
    ALTER TABLE leads DROP CONSTRAINT IF EXISTS chk_leads_status;
    ALTER TABLE leads ADD CONSTRAINT chk_leads_status
        CHECK (status IN ('new', 'in_sequence', 'replied', 'assigned_to_sales', 'added_to_master', 'unresponsive', 'bounced', 'unsubscribed'));

    ALTER TABLE leads DROP CONSTRAINT IF EXISTS chk_leads_validation_status;
    ALTER TABLE leads ADD CONSTRAINT chk_leads_validation_status
        CHECK (validation_status IN ('pending', 'valid_mx', 'invalid_mx', 'role_blocked', 'suppressed'));

    ALTER TABLE leads DROP CONSTRAINT IF EXISTS chk_leads_relevance_tier;
    ALTER TABLE leads ADD CONSTRAINT chk_leads_relevance_tier
        CHECK (relevance_tier IN ('high', 'medium', 'low', 'competitor', 'unscored'));
END $$;

CREATE INDEX IF NOT EXISTS idx_leads_source_id ON leads(source_id);
CREATE INDEX IF NOT EXISTS idx_leads_import_batch_id ON leads(import_batch_id);
CREATE INDEX IF NOT EXISTS idx_leads_validation_status ON leads(validation_status);
CREATE INDEX IF NOT EXISTS idx_leads_relevance_tier ON leads(relevance_tier);
CREATE INDEX IF NOT EXISTS idx_leads_brevo_contact_id ON leads(brevo_contact_id);

-- 5. RLS PARA LAS NUEVAS TABLAS
ALTER TABLE lead_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppression_list ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    EXECUTE 'CREATE POLICY "Allow public read-write for lead_sources" ON lead_sources FOR ALL USING (true) WITH CHECK (true)';
    EXECUTE 'CREATE POLICY "Allow public read-write for import_batches" ON import_batches FOR ALL USING (true) WITH CHECK (true)';
    EXECUTE 'CREATE POLICY "Allow public read-write for suppression_list" ON suppression_list FOR ALL USING (true) WITH CHECK (true)';
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
