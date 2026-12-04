CREATE TABLE IF NOT EXISTS sep10_challenges (
    digest CHAR(64) PRIMARY KEY,
    account CHAR(56) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS sep10_challenges_expiry ON sep10_challenges (expires_at);

CREATE TABLE IF NOT EXISTS customers (
    contract_id CHAR(56) NOT NULL,
    account CHAR(56) NOT NULL,
    id UUID UNIQUE NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('donor', 'organization')),
    revision INTEGER NOT NULL CHECK (revision >= 1),
    encrypted JSONB NOT NULL,
    data_hash CHAR(64),
    PRIMARY KEY (contract_id, account)
);
