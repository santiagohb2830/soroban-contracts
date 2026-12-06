import { readFile } from "node:fs/promises";

// Ordered, idempotent schema files. Every entry point (server, tests, scripts) applies all of them.
export const migrationFiles = ["001-init.sql", "002-consent-audit.sql"] as const;

export async function migrationSql(): Promise<string[]> {
  return Promise.all(migrationFiles.map((name) => readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8")));
}

export async function migrate(exec: (sql: string) => Promise<unknown>): Promise<void> {
  for (const sql of await migrationSql()) await exec(sql);
}
