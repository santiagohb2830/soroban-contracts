import { createHash, timingSafeEqual } from "node:crypto";
import type { Config } from "./config.ts";
import { ApiError, conflict, unavailable } from "./errors.ts";
import type { RegistryWriter } from "./stellar-registry.ts";

interface Checks {
  demoCheck(account: string): Promise<void>;
}
interface AccessLog {
  record(verifier: string, account: string): Promise<void>;
}

const digest = (text: string) => createHash("sha256").update(text, "utf8").digest();

// Demo verifier for judges. It is a separate verifier account named by the registry admin,
// so every approval it signs is visibly its own on Stellar. It only approves the caller's own
// pending donor KYC after the automated checks in demoCheck, and each check is logged.
export function createJury(config: Config, checks: Checks, audit: AccessLog, writer?: RegistryWriter) {
  const signer = config.demoVerifier;
  const enabled = !!signer && !!config.juryCode && !!writer;
  const inFlight = new Set<string>();

  function info() {
    return { enabled, verifier: enabled ? signer!.publicKey() : null, kinds: enabled ? ["donor"] : [] };
  }

  async function approve(account: string, input: unknown) {
    if (!enabled) throw new ApiError(404, "NOT_FOUND", "Endpoint not found");
    const code = typeof input === "object" && input !== null && "code" in input ? input.code : undefined;
    if (typeof code !== "string" || code.length > 64 || !timingSafeEqual(digest(code.trim()), digest(config.juryCode!))) {
      throw new ApiError(403, "FORBIDDEN", "Invalid jury code");
    }
    if (inFlight.has(account)) throw conflict("An approval for this account is already in progress");
    inFlight.add(account);
    try {
      await checks.demoCheck(account);
      await audit.record(signer!.publicKey(), account); // Fail closed: no log entry, no approval.
      let transaction: string;
      try {
        transaction = await writer!.verify(signer!, account);
      } catch {
        throw unavailable();
      }
      return { status: "Verified", verifier: signer!.publicKey(), transaction };
    } finally {
      inFlight.delete(account);
    }
  }

  return { info, approve };
}
