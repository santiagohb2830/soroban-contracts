import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Keypair, Networks, StrKey, WebAuth } from "@stellar/stellar-sdk";

const [apiArg, portalArg, registryId] = process.argv.slice(2);
const api = new URL(apiArg);
const portal = new URL(portalArg);
assert.ok(api && portal, "Pass the API and portal origins");
for (const url of [api, portal]) {
  assert.ok(url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1"));
  assert.equal(url.href, url.origin + "/", "Pass an origin without a path, query or credentials");
}
assert.notEqual(api.origin, portal.origin, "Test CORS with a separate portal");
const get = (path: string, init: RequestInit = {}) => fetch(new URL(path, api), {
  ...init, redirect: "error", signal: AbortSignal.timeout(100_000),
});
const discovery = await get("/.well-known/stellar.toml", { headers: { Origin: portal.origin } });
assert.equal(discovery.status, 200);
assert.equal(discovery.headers.get("access-control-allow-origin"), "*");
assert.match(discovery.headers.get("content-type") ?? "", /^text\/plain/);
const toml = await discovery.text();
const values = new Map([...toml.matchAll(/^(\w+)\s*=\s*("[^"]*")\s*$/gm)].map(([, key, val]) => [key, JSON.parse(val)]));
assert.equal(values.get("NETWORK_PASSPHRASE"), Networks.TESTNET);
assert.equal(values.get("WEB_AUTH_ENDPOINT"), api.origin + "/auth");
assert.equal(values.get("KYC_SERVER"), api.origin);
assert.ok(StrKey.isValidEd25519PublicKey(values.get("SIGNING_KEY")));
const options = async (origin: string) => get("/customer", {
  method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "authorization,content-type" },
});
const allowed = await options(portal.origin);
assert.equal(allowed.status, 204);
assert.equal(allowed.headers.get("access-control-allow-origin"), portal.origin);
assert.match(allowed.headers.get("access-control-allow-headers") ?? "", /Authorization/i);
const disallowed = await options("https://untrusted.example");
assert.equal(disallowed.headers.get("access-control-allow-origin"), null);
const denied = await get("/customer", { headers: { Origin: portal.origin } });
assert.equal(denied.status, 401);
assert.equal(denied.headers.get("cache-control"), "no-store");
assert.equal(denied.headers.get("www-authenticate"), "Bearer");
const page = await fetch(portal, { redirect: "error", signal: AbortSignal.timeout(30_000) });
assert.equal(page.status, 200);
assert.match(await page.text(), /Truway/i);
console.log("Portal, SEP-1, CORS and authenticated-only SEP-12 checks passed.");

if (process.env.RUN_TESTNET_E2E === "1") {
  assert.ok(registryId && StrKey.isValidContract(registryId), "Pass the expected registry ID for the Testnet smoke test");
  const wallet = Keypair.random();
  const funded = await fetch("https://friendbot.stellar.org/?addr=" + wallet.publicKey(), { signal: AbortSignal.timeout(20_000) });
  assert.equal(funded.status, 200);
  await funded.arrayBuffer();
  const challenge = await get("/auth?account=" + wallet.publicKey());
  assert.equal(challenge.status, 200);
  const { transaction, network_passphrase } = await challenge.json();
  assert.equal(network_passphrase, Networks.TESTNET);
  const { tx, clientAccountID } = WebAuth.readChallengeTx(
    transaction, values.get("SIGNING_KEY"), Networks.TESTNET, api.hostname, api.host,
  );
  assert.equal(clientAccountID, wallet.publicKey());
  tx.sign(wallet);
  const request = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transaction: tx.toXDR() }) };
  const signed = await get("/auth", request);
  assert.equal(signed.status, 200);
  const { token } = await signed.json();
  assert.equal((await get("/auth", request)).status, 400);
  const headers = { Authorization: "Bearer " + token };
  const { donor } = JSON.parse(await readFile(new URL("../fixtures/synthetic.json", import.meta.url), "utf8"));
  const created = await get("/customer", { method: "PUT", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "donor", ...donor[0] }) });
  assert.equal(created.status, 202);
  const { id } = await created.json();
  try {
    const response = await get("/demo/customer/commitment?id=" + id, { headers });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).contractId, registryId);
    assert.equal((await get("/demo/reviews/" + wallet.publicKey(), { headers })).status, 403);
  } finally {
    assert.equal((await get("/customer/" + wallet.publicKey(), { method: "DELETE", headers })).status, 200);
  }
  console.log("SEP-10, replay rejection, SEP-12 and registry alignment passed on Testnet.");
}
