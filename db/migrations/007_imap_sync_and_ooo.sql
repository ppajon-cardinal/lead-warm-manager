-- ==============================================================================
-- MIGRACIÓN 007: Sincronización IMAP Hostinger & Clasificación Humano / OOO / Rebote
-- ==============================================================================

ALTER TABLE lead_replies
    ADD COLUMN IF NOT EXISTS reply_type TEXT NOT NULL DEFAULT 'human',
    ADD COLUMN IF NOT EXISTS imap_uid BIGINT;

DO $$
BEGIN
    ALTER TABLE lead_replies DROP CONSTRAINT IF EXISTS chk_lead_replies_type;
    ALTER TABLE lead_replies ADD CONSTRAINT chk_lead_replies_type
        CHECK (reply_type IN ('human', 'ooo', 'bounce'));
END $$;

CREATE TABLE IF NOT EXISTS imap_sync_state (
    account_email TEXT PRIMARY KEY,
    uid_validity BIGINT NOT NULL DEFAULT 0,
    last_uid BIGINT NOT NULL DEFAULT 0,
    last_checked_at TIMESTAMPTZ,
    last_status TEXT,
    last_error TEXT,
    processed_count INT NOT NULL DEFAULT 0,
    ooo_count INT NOT NULL DEFAULT 0,
    bounced_count INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
