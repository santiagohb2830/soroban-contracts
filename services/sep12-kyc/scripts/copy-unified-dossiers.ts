import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { StrKey } from "@stellar/stellar-sdk";
import { Client } from "pg";
import type { Customer } from "../src/store.ts";

const [dataDir, registry, ...accounts] = process.argv.slice(2);
assert.ok(dataDir && registry && StrKey.isValidContract(registry) &&
  accounts.length === 2 && new Set(accounts).size === 2 && accounts.every((account) => StrKey.isValidEd25519PublicKey(account)),
"Pass the local PGlite directory, unified registry ID and the two demo accounts");
const connectionString = process.env.DATABASE_URL;
assert.ok(connectionString, "Set DATABASE_URL through the private environment");
const destination = new URL(connectionString);
assert.ok(["postgres:", "postgresql:"].includes(destination.protocol));
assert.ok(["localhost", "127.0.0.1"].includes(destination.hostname) ||
  ["verify-full", "require"].includes(destination.searchParams.get("sslmode") ?? ""),
"External PostgreSQL requires TLS");
const source = new PGlite(dataDir);
const target = new Client({ connectionString, connectionTimeoutMillis: 10_000 });
try {
  const { rows } = await source.query<Customer & { contract_id: string }>(
    "SELECT contract_id, account, id, kind, revision, encrypted, data_hash FROM customers WHERE contract_id = $1 AND account = ANY($2::text[])",
    [registry, accounts],
  );
  assert.equal(rows.length, accounts.length, "Expected both encrypted demo dossiers");
  await target.connect();
  await target.query(await readFile(new URL("../migrations/001-init.sql", import.meta.url), "utf8"));
  await target.query("BEGIN");
  try {
    for (const row of rows) {
      const fields = [row.contract_id, row.account, row.id, row.kind, row.revision, JSON.stringify(row.encrypted), row.data_hash];
      await target.query(
        "INSERT INTO customers (contract_id, account, id, kind, revision, encrypted, data_hash) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT (contract_id, account) DO NOTHING",
        fields,
      );
      const { rowCount } = await target.query(
        "SELECT 1 FROM customers WHERE contract_id=$1 AND account=$2 AND id=$3 AND kind=$4 AND revision=$5 AND encrypted=$6::jsonb AND data_hash IS NOT DISTINCT FROM $7",
        fields,
      );
      assert.equal(rowCount, 1, "Destination has a different dossier. Import stopped without replacing it.");
    }
    await target.query("COMMIT");
  } catch (error) {
    await target.query("ROLLBACK");
    throw error;
  }
  console.log("Both ciphertext rows match in PostgreSQL.");
} catch {
  console.error("Could not copy the encrypted demo dossiers. Check input, TLS and database access.");
  process.exitCode = 1;
} finally {
  await Promise.all([target.end(), source.close()]);
}
