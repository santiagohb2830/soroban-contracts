import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const app = read("./app.js").split("// `?motion=on`")[0];
const source = [read("./config.js"), read("./api.js"), app,
  "({ api: API_ORIGIN, contract: CONTRACT_ID, donations: DONATIONS_ID, organization: DONATION_ORG })",
].join("\n");

const { demo_instances: { unified_kyc_kyb: shared } } = JSON.parse(read("../../deployments/testnet.json"));
assert.ok(shared, "Expected public deployment in the manifest");

function load(url, entries = []) {
  const stored = new Map(entries);
  return runInNewContext(source, {
    location: new URL(url),
    URLSearchParams,
    window: {},
    localStorage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
      removeItem: (key) => stored.delete(key),
    },
  });
}

test("Render root selects the shared instance even with legacy browser storage", () => {
  const url = new URL(shared.portal_url);
  const actual = load(url.origin, [["truway-api", "http://127.0.0.1:8787"], ["truway-contract", "legacy"], ["truway-donations", "legacy"]]);
  assert.equal(actual.api, shared.backend_url);
  assert.equal(actual.contract, url.searchParams.get("contract"));
  assert.equal(actual.donations, url.searchParams.get("donations"));
  assert.equal(actual.organization, shared.organization);
  assert.equal(load(url.origin + "?api=https://example.invalid").api, shared.backend_url);
});

test("loopback keeps the legacy defaults and query overrides", () => {
  const base = "http://localhost:8001/";
  assert.equal(load(base).api, "http://127.0.0.1:8787");
  assert.notEqual(load(base).contract, new URL(shared.portal_url).searchParams.get("contract"));
  assert.equal(load(base + "?api=http://localhost:9000").api, "http://localhost:9000");
  assert.equal(load(base + "?api=default", [["truway-api", "http://localhost:9000"]]).api, "http://127.0.0.1:8787");
});
