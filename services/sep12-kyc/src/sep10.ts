import { Networks, StrKey, WebAuth } from "@stellar/stellar-sdk";
import { SignJWT, jwtVerify } from "jose";
import type { Config } from "./config.ts";
import { ApiError, bad, unavailable } from "./errors.ts";
import type { Store } from "./store.ts";

const challengeSeconds = 300;
const tokenSeconds = 900;

export interface SignerPolicy {
  load(account: string): Promise<{ threshold: number; signers: { key: string; weight: number }[] } | null>;
}

export function isAccount(value: unknown): value is string {
  return typeof value === "string" && StrKey.isValidEd25519PublicKey(value);
}

export function createAuth(config: Config, store: Store, policy: SignerPolicy) {
  const signingKey = config.authSigner.publicKey();
  const audience = `${config.publicOrigin}/customer`;

  function read(transaction: string) {
    try {
      return WebAuth.readChallengeTx(transaction, signingKey, Networks.TESTNET, config.homeDomain, config.webAuthDomain);
    } catch {
      throw bad("Invalid SEP-10 challenge");
    }
  }

  async function issue(query: Record<string, unknown>) {
    if (Object.keys(query).some((key) => key !== "account" && key !== "home_domain") ||
        !isAccount(query.account) ||
        (query.home_domain !== undefined && query.home_domain !== config.homeDomain)) {
      throw bad("Use a classic Stellar G address and the configured home domain");
    }
    const transaction = WebAuth.buildChallengeTx(
      config.authSigner, query.account, config.homeDomain, challengeSeconds, Networks.TESTNET, config.webAuthDomain,
    );
    const { tx } = read(transaction);
    await store.issueChallenge(
      Buffer.from(tx.hash()).toString("hex"), query.account, new Date(Number(tx.timeBounds!.maxTime) * 1000),
    );
    return { transaction, network_passphrase: Networks.TESTNET };
  }

  async function exchange(body: unknown) {
    if (!body || typeof body !== "object" || !("transaction" in body) ||
        Object.keys(body).length !== 1 || typeof body.transaction !== "string" ||
        body.transaction.length > 16_384) throw bad("Provide the signed challenge XDR");

    const { tx, clientAccountID: clientAccountId, memo } = read(body.transaction);
    const now = Math.floor(Date.now() / 1000);
    if (!isAccount(clientAccountId) || memo != null || !tx.timeBounds ||
        now < Number(tx.timeBounds.minTime) || now >= Number(tx.timeBounds.maxTime)) {
      throw bad("Invalid or expired SEP-10 challenge");
    }

    const digest = Buffer.from(tx.hash()).toString("hex");
    const inactive = () => bad("Unknown, expired or already consumed SEP-10 challenge");
    if (!(await store.activeChallenge(digest, clientAccountId))) throw inactive();

    let account: Awaited<ReturnType<SignerPolicy["load"]>>;
    try {
      account = await policy.load(clientAccountId);
    } catch {
      throw unavailable();
    }
    if (!account) throw bad("A funded Stellar testnet account is required");
    if (!Number.isInteger(account.threshold) || account.threshold < 0) throw unavailable();

    // Model the medium threshold with client signatures only. The SDK checks the server
    // signature separately. The zero-threshold regression still requires a weighted signer.
    const requiredWeight = Math.max(1, account.threshold);
    const signers = account.signers
      .filter(({ key, weight }) => key !== signingKey && isAccount(key) && Number.isInteger(weight) && weight > 0)
      .map(({ key, weight }) => ({ key, weight, type: "ed25519_public_key" as const }));
    try {
      WebAuth.verifyChallengeTxThreshold(
        body.transaction, signingKey, Networks.TESTNET, requiredWeight, signers,
        config.homeDomain, config.webAuthDomain,
      );
    } catch {
      throw bad("Invalid SEP-10 signatures");
    }

    // This conditional update, rather than the preliminary read, owns the replay race.
    if (!(await store.consumeChallenge(digest, clientAccountId))) throw inactive();

    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(config.publicOrigin)
      .setSubject(clientAccountId)
      .setAudience(audience)
      .setJti(digest)
      .setIssuedAt()
      .setExpirationTime(`${tokenSeconds}s`)
      .sign(config.jwtKey);
    return { token };
  }

  async function authenticate(header: string | undefined): Promise<string> {
    const bearer = header?.match(/^Bearer ([^\s]+)$/i);
    try {
      if (!bearer || bearer[1].length > 4096) throw new Error("Missing token");
      const { payload } = await jwtVerify(bearer[1], config.jwtKey, {
        algorithms: ["HS256"],
        issuer: config.publicOrigin,
        audience,
        typ: "JWT",
        requiredClaims: ["sub", "iat", "exp", "jti"],
        maxTokenAge: tokenSeconds,
      });
      if (isAccount(payload.sub)) return payload.sub;
    } catch {
      throw new ApiError(401, "UNAUTHORIZED", "Valid SEP-10 bearer token required");
    }
    throw new ApiError(401, "UNAUTHORIZED", "Valid SEP-10 bearer token required");
  }

  return { issue, exchange, authenticate };
}
