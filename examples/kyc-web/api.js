// Client of the SEP-10 / SEP-12 backend (services/sep12-kyc).
// The JWT lives in memory only: it is never written to storage or shown.

// Backend origin override. The public site only uses its configured SEP service.
const DEFAULT_API = PORTAL_DEFAULTS.api;
const API_ORIGIN = (() => {
  if (PUBLIC_PORTAL) return DEFAULT_API;
  const q = new URLSearchParams(location.search).get("api");
  try {
    if (q === "default") localStorage.removeItem("truway-api");
    else if (q && /^https?:\/\/[^/]+$/.test(q)) localStorage.setItem("truway-api", q);
    return localStorage.getItem("truway-api") || DEFAULT_API;
  } catch { return q && /^https?:\/\/[^/]+$/.test(q) ? q : DEFAULT_API; }
})();

class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const session = { account: null, token: null };

function clearSession() { session.account = null; session.token = null; }

async function apiFetch(path, { method = "GET", body, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    if (!session.token) throw new ApiError(401, "NO_SESSION", "Inicia sesión con Rabet para continuar.");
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
    throw new ApiError(res.status, data.code || "HTTP_" + res.status, data.error || "El servicio rechazó la solicitud.");
  }
  return data;
}

// SEP-10: the backend issues a challenge, Rabet signs it, the backend returns a JWT.
// Same checks as services/sep12-kyc/probe/probe.js, with the API's own domain.
async function sep10Login(account) {
  const sdk = window.StellarSdk;
  if (!window.rabet) throw new Error("Rabet no está disponible en este navegador.");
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
  const signed = await window.rabet.sign(transaction, "testnet");
  if (!signed || !signed.xdr) throw signed || new Error("Rabet no devolvió la firma");
  const tx = sdk.TransactionBuilder.fromXDR(signed.xdr, network);
  if (!sdk.WebAuth.verifyTxSignedBy(tx, signingKey)) throw new Error("Falta la firma original del servidor.");
  const { token } = await apiFetch("/auth", { method: "POST", body: { transaction: signed.xdr }, auth: false });
  session.account = account;
  session.token = token;
  return token;
}

const sepType = (kind) => (kind === "Org" ? "organization" : "donor");

const api = {
  origin: API_ORIGIN,
  session,
  clearSession,
  login: sep10Login,
  customer: (kind, id) =>
    apiFetch("/customer?lang=es&" + (id ? "id=" + encodeURIComponent(id) : "type=" + sepType(kind))),
  putCustomer: (kind, fields, id) =>
    apiFetch("/customer", { method: "PUT", body: { type: sepType(kind), ...(id && { id }), ...fields } }),
  commitment: (id) => apiFetch("/demo/customer/commitment?id=" + encodeURIComponent(id)),
  review: (account) => apiFetch("/demo/reviews/" + encodeURIComponent(account)),
};
window.truwayApi = api;
