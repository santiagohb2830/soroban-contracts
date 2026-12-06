// Client of the SEP-10 / SEP-12 backend (services/sep12-kyc), the portal
// configuration and the two signers (Rabet or a temporary Testnet key).
// The JWT lives in memory only: it is never written to storage or shown.

// ---- configuration ----
// config.js sets the defaults. ?api= ?contract= ?donations= ?org= override them;
// the override is remembered in localStorage and `=default` removes it.
const CONFIG_SPECS = {
  api: { param: "api", key: "truway-api", re: /^https?:\/\/[^/?#\s]+$/ },
  registry: { param: "contract", key: "truway-contract", re: /^C[A-Z2-7]{55}$/ },
  donations: { param: "donations", key: "truway-donations", re: /^C[A-Z2-7]{55}$/ },
  org: { param: "org", key: "truway-org", re: /^G[A-Z2-7]{55}$/ },
};
function resolveConfig(raw, loc, store) {
  raw = raw || {};
  const params = new URLSearchParams(loc.search);
  // "__API__" and friends are unfilled placeholders, not values.
  const real = (v, re) => (typeof v === "string" && re.test(v.replace(/\/+$/, "")) ? v.replace(/\/+$/, "") : null);
  const out = { network: raw.network || "testnet", defaults: {}, overridden: [], missing: [] };
  for (const [name, spec] of Object.entries(CONFIG_SPECS)) {
    const def = real(raw[name], spec.re);
    const q = params.get(spec.param);
    const valid = q && spec.re.test(q) ? q : null;
    let stored = null;
    try {
      if (q === "default") store.removeItem(spec.key);
      else if (valid) {
        // Another registry means another set of records: forget the saved progress.
        if (name === "registry" && store.getItem(spec.key) !== valid) store.removeItem("truway-identity-portal");
        store.setItem(spec.key, valid);
      }
      stored = store.getItem(spec.key);
      if (stored && !spec.re.test(stored)) { store.removeItem(spec.key); stored = null; }
    } catch { stored = valid; }
    out.defaults[name] = def;
    out[name] = stored || def;
    if (stored && stored !== def) out.overridden.push(name);
    if (!out[name]) out.missing.push(name);
  }
  // Simulations only need a funded source account; the organisation is one.
  out.reader = real(raw.reader, /^G[A-Z2-7]{55}$/) || out.org;
  return out;
}

const CFG = resolveConfig(window.TRUWAY_CONFIG, location, (() => { try { return localStorage; } catch { return null; } })() || {
  getItem: () => null, setItem() {}, removeItem() {},
});
const API_ORIGIN = CFG.api;

class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

// The backend answers in English; the portal speaks plain Spanish. Known
// messages first, then a sentence per error code or HTTP status.
const ERROR_TEXT = {
  "An address cannot change its identity type": "Esta cuenta ya se registró con otro tipo de identidad (donante u organización). Vuelve al paso 2 y elige el mismo tipo.",
  "An active Stellar submission must be resolved before editing these fields": "Ya tienes una solicitud en revisión en Stellar. Espera la decisión del verificador antes de cambiar el expediente.",
  "Complete all required fields before submitting to Stellar": "Completa y guarda el expediente en el paso 3 antes de firmar.",
  "Another request updated this dossier. Retry with the current version": "Otra pestaña actualizó tu expediente al mismo tiempo. Vuelve a intentarlo.",
  "The Stellar record belongs to a different identity type": "Tu registro en Stellar es de otro tipo de identidad. Vuelve al paso 2 y elige el mismo tipo.",
  "No matching pending Stellar submission": "No hay una solicitud pendiente en Stellar que coincida con este expediente.",
  "The access log is busy. Retry the review": "El registro de accesos está ocupado. Vuelve a intentarlo en unos segundos.",
  "This demo accepts only the published synthetic fixtures": "Esta demostración solo acepta los datos de prueba publicados.",
  "A funded Stellar testnet account is required": "Tu cuenta aún no existe en Testnet. Espera unos segundos y vuelve a intentarlo.",
  "Unknown, expired or already consumed SEP-10 challenge": "El inicio de sesión (SEP-10) expiró. Vuelve a intentarlo.",
  "Invalid or expired SEP-10 challenge": "El inicio de sesión (SEP-10) expiró. Vuelve a intentarlo.",
  "No verified organization with a matching commitment": "Esta cuenta no tiene un perfil público de organización verificada.",
};
const CODE_TEXT = {
  UNAUTHORIZED: "Tu sesión expiró. Vuelve a intentarlo: la página iniciará sesión otra vez (SEP-10).",
  FORBIDDEN: "Esta cuenta no tiene permiso para esa acción.",
  NOT_FOUND: "No encontramos un expediente para esta cuenta en el servicio de identidad.",
  CONFLICT: "La solicitud choca con el estado actual de tu expediente. Recarga la página y vuelve a intentarlo.",
  RATE_LIMITED: "Demasiadas solicitudes seguidas. Espera un minuto y vuelve a intentarlo.",
  INVALID_REQUEST: "El servicio de identidad no aceptó la solicitud. Recarga la página y vuelve a intentarlo.",
  REQUEST_TOO_LARGE: "La solicitud es demasiado grande.",
  SERVICE_UNAVAILABLE: "El servicio de identidad no pudo consultar Stellar en este momento. Espera unos segundos y vuelve a intentarlo.",
};
const STATUS_CODE = { 400: "INVALID_REQUEST", 401: "UNAUTHORIZED", 403: "FORBIDDEN", 404: "NOT_FOUND", 409: "CONFLICT", 413: "REQUEST_TOO_LARGE",
  429: "RATE_LIMITED", 502: "SERVICE_UNAVAILABLE", 503: "SERVICE_UNAVAILABLE", 504: "SERVICE_UNAVAILABLE" };
function spanishError(status, code, message) {
  const key = String(message || "").replace(/\.$/, "");
  return ERROR_TEXT[key] || CODE_TEXT[code] || CODE_TEXT[STATUS_CODE[status]] || "El servicio de identidad rechazó la solicitud (error " + status + ").";
}

const session = { account: null, token: null };

function clearSession() { session.account = null; session.token = null; }

async function apiFetch(path, { method = "GET", body, auth = true } = {}) {
  if (!API_ORIGIN) throw new ApiError(0, "NO_CONFIG", "Falta configurar el servicio de identidad (api en config.js o ?api=).");
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    if (!session.token) throw new ApiError(401, "NO_SESSION", "Inicia sesión con tu wallet para continuar.");
    headers.Authorization = "Bearer " + session.token;
  }
  let res;
  try {
    res = await fetch(API_ORIGIN + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "OFFLINE", "No pudimos conectar con el servicio de identidad (" + API_ORIGIN + ").");
  }
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401) clearSession();
    throw new ApiError(res.status, data.code || "HTTP_" + res.status, spanishError(res.status, data.code, data.error));
  }
  return data;
}

// ---- signers: { type, name, publicKey, signXdr(xdr) -> signed xdr } ----
// Rabet is the real wallet. The demo signer is a Testnet-only key created in
// this browser: its secret stays in localStorage (this browser only, so it
// survives closing the tab) and is never shown. "Olvidar cuenta" deletes it.
const DEMO_KEY = "truway-demo-secret";
function rabetSigner(publicKey) {
  return {
    type: "rabet", name: "Rabet", publicKey,
    async signXdr(xdr) {
      if (!window.rabet) throw new Error("Rabet no está disponible en este navegador.");
      const res = await window.rabet.sign(xdr, "testnet");
      if (!res || !res.xdr) throw res || new Error("Rabet no devolvió la firma");
      return res.xdr;
    },
  };
}
async function connectRabet() {
  const res = await window.rabet.connect();
  if (!res || !res.publicKey) throw res || new Error("Rabet no devolvió una cuenta");
  return rabetSigner(res.publicKey);
}
function demoSigner(secret) {
  const sdk = window.StellarSdk;
  const kp = sdk.Keypair.fromSecret(secret);
  return {
    type: "demo", name: "tu cuenta de prueba", publicKey: kp.publicKey(),
    async signXdr(xdr) {
      const tx = sdk.TransactionBuilder.fromXDR(xdr, sdk.Networks.TESTNET);
      tx.sign(kp);
      return tx.toXDR();
    },
  };
}
function storedDemoSigner() {
  try {
    let s = localStorage.getItem(DEMO_KEY);
    // Accounts created before the key moved to localStorage lived in this tab only.
    if (!s && (s = sessionStorage.getItem(DEMO_KEY))) { localStorage.setItem(DEMO_KEY, s); sessionStorage.removeItem(DEMO_KEY); }
    return s ? demoSigner(s) : null;
  } catch { return null; }
}
function createDemoSigner() {
  const kp = window.StellarSdk.Keypair.random();
  try { localStorage.setItem(DEMO_KEY, kp.secret()); } catch {}
  return demoSigner(kp.secret());
}
function forgetDemoSigner() {
  try { localStorage.removeItem(DEMO_KEY); } catch {}
  try { sessionStorage.removeItem(DEMO_KEY); } catch {}
}

// SEP-10: the backend issues a challenge, the signer signs it, the backend returns a JWT.
// Same checks as services/sep12-kyc/probe/probe.js, with the API's own domain.
async function sep10Login(signer) {
  const sdk = window.StellarSdk;
  if (!signer) throw new Error("Conecta tu wallet en el paso 1.");
  if (!API_ORIGIN) throw new ApiError(0, "NO_CONFIG", "Falta configurar el servicio de identidad (api en config.js o ?api=).");
  const account = signer.publicKey;
  const toml = await fetch(API_ORIGIN + "/.well-known/stellar.toml").then((r) => r.text()).catch(() => "");
  const signingKey = /^SIGNING_KEY = "(G[A-Z2-7]{55})"$/m.exec(toml)?.[1];
  if (!signingKey) throw new ApiError(0, "OFFLINE", "No pudimos leer la configuración SEP-10 de " + API_ORIGIN + ".");
  const api = new URL(API_ORIGIN);
  const { transaction, network_passphrase: network } =
    await apiFetch("/auth?account=" + encodeURIComponent(account), { auth: false });
  if (network !== sdk.Networks.TESTNET) throw new Error("El desafío no es de la red de prueba (testnet).");
  const issued = sdk.WebAuth.readChallengeTx(transaction, signingKey, network, api.hostname, api.host);
  if (issued.clientAccountID !== account || !sdk.WebAuth.verifyTxSignedBy(issued.tx, signingKey)) {
    throw new Error("El desafío no corresponde a tu cuenta o al servidor esperado.");
  }
  const signedXdr = await signer.signXdr(transaction);
  const tx = sdk.TransactionBuilder.fromXDR(signedXdr, network);
  if (!sdk.WebAuth.verifyTxSignedBy(tx, signingKey)) throw new Error("Falta la firma original del servidor.");
  const { token } = await apiFetch("/auth", { method: "POST", body: { transaction: signedXdr }, auth: false });
  session.account = account;
  session.token = token;
  return token;
}

// Cold start check: true when the service answers its SEP-1 file in time.
async function ping(ms) {
  if (!API_ORIGIN) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(API_ORIGIN + "/.well-known/stellar.toml", { signal: ctrl.signal, cache: "no-store" });
    return r.ok && /SIGNING_KEY/.test(await r.text());
  } catch { return false; } finally { clearTimeout(timer); }
}

const sepType = (kind) => (kind === "Org" ? "organization" : "donor");

const api = {
  origin: API_ORIGIN,
  config: CFG,
  session,
  clearSession,
  login: sep10Login,
  ping,
  rabetSigner, connectRabet, storedDemoSigner, createDemoSigner, forgetDemoSigner,
  customer: (kind, id) =>
    apiFetch("/customer?lang=es&" + (id ? "id=" + encodeURIComponent(id) : "type=" + sepType(kind))),
  // The Ley 1581 consent travels with the dossier and is never dropped silently:
  // if the backend refuses it, the dossier is not saved.
  putCustomer: (kind, fields, id, consent) => {
    const body = { type: sepType(kind), ...(id && { id }), ...fields, ...(consent && { consent_ley_1581: "true" }) };
    return apiFetch("/customer", { method: "PUT", body });
  },
  deleteCustomer: (account) => apiFetch("/customer/" + encodeURIComponent(account), { method: "DELETE" }),
  commitment: (id) => apiFetch("/demo/customer/commitment?id=" + encodeURIComponent(id)),
  review: (account) => apiFetch("/demo/reviews/" + encodeURIComponent(account)),
  audit: () => apiFetch("/demo/audit"),
  jury: () => apiFetch("/demo/jury", { auth: false }),
  approveAsJury: (code) => apiFetch("/demo/jury/approve", { method: "POST", body: { code } }),
  organization: (account) => apiFetch("/organizations/" + encodeURIComponent(account), { auth: false }),
};
window.truwayApi = api;
