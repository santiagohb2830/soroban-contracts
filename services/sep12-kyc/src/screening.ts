import { readFileSync } from "node:fs";
import type { Kind } from "./store.ts";

type Fields = Record<string, string>;
interface Entry { name: string; id_number?: string; tax_id?: string }
interface List { id: string; name: string; entries: Entry[] }

// Fictitious sanctions and PEP lists. In production this module calls a SARLAFT screening provider
// (UN, OFAC SDN, national PEP lists); the interface stays the same: fields in, hits out.
const data = JSON.parse(readFileSync(new URL("../fixtures/watchlist.json", import.meta.url), "utf8")) as {
  version: string; lists: List[];
};

// Accent-, case- and punctuation-insensitive; parenthesised notes such as "(ficticia)" are ignored.
export const normalizeName = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const normalizeId = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

export interface ScreeningHit { list: string; listName: string; match: ("name" | "document")[] }
export interface Screening {
  provider: string; version: string; checkedAt: string;
  lists: { id: string; name: string }[]; clear: boolean; hits: ScreeningHit[];
}

export function screen(kind: Kind, fields: Fields): Screening {
  const name = normalizeName(kind === "donor"
    ? `${fields.first_name ?? ""} ${fields.last_name ?? ""}` : fields["organization.name"] ?? "");
  const id = normalizeId(kind === "donor" ? fields.id_number ?? "" : fields["organization.VAT_number"] ?? "");
  const hits: ScreeningHit[] = [];
  for (const list of data.lists) {
    for (const entry of list.entries) {
      const match: ScreeningHit["match"] = [];
      if (name && normalizeName(entry.name) === name) match.push("name");
      const listed = entry.id_number ?? entry.tax_id;
      if (id && listed && normalizeId(listed) === id) match.push("document");
      if (match.length) hits.push({ list: list.id, listName: list.name, match });
    }
  }
  return {
    provider: "Truway demo screening (listas ficticias)", version: data.version, checkedAt: new Date().toISOString(),
    lists: data.lists.map(({ id: listId, name: listName }) => ({ id: listId, name: listName })), clear: !hits.length, hits,
  };
}
