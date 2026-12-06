import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { Pool } from "pg";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./migrate.ts";
import { stellarReaders, stellarWriter } from "./stellar-registry.ts";
import { Store } from "./store.ts";
import type { Database } from "./store.ts";

const config = loadConfig();
async function openDatabase(): Promise<{ database: Database; close: () => Promise<void> }> {
  if (config.demoDbDir) {
    const { PGlite } = await import("@electric-sql/pglite");
    await mkdir(dirname(resolve(config.demoDbDir)), { recursive: true });
    const pg = new PGlite(config.demoDbDir);
    try {
      await migrate((sql) => pg.exec(sql));
    } catch (error) {
      await pg.close();
      throw error;
    }
    return { database: { query: (sql, params) => pg.query(sql, params) }, close: () => pg.close() };
  }

  const pool = new Pool({ connectionString: config.databaseUrl, max: 5, connectionTimeoutMillis: 5_000 });
  pool.on("error", () => console.error("Database connection interrupted"));
  try {
    await migrate((sql) => pool.query(sql));
  } catch (error) {
    await pool.end();
    throw error;
  }
  return { database: { query: (sql, params) => pool.query(sql, params) }, close: () => pool.end() };
}

const database = await openDatabase().catch(() => {
  console.error("Could not initialize the database. Check access and environment configuration.");
  process.exit(1);
});
const store = new Store(database.database, config.contractId);
const { registry, policy } = stellarReaders(config);
const app = createApp(config, store, policy, registry, config.demoVerifier ? stellarWriter(config) : undefined);
const server = app.listen(config.port, config.bind, () => {
  console.log(`Truway testnet demo listening on ${config.port}`);
  if (config.rabetProbe) console.log(`Rabet probe: ${config.publicOrigin}/probe/`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close(() => void database.close()));
}
