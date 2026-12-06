import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const source = [read("./config.js"), read("./api.js"), "CFG"].join("\n");

const REAL = {
  api: "https://sep.example.org",
  registry: "CBTT5JDLWVPLRPQQWSTZU2I4AOXEWVQVDGN44RLQL7BGQIOTPJ3FPUS3",
  donations: "CD6VQVPK7GIT3CMNZ2QEZ2KMSOSOQ4MKHSO7FOTZYTKDIXAWMP3XCPDZ",
  org: "GBWCQYDJN2WVRNHF5OLZY47FAJVZDOWJL4GFIXTDWAEKIU77SIORLQV2",
  reader: "GBJSZH7UJEALNQUOFTNMERA5XOAYHWQNEAEZBQQJWMWB6KIWUZL2DV2H",
  network: "testnet",
};

function load(url, { entries = [], config } = {}) {
  const stored = new Map(entries);
  const window = {};
  const code = config ? source.replace(/window\.TRUWAY_CONFIG = \{[\s\S]*?\n\};/, "window.TRUWAY_CONFIG = " + JSON.stringify(config) + ";") : source;
  const cfg = runInNewContext(code, {
    location: new URL(url), URLSearchParams, window,
    localStorage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
      removeItem: (key) => stored.delete(key),
    },
  });
  return { cfg, stored };
}

test("placeholders count as missing configuration", () => {
  const placeholders = { api: "__API__", registry: "__REGISTRY__", donations: "__DONATIONS__", org: "__ORG__", reader: "__READER__", network: "testnet" };
  const { cfg } = load("http://localhost:8001/", { config: placeholders });
  assert.deepEqual([...cfg.missing], ["api", "registry", "donations", "org"]);
  assert.equal(cfg.api, null);
  assert.equal(cfg.reader, null);
});

test("real values are used as defaults", () => {
  const { cfg } = load("https://portal.example.org/", { config: REAL });
  assert.equal(cfg.api, REAL.api);
  assert.equal(cfg.registry, REAL.registry);
  assert.equal(cfg.donations, REAL.donations);
  assert.equal(cfg.org, REAL.org);
  assert.equal(cfg.reader, REAL.reader);
  assert.equal(cfg.missing.length, 0);
  assert.equal(cfg.overridden.length, 0);
});

test("URL parameters override, persist, and reset with =default", () => {
  const org = "GCUZNA6V4US562P2SNYHLID2FH2Z4GHF3AKWUNQJFMCQWN2D6FZBUPRI";
  const first = load("http://localhost:8001/?api=http://127.0.0.1:8787&org=" + org, { config: REAL });
  assert.equal(first.cfg.api, "http://127.0.0.1:8787");
  assert.equal(first.cfg.org, org);
  assert.deepEqual([...first.cfg.overridden], ["api", "org"]);
  const again = load("http://localhost:8001/", { config: REAL, entries: [...first.stored] });
  assert.equal(again.cfg.org, org);
  const reset = load("http://localhost:8001/?org=default&api=default", { config: REAL, entries: [...first.stored] });
  assert.equal(reset.cfg.org, REAL.org);
  assert.equal(reset.cfg.api, REAL.api);
});

test("invalid overrides are ignored and a new registry clears saved progress", () => {
  const { cfg } = load("http://localhost:8001/?api=javascript:alert(1)&contract=nope", { config: REAL });
  assert.equal(cfg.api, REAL.api);
  assert.equal(cfg.registry, REAL.registry);
  const other = "CCQA4TBJXJUE7BUNGNQVXC2EFZKBE3RYXU7DIZDT7AFX4UUZG6NGMQWB";
  const { stored } = load("http://localhost:8001/?contract=" + other, { config: REAL, entries: [["truway-identity-portal", "{}"]] });
  assert.equal(stored.get("truway-contract"), other);
  assert.equal(stored.has("truway-identity-portal"), false);
});
