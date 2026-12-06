export type Kind = "donor" | "organization";

export interface Database {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[]; rowCount?: number | null }>;
}

export interface Envelope {
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface Customer {
  id: string;
  account: string;
  kind: Kind;
  revision: number;
  encrypted: Envelope;
  data_hash: string | null;
}

export class Store {
  readonly db: Database;
  readonly contractId: string;

  constructor(db: Database, contractId: string) {
    this.db = db;
    this.contractId = contractId;
  }

  async issueChallenge(digest: string, account: string, expires: Date) {
    await this.db.query(
      `WITH expired AS (DELETE FROM sep10_challenges WHERE expires_at <= CURRENT_TIMESTAMP)
       INSERT INTO sep10_challenges (digest, account, expires_at) VALUES ($1, $2, $3)`,
      [digest, account, expires],
    );
  }

  async consumeChallenge(digest: string, account: string): Promise<boolean> {
    const { rows } = await this.db.query(
      `UPDATE sep10_challenges SET consumed_at = CURRENT_TIMESTAMP
       WHERE digest = $1 AND account = $2 AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP
       RETURNING digest`,
      [digest, account],
    );
    return rows.length === 1;
  }

  async activeChallenge(digest: string, account: string): Promise<boolean> {
    const { rows } = await this.db.query(
      `SELECT digest FROM sep10_challenges
       WHERE digest = $1 AND account = $2 AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP`,
      [digest, account],
    );
    return rows.length === 1;
  }

  // Scope lookups to the authenticated owner and the configured registry even if an ID is given.
  async customer(account: string, id?: string): Promise<Customer | undefined> {
    const result = id === undefined
      ? await this.db.query("SELECT * FROM customers WHERE contract_id = $1 AND account = $2", [this.contractId, account])
      : await this.db.query("SELECT * FROM customers WHERE contract_id = $1 AND account = $2 AND id = $3", [this.contractId, account, id]);
    return result.rows[0] as Customer | undefined;
  }

  async save(next: Customer, previous?: Customer): Promise<boolean> {
    const values = [this.contractId, next.account, next.id, next.kind, next.revision,
      JSON.stringify(next.encrypted), next.data_hash];
    const { rows } = previous
      ? await this.db.query(
        `UPDATE customers SET revision = $5, encrypted = $6::jsonb, data_hash = $7
         WHERE contract_id = $1 AND account = $2 AND id = $3 AND kind = $4 AND revision = $8
         RETURNING id`,
        [...values, previous.revision],
      )
      : await this.db.query(
        `INSERT INTO customers (contract_id, account, id, kind, revision, encrypted, data_hash)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
         ON CONFLICT (contract_id, account) DO NOTHING RETURNING id`,
        values,
      );
    return rows.length === 1;
  }

  async deleteCustomer(account: string): Promise<boolean> {
    const { rows } = await this.db.query(
      "DELETE FROM customers WHERE contract_id = $1 AND account = $2 RETURNING id",
      [this.contractId, account],
    );
    return rows.length === 1;
  }
}
