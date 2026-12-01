-- ==============================================================================
-- SISTEMA DE PROSPECCIÓN B2B & CALENTAMIENTO PARA TURISMO RECEPTIVO
-- MIGRACIÓN 001: Esquema Relacional Inicial
-- ==============================================================================

-- 1. EXTENSIONES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Función de ayuda para actualizar timestamp 'updated_at'
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. TABLA: EMPRESAS / AGENCIAS CLIENTES POTENCIALES
CREATE TABLE IF NOT EXISTS companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    website TEXT,
    country TEXT, -- País de origen de la agencia (ej: United States, Germany, Brazil)
    company_type TEXT DEFAULT 'Travel Agency', -- 'Tour Operator', 'Travel Agency', 'Wholesaler', 'MICE', 'OTA'
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER set_companies_updated_at
BEFORE UPDATE ON companies
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 3. TABLA: BIBLIOTECA DE RECURSOS DE VALOR
CREATE TABLE IF NOT EXISTS resources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    resource_url TEXT NOT NULL,
    category TEXT NOT NULL, -- 'Aventura', 'Lujo', 'Gastronomía', 'Itinerarios', 'Corporativo'
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER set_resources_updated_at
BEFORE UPDATE ON resources
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 4. TABLA: LEADS (CONTACTOS B2B)
CREATE TABLE IF NOT EXISTS leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    first_name TEXT NOT NULL,
    last_name TEXT,
    email TEXT NOT NULL UNIQUE,
    linkedin_url TEXT,
    preferred_language TEXT NOT NULL DEFAULT 'en', -- 'en', 'es', 'pt', 'de', 'fr'
    interests TEXT[] NOT NULL DEFAULT '{}', -- Ej: ARRAY['lujo', 'patagonia', 'vino']
    status TEXT NOT NULL DEFAULT 'new', -- 'new', 'contacted', 'in_cadence', 'qualified', 'won', 'lost', 'bounced'
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
CREATE INDEX IF NOT EXISTS idx_leads_company_id ON leads(company_id);
CREATE INDEX IF NOT EXISTS idx_leads_language ON leads(preferred_language);

CREATE TRIGGER set_leads_updated_at
BEFORE UPDATE ON leads
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 5. TABLA: CADENCIAS (CABECERA)
CREATE TABLE IF NOT EXISTS cadences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER set_cadences_updated_at
BEFORE UPDATE ON cadences
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 6. TABLA: PASOS DE LA CADENCIA
CREATE TABLE IF NOT EXISTS cadence_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cadence_id UUID NOT NULL REFERENCES cadences(id) ON DELETE CASCADE,
    step_order INT NOT NULL, -- 1, 2, 3...
    delay_days INT NOT NULL DEFAULT 0, -- Días a esperar desde el paso anterior
    channel TEXT NOT NULL, -- 'email', 'linkedin_manual'
    template_subject TEXT, -- Requerido para canal 'email'
    template_body TEXT NOT NULL, -- Variables soportadas: {{first_name}}, {{company_name}}, {{resource_url}}
    resource_id UUID REFERENCES resources(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_cadence_step UNIQUE (cadence_id, step_order)
);

CREATE INDEX IF NOT EXISTS idx_cadence_steps_cadence_id ON cadence_steps(cadence_id);

CREATE TRIGGER set_cadence_steps_updated_at
BEFORE UPDATE ON cadence_steps
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 7. TABLA: INSCRIPCIÓN Y PROGRESO DEL LEAD EN LA CADENCIA
CREATE TABLE IF NOT EXISTS cadence_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    cadence_id UUID NOT NULL REFERENCES cadences(id) ON DELETE CASCADE,
    current_step_order INT NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active', -- 'active', 'paused', 'completed', 'replied', 'bounced'
    next_run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_contacted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_lead_active_cadence UNIQUE (lead_id, cadence_id)
);

CREATE INDEX IF NOT EXISTS idx_cadence_enrollments_next_run ON cadence_enrollments(next_run_at, status);
CREATE INDEX IF NOT EXISTS idx_cadence_enrollments_lead_id ON cadence_enrollments(lead_id);

CREATE TRIGGER set_cadence_enrollments_updated_at
BEFORE UPDATE ON cadence_enrollments
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 8. TABLA: HISTORIAL DE CONTACTO & OUTREACH LOGS
CREATE TABLE IF NOT EXISTS outreach_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    cadence_step_id UUID REFERENCES cadence_steps(id) ON DELETE SET NULL,
    channel TEXT NOT NULL, -- 'email', 'linkedin_manual'
    subject TEXT,
    message_body TEXT NOT NULL,
    resend_email_id TEXT, -- ID provisto por la API de Resend para tracking
    status TEXT NOT NULL DEFAULT 'sent', -- 'sent', 'delivered', 'opened', 'clicked', 'bounced', 'failed', 'completed_manual'
    error_message TEXT,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outreach_logs_lead_id ON outreach_logs(lead_id);
CREATE INDEX IF NOT EXISTS idx_outreach_logs_sent_at ON outreach_logs(sent_at);
CREATE INDEX IF NOT EXISTS idx_outreach_logs_resend_id ON outreach_logs(resend_email_id);

-- 9. TABLA: CONFIGURACIÓN DE CALENTAMIENTO Y LÍMITES DE DOMINIO
CREATE TABLE IF NOT EXISTS domain_warmup_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_email TEXT NOT NULL UNIQUE,
    current_daily_limit INT NOT NULL DEFAULT 30, -- Límite actual de envíos diarios
    target_daily_limit INT NOT NULL DEFAULT 150, -- Límite objetivo final
    ramp_up_step INT NOT NULL DEFAULT 5, -- Cantidad de emails adicionales permitidos por semana
    min_delay_seconds INT NOT NULL DEFAULT 45,
    max_delay_seconds INT NOT NULL DEFAULT 120,
    is_paused BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. HABILITAR ROW LEVEL SECURITY (RLS)
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE cadences ENABLE ROW LEVEL SECURITY;
ALTER TABLE cadence_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE cadence_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE outreach_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE domain_warmup_settings ENABLE ROW LEVEL SECURITY;

-- Políticas de desarrollo / públicas (pueden restringirse luego con autenticación de Supabase)
DO $$
BEGIN
    EXECUTE 'CREATE POLICY "Allow public read-write for companies" ON companies FOR ALL USING (true) WITH CHECK (true)';
    EXECUTE 'CREATE POLICY "Allow public read-write for resources" ON resources FOR ALL USING (true) WITH CHECK (true)';
    EXECUTE 'CREATE POLICY "Allow public read-write for leads" ON leads FOR ALL USING (true) WITH CHECK (true)';
    EXECUTE 'CREATE POLICY "Allow public read-write for cadences" ON cadences FOR ALL USING (true) WITH CHECK (true)';
    EXECUTE 'CREATE POLICY "Allow public read-write for cadence_steps" ON cadence_steps FOR ALL USING (true) WITH CHECK (true)';
    EXECUTE 'CREATE POLICY "Allow public read-write for cadence_enrollments" ON cadence_enrollments FOR ALL USING (true) WITH CHECK (true)';
    EXECUTE 'CREATE POLICY "Allow public read-write for outreach_logs" ON outreach_logs FOR ALL USING (true) WITH CHECK (true)';
    EXECUTE 'CREATE POLICY "Allow public read-write for domain_warmup_settings" ON domain_warmup_settings FOR ALL USING (true) WITH CHECK (true)';
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
