-- ==============================================================================
-- MIGRACIÓN 006: Modo Texto Plano 1-a-1 & Control de Cabeceras de Baja
-- ==============================================================================

ALTER TABLE domain_warmup_settings
    ADD COLUMN IF NOT EXISTS send_plain_text BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS include_unsubscribe_footer BOOLEAN NOT NULL DEFAULT false;
