import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Config } from "./config.ts";
import { ApiError, bad, conflict, missing, unavailable } from "./errors.ts";
import { isAccount } from "./sep10.ts";
import type { Customer, Kind, Store } from "./store.ts";
import type { ChainRecord, Registry } from "./stellar-registry.ts";

type Fields = Record<string, string>;
const hashVersion = "truway-sep12-v1";
const fixture = JSON.parse(readFileSync(new URL("../fixtures/synthetic.json", import.meta.url), "utf8")) as Record<Kind, Fields[]>;
const labels: Record<Kind, Fields> = {
  donor: {
    first_name: "Given name", last_name: "Family name", id_type: "Document type",
    id_number: "Document number", email_address: "Email address",
  },
  organization: {
    "organization.name": "Organization name", "organization.VAT_number": "Tax ID",
    "organization.registration_number": "Registration number", "organization.registered_address": "Registered address",
  },
};

function asObject(input: unknown): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw bad("Expected an object");
  return input as Record<string, unknown>;
}

function customerId(id: unknown): string | undefined {
  if (id === undefined) return undefined;
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw missing();
  return id;
}

function kindOf(input: unknown, existing?: Kind): Kind {
  if (input === undefined) return existing ?? "donor";
  if (input !== "donor" && input !== "organization") throw bad("Use type donor or organization");
  if (existing && input !== existing) throw conflict("An address cannot change its identity type");
  return input;
}

function owner(input: unknown, account: string) {
  if (input !== undefined && input !== account) throw missing();
}

function ordered(fields: Fields): string {
  return JSON.stringify(Object.fromEntries(Object.keys(fields).sort().map((key) => [key, fields[key]])));
}

const spanishLabels: Record<Kind, Fields> = {
  donor: {
    first_name: "Nombre", last_name: "Apellido", id_type: "Tipo de documento",
    id_number: "Número de documento", email_address: "Correo electrónico",
  },
  organization: {
    "organization.name": "Nombre de la organización", "organization.VAT_number": "Identificación tributaria",
    "organization.registration_number": "Número de registro", "organization.registered_address": "Dirección registrada",
  },
};

function remaining(kind: Kind, fields: Fields, spanish = false) {
  return Object.fromEntries(Object.entries((spanish ? spanishLabels : labels)[kind])
    .filter(([key]) => !fields[key])
    .map(([key, description]) => [key, { type: "string", description }]));
}

export function createCustomers(config: Config, store: Store, registry: Registry) {
  // Bind the GCM envelope to its registry, owner, dossier, kind and revision.
  // backend.test.ts checks that tampering cannot inherit a verified ledger record.
  function aad(row: Pick<Customer, "id" | "account" | "kind" | "revision">) {
    return Buffer.from(JSON.stringify([config.contractId, row.account, row.id, row.kind, row.revision]));
  }

  function dossierHash(row: Pick<Customer, "account" | "kind" | "revision">, fields: Fields, salt: string) {
    if (Object.keys(remaining(row.kind, fields)).length) return null;
    return createHash("sha256").update(JSON.stringify([
      hashVersion, config.contractId, row.account, row.kind, row.revision, salt, ordered(fields),
    ])).digest("hex");
  }

  function readFields(customer: Customer): Fields {
    const envelope = customer.encrypted;
    const cipher = createDecipheriv("aes-256-gcm", config.encryptionKey, Buffer.from(envelope.iv, "base64"));
    cipher.setAAD(aad(customer));
    cipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    const bytes = Buffer.concat([cipher.update(Buffer.from(envelope.ciphertext, "base64")), cipher.final()]);
    const { fields, salt } = JSON.parse(bytes.toString("utf8")) as { fields: Fields; salt: string };
    if (dossierHash(customer, fields, salt) !== customer.data_hash) {
      throw new Error("Stored dossier commitment does not match authenticated fields");
    }
    return fields;
  }

  function nextRow(account: string, kind: Kind, fields: Fields, previous?: Customer): Customer {
    const id = previous?.id ?? randomUUID();
    const revision = (previous?.revision ?? 0) + 1;
    const salt = randomBytes(32).toString("hex");
    const iv = randomBytes(12);
    const context = { id, account, kind, revision };
    const cipher = createCipheriv("aes-256-gcm", config.encryptionKey, iv);
    cipher.setAAD(aad(context));
    const payload = JSON.stringify({ fields, salt });
    const ciphertext = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
    return {
      ...context,
      encrypted: { iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") },
      data_hash: dossierHash(context, fields, salt),
    };
  }

  async function chainRecord(account: string) {
    try {
      return await registry.record(account);
    } catch {
      throw unavailable();
    }
  }

  function matches(row: Customer, chain: ChainRecord | null): boolean {
    return !!chain && row.data_hash !== null && chain.kind === row.kind && chain.hash === row.data_hash;
  }

  function commitment(row: Customer, chain: ChainRecord | null) {
    if (!row.data_hash) throw conflict("Complete all required fields before submitting to Stellar");
    return {
      id: row.id, revision: row.revision, account: row.account, type: row.kind, contractId: config.contractId,
      dataHash: row.data_hash, hashVersion, chainStatus: chain?.status ?? null, linked: matches(row, chain),
    };
  }

  async function get(account: string, input: Record<string, unknown>) {
    if (Object.keys(input).some((key) => !["id", "account", "type", "lang"].includes(key))) throw bad("Unsupported customer lookup");
    if (input.lang !== undefined && input.lang !== "en" && input.lang !== "es") throw bad("Use lang en or es");
    const spanish = input.lang === "es";
    owner(input.account, account);
    const id = customerId(input.id);
    const row = await store.customer(account, id);
    if (id && !row) throw missing();
    const kind = kindOf(input.type, row?.kind);
    const fields = remaining(kind, row ? readFields(row) : {}, spanish);
    if (!row || Object.keys(fields).length) return { ...(row && { id: row.id }), status: "NEEDS_INFO", fields };

    const chain = await chainRecord(account);
    const linked = matches(row, chain);
    if (linked && chain?.status === "Verified") return { id: row.id, status: "ACCEPTED" };
    if (linked && (chain?.status === "Rejected" || chain?.status === "Revoked")) {
      return { id: row.id, status: "NEEDS_INFO", fields: remaining(kind, {}, spanish),
        message: spanish ? "Corrige los datos de prueba y vuelve a enviarlos" : "Correct the demo information and resubmit" };
    }
    const message = chain && !linked
      ? (spanish ? "El registro de Stellar no coincide con esta revisión" : "The Stellar record does not match this revision")
      : undefined;
    return { id: row.id, status: "PROCESSING", ...(message && { message }) };
  }

  async function put(account: string, input: unknown) {
    const body = asObject(input);
    owner(body.account, account);
    const id = customerId(body.id);

    for (let attempt = 0; attempt < 4; attempt++) {
      const previous = await store.customer(account, id);
      if (id && !previous) throw missing();
      const kind = kindOf(body.type, previous?.kind);
      const current = previous ? readFields(previous) : {};
      const fields = { ...current };

      for (const [key, value] of Object.entries(body)) {
        if (key === "account" || key === "id" || key === "type") continue;
        if (!Object.hasOwn(labels[kind], key) || typeof value !== "string" || value.length > 256 || !value.trim()) {
          throw bad("Unsupported or invalid field for this customer type");
        }
        fields[key] = value.trim().normalize("NFC");
      }
      if (!fixture[kind].some((sample) => Object.entries(fields).every(([key, value]) => sample[key] === value))) {
        throw bad("This demo accepts only the published synthetic fixtures");
      }
      if (previous && ordered(current) === ordered(fields)) return { id: previous.id };

      const chain = await chainRecord(account);
      if (chain && chain.kind !== kind) throw conflict("The Stellar record belongs to a different identity type");
      if (chain?.status === "Pending" || chain?.status === "Verified") {
        throw conflict("An active Stellar submission must be resolved before editing these fields");
      }

      const next = nextRow(account, kind, fields, previous);
      if (await store.save(next, previous)) return { id: next.id };
    }
    throw conflict("Another request updated this dossier. Retry with the current version");
  }

  async function ownCommitment(account: string, input: Record<string, unknown>) {
    if (Object.keys(input).some((key) => key !== "id")) throw bad("Provide a customer id");
    const id = customerId(input.id);
    if (!id) throw bad("Provide a customer id");
    const row = await store.customer(account, id);
    if (!row) throw missing();
    readFields(row);
    return commitment(row, await chainRecord(account));
  }

  async function review(verifier: string, account: string) {
    if (!isAccount(account)) throw bad("Provide a classic Stellar account address");
    let authorized: boolean;
    try {
      authorized = await registry.isVerifier(verifier);
    } catch {
      throw unavailable();
    }
    if (!authorized || verifier === account) throw new ApiError(403, "FORBIDDEN", "This account cannot review the dossier");
    const row = await store.customer(account);
    if (!row) throw missing();
    const chain = await chainRecord(account);
    if (chain?.status !== "Pending" || !matches(row, chain)) throw conflict("No matching pending Stellar submission");
    return { commitment: commitment(row, chain), fields: readFields(row) };
  }

  async function remove(account: string, requested: string, query: Record<string, unknown>, body: unknown) {
    if (requested !== account) throw new ApiError(401, "UNAUTHORIZED", "Authenticate as the account to delete");
    if (Object.keys(query).length || (body !== undefined && Object.keys(asObject(body)).length)) {
      throw bad("This service only deletes classic account dossiers without additional selectors");
    }
    if (!(await store.deleteCustomer(account))) throw missing();
    return {};
  }

  return { get, put, ownCommitment, review, remove };
}
