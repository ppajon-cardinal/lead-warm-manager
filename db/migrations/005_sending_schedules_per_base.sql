-- ==============================================================================
-- MIGRACIÓN 005: Agenda de Envíos Parametrizable (Global y Por Base, Hora ART)
-- ==============================================================================

-- 1. EXTENDER DOMAIN_WARMUP_SETTINGS con agenda global, tamaño de tanda e intervalo
ALTER TABLE domain_warmup_settings
    ADD COLUMN IF NOT EXISTS active_days INT[] NOT NULL DEFAULT '{1,2,3,4,5}',
    ADD COLUMN IF NOT EXISTS send_window_start TEXT NOT NULL DEFAULT '09:00',
    ADD COLUMN IF NOT EXISTS send_window_end TEXT NOT NULL DEFAULT '18:00',
    ADD COLUMN IF NOT EXISTS batch_size INT NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS min_interval_minutes INT NOT NULL DEFAULT 55,
    ADD COLUMN IF NOT EXISTS last_batch_run_at TIMESTAMPTZ;

-- 2. EXTENDER LEAD_SOURCES ("Bases") con horario propio en hora Argentina (UTC-3)
ALTER TABLE lead_sources
    ADD COLUMN IF NOT EXISTS use_custom_schedule BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS active_days INT[] NOT NULL DEFAULT '{1,2,3,4,5}',
    ADD COLUMN IF NOT EXISTS send_window_start TEXT NOT NULL DEFAULT '09:00',
    ADD COLUMN IF NOT EXISTS send_window_end TEXT NOT NULL DEFAULT '18:00',
    ADD COLUMN IF NOT EXISTS is_sending_paused BOOLEAN NOT NULL DEFAULT false;
