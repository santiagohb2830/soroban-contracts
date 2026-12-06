import { Keypair, StrKey } from "@stellar/stellar-sdk";

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key];
  if (!value) throw new Error(`Missing environment variable ${key}`);
  return value;
}

function secret(env: NodeJS.ProcessEnv, name: string): Buffer {
  const bytes = Buffer.from(required(env, name), "base64");
  if (bytes.length !== 32) throw new Error(`${name} must encode 32 random bytes in base64`);
  return bytes;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const publicUrl = new URL(required(env, "PUBLIC_URL"));
  const loopback = ["127.0.0.1", "localhost"].includes(publicUrl.hostname);
  if ((publicUrl.protocol !== "https:" && !(loopback && publicUrl.protocol === "http:")) ||
      publicUrl.pathname !== "/" || publicUrl.search || publicUrl.hash || publicUrl.username || publicUrl.password) {
    throw new Error("PUBLIC_URL must be an HTTPS origin or a local HTTP origin");
  }

  const contractId = required(env, "IDENTITY_REGISTRY_ID");
  const readSource = required(env, "STELLAR_READ_SOURCE");
  if (!StrKey.isValidContract(contractId) || !StrKey.isValidEd25519PublicKey(readSource)) {
    throw new Error("Configure a testnet contract ID and a funded classic account for reads");
  }
  const authSigner = Keypair.fromSecret(required(env, "SEP10_SIGNING_SECRET"));
  const jwtKey = secret(env, "JWT_SECRET");
  const encryptionKey = secret(env, "EXPEDIENT_DATA_KEY");
  if (jwtKey.equals(encryptionKey) || jwtKey.equals(authSigner.rawSecretKey()) || encryptionKey.equals(authSigner.rawSecretKey())) {
    throw new Error("Generate separate Stellar, JWT and encryption keys");
  }

  const port = Number(env.PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  const allowedOrigins = new Set([publicUrl.origin]);
  for (const entry of (env.CORS_ORIGINS ?? "").split(",").map((part) => part.trim()).filter(Boolean)) {
    const origin = new URL(entry);
    if (entry !== origin.origin || (origin.protocol !== "https:" &&
        !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname)))) {
      throw new Error("CORS_ORIGINS entries must be HTTPS or loopback origins");
    }
    allowedOrigins.add(origin.origin);
  }

  let portalUrl: string | undefined;
  if (env.PUBLIC_PORTAL_URL) {
    const portal = new URL(env.PUBLIC_PORTAL_URL);
    if (portal.protocol !== "https:" && !(portal.protocol === "http:" && ["localhost", "127.0.0.1"].includes(portal.hostname))) {
      throw new Error("PUBLIC_PORTAL_URL must be an HTTPS or loopback URL");
    }
    portalUrl = portal.href;
  }

  // Optional demo verifier: lets a judge approve their own pending donor KYC with a published jury code.
  let demoVerifier: Keypair | undefined;
  let juryCode: string | undefined;
  if (env.DEMO_VERIFIER_SECRET) {
    demoVerifier = Keypair.fromSecret(env.DEMO_VERIFIER_SECRET);
    juryCode = env.DEMO_JURY_CODE?.trim();
    if (!juryCode || juryCode.length < 6) throw new Error("DEMO_JURY_CODE must have at least 6 characters");
    if (demoVerifier.publicKey() === authSigner.publicKey()) throw new Error("Use a separate demo verifier key");
  }

  const bind = env.BIND_HOST ?? (loopback ? "127.0.0.1" : "0.0.0.0");
  const localTools = loopback && ["127.0.0.1", "localhost"].includes(bind);
  if ((env.DEMO_DB_DIR || env.RABET_PROBE === "1") && !localTools) {
    throw new Error("Embedded database and Rabet probe require a loopback origin and bind address");
  }

  return {
    port,
    bind,
    trustProxy: env.TRUST_PROXY === "1",
    publicOrigin: publicUrl.origin,
    portalUrl,
    homeDomain: publicUrl.hostname,
    webAuthDomain: publicUrl.host,
    allowedOrigins,
    databaseUrl: env.DEMO_DB_DIR ? undefined : required(env, "DATABASE_URL"),
    demoDbDir: env.DEMO_DB_DIR,
    rabetProbe: env.RABET_PROBE === "1",
    authSigner,
    jwtKey,
    encryptionKey,
    contractId,
    readSource,
    demoVerifier,
    juryCode,
    horizonUrl: "https://horizon-testnet.stellar.org",
    rpcUrl: "https://soroban-testnet.stellar.org",
  };
}

export type Config = ReturnType<typeof loadConfig>;
