// Deployment settings for the portal (team Testnet instance on Render). The URL can override api, registry (?contract=),
// donations and org; the override is remembered and `=default` returns to these.
window.TRUWAY_CONFIG = {
  // Origin of the SEP-10 / SEP-12 service (services/sep12-kyc), without a trailing slash.
  api: "https://truway-kyc-api.onrender.com",
  // identity-registry contract (C…).
  registry: "CBYP4E4WI77LUWM6H2PQD7KIFJGBA6A7TRHSERHMYTIOVAPYNIDDXFWB",
  // verified-donations contract (C…).
  donations: "CACGUSMGPL6K3AI6VH5HA7B7YA4RIAHKMGR5RLJB6IO3ZHU23DZEB4TW",
  // Organisation account (G…) that the donations contract pays.
  org: "GCJ7KGW4OB6TJOBBM5GHEPHRZCVMZOTHVERI7GVNCYFK53HGGPSJL3NP",
  // Any funded Testnet account (G…) used as the source of read-only simulations. It signs nothing.
  reader: "GAP2ZHSAJRL73GYMQSXUFDTV3ADOL2JD7AXY2TK3U3PBTLFVK5W6UL3X",
  network: "testnet",
};
