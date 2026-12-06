-- Habeas Data consent (Ley 1581 de 2012). Kept outside the dossier commitment so existing
-- on-chain hashes stay valid.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ(3);

-- Append-only, hash-chained log of verifier reads of a dossier. It stores public account
-- addresses only, never dossier fields.
CREATE TABLE IF NOT EXISTS verifier_access_log (
    seq BIGSERIAL PRIMARY KEY,
    contract_id CHAR(56) NOT NULL,
    at TIMESTAMPTZ(3) NOT NULL,
    verifier CHAR(56) NOT NULL,
    account CHAR(56) NOT NULL,
    prev_hash CHAR(64) NOT NULL,
    hash CHAR(64) NOT NULL UNIQUE,
    CONSTRAINT verifier_access_log_link UNIQUE (contract_id, prev_hash)
);

CREATE INDEX IF NOT EXISTS verifier_access_log_account ON verifier_access_log (contract_id, account);
