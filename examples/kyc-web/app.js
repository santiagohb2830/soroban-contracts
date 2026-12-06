// truway. Portal de identidad: KYC (donors) and KYB (organisations) on
// identity-registry, Stellar testnet. The user signs in with SEP-10, the SEP-12
// backend stores the dossier encrypted, and only its salted hash reaches
// Stellar, signed with the user's Rabet wallet.

// Testnet instance from deployments/testnet.json. The verifier console (port
// 8002) opens this portal with ?contract=C… so both work on the same instance;
// the choice is remembered, and ?contract=default goes back to this one.
const DEFAULT_CONTRACT = PORTAL_DEFAULTS.contract;
const CONTRACT_ID = (() => {
  const q = new URLSearchParams(location.search).get("contract");
  if (PUBLIC_PORTAL) return q && /^C[A-Z2-7]{55}$/.test(q) ? q : DEFAULT_CONTRACT;
  try {
    if (q === "default") localStorage.removeItem("truway-contract");
    else if (q && /^C[A-Z2-7]{55}$/.test(q)) {
      if (localStorage.getItem("truway-contract") !== q) localStorage.removeItem("truway-identity-portal");
      localStorage.setItem("truway-contract", q);
    }
    return localStorage.getItem("truway-contract") || DEFAULT_CONTRACT;
  } catch { return q && /^C[A-Z2-7]{55}$/.test(q) ? q : DEFAULT_CONTRACT; }
})();
// verified-donations: donate() only succeeds when the donor (KYC) and the
// organisation (KYB) are verified in the registry above. ?donations=C… overrides it.
const DEFAULT_DONATIONS = PORTAL_DEFAULTS.donations;
const DONATIONS_ID = (() => {
  const q = new URLSearchParams(location.search).get("donations");
  if (PUBLIC_PORTAL) return q && /^C[A-Z2-7]{55}$/.test(q) ? q : DEFAULT_DONATIONS;
  try {
    if (q === "default") localStorage.removeItem("truway-donations");
    else if (q && /^C[A-Z2-7]{55}$/.test(q)) localStorage.setItem("truway-donations", q);
    return localStorage.getItem("truway-donations") || DEFAULT_DONATIONS;
  } catch { return q && /^C[A-Z2-7]{55}$/.test(q) ? q : DEFAULT_DONATIONS; }
})();
// The organisation that verified-donations pays (fixed at deployment; the
// contract has no getter) and the native XLM token contract on testnet.
const DONATION_ORG = new URLSearchParams(location.search).get("org") || PORTAL_DEFAULTS.organization;
const XLM_SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const RPC_URL = "https://soroban-testnet.stellar.org";
const EXPERT = "https://stellar.expert/explorer/testnet";
// Read-only simulations need any funded source account to load a sequence
// number; it signs nothing. This is the demo admin of the instance.
const READER = PORTAL_DEFAULTS.reader;

// `?motion=on` keeps the animations on a machine with reduced motion enabled
// (Windows "Animation effects" off), e.g. for a live presentation. It is remembered.
const qs = new URLSearchParams(location.search).get("motion");
try { if (qs === "on") localStorage.setItem("truway-motion", "on"); if (qs === "off") localStorage.removeItem("truway-motion"); } catch {}
let forceMotion = false;
try { forceMotion = localStorage.getItem("truway-motion") === "on"; } catch {}
if (forceMotion) document.documentElement.classList.add("force-motion");
const reducedMotion = () => !forceMotion && matchMedia("(prefers-reduced-motion: reduce)").matches;

const S = window.StellarSdk;
const Rpc = S.rpc || S.SorobanRpc;
const server = new Rpc.Server(RPC_URL);
const PASSPHRASE = S.Networks.TESTNET;
const $ = (id) => document.getElementById(id);
const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "—");

// ---- state (personal fields are never stored, only the hash) ----
const KEY = "truway-identity-portal";
let st = { step: 1, kind: "Org", kindChosen: false, account: null, hash: null, tx: null };
try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
// A hash from before the SEP-12 backend has no dossier behind it: drop it.
if (st.hash && !st.customerId) { st.hash = null; st.tx = null; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
let entityName = null; // in memory only

// ---- navigation ----
// A step is done only when its outcome exists; the lookup (5) is always open.
const isDone = (n) => ({ 1: !!st.account, 2: !!st.account && !!st.kindChosen, 3: !!st.hash, 4: !!st.tx, 5: false })[n];
const canOpen = (n) => n === 1 || n === 5 || [...Array(n - 1)].every((_, i) => isDone(i + 1));
let shown = 0;
function placeIndicator() {
  const cur = document.querySelector(`#steps li[data-step="${st.step}"]`);
  if (cur) $("ind").style.transform = `translateY(${cur.offsetTop}px)`;
}
function go(step) {
  const back = step < shown;
  st.step = step; shown = step; save();
  document.querySelectorAll(".view").forEach((v) => {
    const on = +v.dataset.view === step;
    v.classList.remove("on", "back");
    v.classList.remove("settled");
    if (on) {
      void v.offsetWidth; v.classList.add("on"); if (back) v.classList.add("back");
      clearTimeout(v._settle); v._settle = setTimeout(() => v.classList.add("settled"), 1200);
    }
  });
  document.querySelectorAll("#steps li").forEach((li) => {
    const n = +li.dataset.step;
    li.className = n === step ? "cur" : canOpen(n) ? "done" : "";
    const t = li.querySelector(".tick");
    t.textContent = "✓"; t.classList.toggle("on", n !== step && isDone(n));
    li.querySelector("button").setAttribute("aria-current", n === step ? "step" : "false");
  });
  const doneCount = [1, 2, 3, 4].filter(isDone).length;
  $("prog").style.transform = `scaleX(${doneCount / 4})`;
  placeIndicator();
  window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  if (step === 3) renderFields();
  if (step === 4) renderSummary();
  if (step === 5) renderMine();
}
document.querySelectorAll("#steps li").forEach((li) => {
  li.querySelector("button").onclick = () => { const n = +li.dataset.step; if (canOpen(n)) go(n); };
});
$("home").onclick = (e) => { e.preventDefault(); go(1); };
$("navLookup").onclick = () => { go(5); $("anyAddr").focus(); };
document.querySelectorAll("[data-goto-lookup]").forEach((b) => (b.onclick = $("navLookup").onclick));

function msg(id, text, kind = "info") {
  const el = $(id);
  el.textContent = text; el.className = "msg"; void el.offsetWidth; el.className = "msg on " + kind;
  if (kind === "bad") { const c = el.closest(".card"); if (c) { c.classList.remove("shake"); void c.offsetWidth; c.classList.add("shake"); } }
}
function clearMsg(id) { $(id).className = "msg"; }
function busy(btn, on) { btn.classList.toggle("busy", on); btn.disabled = on; }

// ---- errors ----
const ERRORS = { 1: "No autorizado.", 2: "Esa dirección no es un verificador autorizado.", 3: "Esa dirección no tiene registro.",
  4: "Esta cuenta ya tiene un registro pendiente o verificado.", 5: "Ese cambio de estado no está permitido.",
  6: "Un verificador no puede decidir sobre su propia identidad.", 7: "El registro ya fue inicializado.", 8: "El registro no está inicializado." };
function errText(e) {
  if (!e) return "Error desconocido";
  if (typeof e === "string") return e;
  const t = e.message || e.error || e.reason || e.detail;
  if (t) return typeof t === "string" ? t : errText(t);
  try { return JSON.stringify(e); } catch { return String(e); }
}
function explain(e) {
  const t = errText(e), m = t.match(/Error\(Contract, #(\d+)\)/);
  if (m) return ERRORS[m[1]] || "Error del contrato #" + m[1];
  if (/lock/i.test(t)) return "Rabet está bloqueada: ábrela, escribe tu contraseña y vuelve a intentar.";
  if (/reject|denied|cancel/i.test(t)) return "Cancelaste la solicitud en Rabet.";
  if (/network|passphrase/i.test(t)) return "Cambia la red de Rabet a Testnet y vuelve a intentar.";
  return t;
}

// ---- Stellar helpers ----
async function simulate(method, args, source = READER, contract = CONTRACT_ID) {
  const account = await server.getAccount(source);
  const tx = new S.TransactionBuilder(account, { fee: S.BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(new S.Contract(contract).call(method, ...args)).setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  if (!Rpc.Api.isSimulationSuccess(sim)) throw new Error(sim.error || "Simulación fallida");
  return S.scValToNative(sim.result.retval);
}
function stage(name, state) {
  const li = document.querySelector(`#stages li[data-s="${name}"]`);
  if (li) li.className = state || "";
}
function resetStages() { ["sign", "send", "confirm"].forEach((n) => stage(n, "")); }
async function invoke(method, args, staged = false, contract = CONTRACT_ID) {
  const account = await server.getAccount(st.account);
  const tx = new S.TransactionBuilder(account, { fee: S.BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(new S.Contract(contract).call(method, ...args)).setTimeout(120).build();
  const prepared = await server.prepareTransaction(tx);
  if (staged) stage("sign", "active");
  const res = await window.rabet.sign(prepared.toXDR(), "testnet");
  if (!res || !res.xdr) throw res || new Error("Rabet no devolvió la firma");
  if (staged) { stage("sign", "done"); stage("send", "active"); }
  const sent = await server.sendTransaction(S.TransactionBuilder.fromXDR(res.xdr, PASSPHRASE));
  if (sent.status === "ERROR") throw new Error("La red rechazó la transacción");
  if (staged) { stage("send", "done"); stage("confirm", "active"); }
  for (let i = 0; i < 30; i++) {
    const r = await server.getTransaction(sent.hash);
    if (r.status === "SUCCESS") { if (staged) stage("confirm", "done"); return sent.hash; }
    if (r.status === "FAILED") throw new Error("La transacción falló");
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  throw new Error("Sin confirmación todavía. Revisa en unos segundos.");
}
const addrVal = (a) => new S.Address(a).toScVal();
const kindVal = (k) => S.xdr.ScVal.scvVec([S.xdr.ScVal.scvSymbol(k)]);
const enumName = (v) => (Array.isArray(v) ? v[0] : v);
async function getRecord(addr) {
  const r = await simulate("get_record", [addrVal(addr)]);
  return r ? { ...r, status: enumName(r.status), kind: enumName(r.kind) } : null;
}
// Friendbot funds new testnet accounts, so first-time users never meet it.
async function ensureFunded(addr) {
  try { await server.getAccount(addr); return; } catch {}
  const r = await fetch("https://friendbot.stellar.org/?addr=" + encodeURIComponent(addr));
  if (!r.ok) { try { await server.getAccount(addr); return; } catch {} throw new Error("No pudimos fondear tu cuenta de prueba. Intenta de nuevo."); }
}

// ---- 01 Connect ----
function showWho() {
  $("who").textContent = short(st.account);
  $("who").classList.toggle("on", !!st.account);
}
// The extension injects window.rabet a moment after load.
function walletState() {
  const el = $("walletState"), label = el.querySelector("span");
  if (st.account) {
    el.className = "wstate ok"; label.textContent = "Conectada · " + short(st.account);
    $("wallet").classList.add("ready"); $("connect").querySelector("span").textContent = "Cambiar";
  } else if (window.rabet) {
    el.className = "wstate ok"; label.textContent = "Extensión detectada";
    $("wallet").classList.add("ready"); $("connect").querySelector("span").textContent = "Conectar";
  } else {
    el.className = "wstate no"; label.innerHTML = 'No instalada · <a href="https://rabet.io" target="_blank" rel="noopener">instalar</a>';
    $("wallet").classList.remove("ready"); $("connect").querySelector("span").textContent = "Instalar Rabet";
  }
}
window.addEventListener("load", () => setTimeout(walletState, 900));
$("connect").onclick = async () => {
  clearMsg("msg1");
  if (!window.rabet) { $("noRabet").classList.add("on"); window.open("https://rabet.io", "_blank", "noopener"); return; }
  const btn = $("connect"); busy(btn, true);
  try {
    let res;
    try {
      res = await window.rabet.connect();
      if (!res || !res.publicKey) throw res || new Error("Rabet no devolvió una cuenta");
    } catch (e) {
      $("rabetHelp").classList.add("on"); $("rabetWhy").textContent = "Detalle de Rabet: " + errText(e);
      return;
    }
    $("rabetHelp").classList.remove("on");
    if (st.account !== res.publicKey) { st.tx = null; st.customerId = null; st.hash = null; truwayApi.clearSession(); }
    st.account = res.publicKey; save(); showWho(); walletState();
    msg("msg1", "Conectado. Preparando tu cuenta de prueba…");
    await ensureFunded(st.account);
    if (truwayApi.session.account !== st.account) {
      truwayApi.clearSession();
      msg("msg1", "Firma en Rabet el inicio de sesión (SEP-10). No es una transacción ni cuesta nada.");
      await truwayApi.login(st.account);
    }
    // Reconnecting the same account elsewhere: recover its dossier from the backend.
    if (!st.customerId) {
      try {
        const c = await truwayApi.customer(st.kind);
        if (c.id) {
          const cm = await truwayApi.commitment(c.id);
          st.customerId = c.id; st.kind = cm.type === "organization" ? "Org" : "Donor"; st.kindChosen = true;
          st.hash = cm.dataHash; st.revision = cm.revision; st.hashVersion = cm.hashVersion;
          setKind(st.kind);
        }
        save();
      } catch {}
    }
    msg("msg1", "Sesión iniciada con tu wallet.", "ok");
    checkVerifier();
    go(2);
  } catch (e) {
    msg("msg1", explain(e), "bad");
  } finally { busy(btn, false); }
};
$("retry").onclick = () => $("connect").click();

// ---- 02 Kind ----
document.querySelectorAll(".choice").forEach((c) => (c.onclick = () => { setKind(c.dataset.kind); st.kindChosen = true; save(); go(3); }));
function setKind(k) {
  if (st.kind !== k) { st.hash = null; st.tx = null; }
  st.kind = k; save();
  document.querySelectorAll(".choice").forEach((c) => c.setAttribute("aria-pressed", c.dataset.kind === k));
}

// ---- 03 Dossier (SEP-12) and hash ----
// The backend accepts only the published synthetic fixtures
// (services/sep12-kyc/fixtures/synthetic.json). It stores the dossier encrypted
// and returns the salted hash to submit; personal data never reaches Stellar.
const FIXTURES = {
  Donor: [
    { first_name: "Donante", last_name: "Demo", id_type: "CC", id_number: "DEMO-0001", email_address: "donante@example.invalid" },
    { first_name: "Donante", last_name: "Demo", id_type: "CC", id_number: "DEMO-0002", email_address: "donante@example.invalid" },
  ],
  Org: [
    { "organization.name": "Fundación Semillas de Paz (ficticia)", "organization.VAT_number": "900123456-8",
      "organization.registration_number": "S0098765", "organization.registered_address": "Carrera 7 # 40-62, Bogotá (dirección ficticia)" },
    { "organization.name": "Fundación Semillas de Paz (ficticia)", "organization.VAT_number": "900654321-0",
      "organization.registration_number": "S0098765", "organization.registered_address": "Carrera 7 # 40-62, Bogotá (dirección ficticia)" },
  ],
};
const LABELS_SEP9 = {
  first_name: "Nombre", last_name: "Apellido", id_type: "Tipo de documento", id_number: "Número de documento",
  email_address: "Correo", "organization.name": "Organización", "organization.VAT_number": "NIT",
  "organization.registration_number": "Matrícula / registro", "organization.registered_address": "Dirección",
};
if (st.fixture !== 0 && st.fixture !== 1) st.fixture = 0;

// The JWT is kept in memory, so a reload asks Rabet to sign in again.
async function ensureSession() {
  if (truwayApi.session.token && truwayApi.session.account === st.account) return;
  if (!st.account || !window.rabet) throw new Error("Conecta tu wallet en el paso 1.");
  await truwayApi.login(st.account);
}

function renderFields() {
  const org = st.kind === "Org";
  $("eb3").textContent = "Paso 3 de 5 / Registro " + (org ? "KYB" : "KYC");
  $("h3").textContent = org ? "Expediente de la organización" : "Expediente del donante";
  $("formTitle").textContent = org ? "Organización (KYB)" : "Donante (KYC)";
  $("switchKind").textContent = org ? "Donante (KYC)" : "Organización (KYB)";
  const box = $("fields");
  box.innerHTML = "";
  FIXTURES[st.kind].forEach((fx, i) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "fixture" + (st.fixture === i ? " on" : "");
    card.setAttribute("aria-pressed", st.fixture === i);
    const title = document.createElement("b");
    title.textContent = "Datos de prueba " + (i + 1) + (i === 1 ? " · corrección" : "");
    const dl = document.createElement("dl");
    for (const [k, v] of Object.entries(fx)) {
      const dt = document.createElement("dt"); dt.textContent = LABELS_SEP9[k] || k;
      const dd = document.createElement("dd"); dd.textContent = v;
      dl.append(dt, dd);
    }
    card.append(title, dl);
    card.onclick = () => { st.fixture = i; st.hash = null; st.tx = null; save(); renderFields(); };
    box.appendChild(card);
  });
  const h = $("hash");
  h.classList.toggle("live", !!st.hash);
  h.textContent = st.hash || "El servicio de identidad calcula la huella al guardar el expediente";
}
$("switchKind").onclick = () => { setKind(st.kind === "Org" ? "Donor" : "Org"); renderFields(); };

$("toSign").onclick = async () => {
  clearMsg("msg3");
  const btn = $("toSign"); busy(btn, true);
  try {
    await ensureSession();
    msg("msg3", "Guardando el expediente cifrado (SEP-12)…");
    const { id } = await truwayApi.putCustomer(st.kind, FIXTURES[st.kind][st.fixture], st.customerId || undefined);
    const c = await truwayApi.commitment(id);
    if (c.contractId !== CONTRACT_ID) {
      throw new Error("El servicio de identidad usa otro contrato (" + short(c.contractId) + "). Recarga con ?contract=" + c.contractId);
    }
    if (c.account !== st.account) throw new Error("El expediente no corresponde a tu cuenta conectada.");
    st.customerId = id; st.hash = c.dataHash; st.revision = c.revision; st.hashVersion = c.hashVersion; save();
    entityName = st.kind === "Org" ? FIXTURES.Org[st.fixture]["organization.name"] : "Donante Demo";
    renderFields();
    msg("msg3", "Expediente guardado. Revisión " + c.revision + ".", "ok");
    setTimeout(() => go(4), 500);
  } catch (e) {
    msg("msg3", explain(e), "bad");
  } finally { busy(btn, false); }
};

// ---- 04 Sign and send ----
function renderSummary() {
  if (!st.tx) resetStages(); else ["sign", "send", "confirm"].forEach((n) => stage(n, "done"));
  $("sKind").textContent = st.kind === "Org" ? "Organización · KYB (submit_kyb)" : "Donante · KYC (submit_kyc)";
  $("sAddr").textContent = st.account || "Conecta tu wallet";
  $("sHash").textContent = st.hash ? st.hash + (st.revision ? "  (revisión " + st.revision + ")" : "") : "—";
  $("sContract").textContent = CONTRACT_ID;
}
$("submit").onclick = async () => {
  clearMsg("msg4");
  if (!st.account || !window.rabet) { msg("msg4", "Primero conecta tu wallet en el paso 1.", "bad"); return; }
  if (!st.hash) { msg("msg4", "Genera tu huella en el paso 3.", "bad"); return; }
  const btn = $("submit"); busy(btn, true);
  try {
    // The dossier may have changed since step 3: re-read the commitment first.
    await ensureSession();
    const c = await truwayApi.commitment(st.customerId);
    if (c.contractId !== CONTRACT_ID) throw new Error("El servicio de identidad usa otro contrato. Vuelve al paso 3.");
    if (c.dataHash !== st.hash) { st.hash = c.dataHash; st.revision = c.revision; save(); renderSummary(); }
    msg("msg4", "Revisa la ventana de Rabet y firma la solicitud…");
    const bytes = new Uint8Array(st.hash.match(/../g).map((h) => parseInt(h, 16)));
    const method = st.kind === "Org" ? "submit_kyb" : "submit_kyc";
    resetStages();
    st.tx = await invoke(method, [addrVal(st.account), S.nativeToScVal(bytes, { type: "bytes" })], true); save();
    msg("msg4", "Registro enviado a Stellar. Queda pendiente de revisión.", "ok");
    setTimeout(() => go(5), 700);
  } catch (e) {
    document.querySelectorAll("#stages li.active").forEach((li) => (li.className = "fail"));
    msg("msg4", explain(e), "bad");
  } finally { busy(btn, false); }
};

// ---- 05 Status, verifier panel and public lookup ----
const LABELS = { Pending: "PENDIENTE", Verified: "VERIFICADA", Rejected: "RECHAZADA", Revoked: "REVOCADA" };
function paintStatus(el, rec, kindEl) {
  const s = rec ? rec.status : null;
  el.className = "status " + (s || ""); void el.offsetWidth; el.classList.add("flash");
  el.querySelector("b").textContent = s ? LABELS[s] : "SIN REGISTRO";
  if (kindEl) kindEl.textContent = rec ? (rec.kind === "Org" ? "Organización / KYB" : "Donante / KYC") : "";
}
function renderMine() {
  $("myAddr").textContent = st.account ? short(st.account) : "conecta tu wallet";
  $("entity").textContent = entityName || (st.kind === "Org" ? "Tu organización" : "Tu registro");
  $("evidence").href = st.tx ? EXPERT + "/tx/" + st.tx : EXPERT + "/contract/" + CONTRACT_ID;
  $("mine").hidden = !st.account;
  if (st.account) $("check").click();
  renderDonation();
}
// Combined result: the dossier status from the backend (SEP-12) next to the
// record on Stellar, with the texts from services/sep12-kyc/INTEGRACION-ANDRES.md.
function combined(api, rec) {
  if (!api) return null;
  if (api.status === "ACCEPTED") return ["ok", "Identidad verificada. El expediente y el registro en Stellar coinciden."];
  if (api.status === "NEEDS_INFO" && rec && (rec.status === "Rejected" || rec.status === "Revoked"))
    return ["bad", (rec.status === "Revoked" ? "Revocada" : "Rechazada") + ". Corrige el expediente y vuelve a enviarlo."];
  if (api.status === "NEEDS_INFO") return ["info", "Completa el expediente en el paso 3."];
  if (api.status === "PROCESSING" && api.message) return ["bad", "La revisión o el contrato no coincide: " + api.message + ". Recarga antes de firmar."];
  if (api.status === "PROCESSING" && rec && rec.status === "Pending") return ["info", "Solicitud pendiente de verificación."];
  if (api.status === "PROCESSING") return ["info", "Expediente guardado. Falta confirmar el registro en Stellar (paso 4)."];
  return null;
}
const hexOf = (bytes) => Array.from(bytes || [], (b) => b.toString(16).padStart(2, "0")).join("");
$("check").onclick = async () => {
  if (!st.account) return;
  const btn = $("check"); busy(btn, true); clearMsg("msg5");
  $("fix").hidden = true;
  try {
    const rec = await getRecord(st.account);
    paintStatus($("status"), rec, $("stKind"));
    const seal = $("seal"), verified = rec && rec.status === "Verified";
    if (verified && !seal.classList.contains("on")) { seal.classList.add("on"); }
    if (!verified) seal.classList.remove("on");
    $("myVerifier").textContent = rec && rec.verifier ? "Verificador autorizado: " + short(rec.verifier) : "Verificador: en espera de revisión";
    // Hash on Stellar vs the hash the backend committed for this dossier.
    const onChain = rec ? hexOf(rec.data_hash) : null;
    $("hChain").textContent = onChain || "—";
    $("hApi").textContent = st.hash ? st.hash + (st.revision ? "  (revisión " + st.revision + ", " + (st.hashVersion || "") + ")" : "") : "—";
    $("hMatch").textContent = onChain && st.hash ? (onChain === st.hash ? "Coinciden" : "No coinciden") : "—";
    $("hMatch").className = "badge " + (onChain && st.hash ? (onChain === st.hash ? "ok" : "bad") : "");
    let api = null;
    if (st.customerId) {
      try { await ensureSession(); api = await truwayApi.customer(st.kind, st.customerId); }
      catch (e) {
        if (e.status === 503) msg("msg5", "No pudimos comprobar Stellar desde el servicio. Reintenta; no asumas que está verificada.", "bad");
        else if (e.status !== 401) msg("msg5", explain(e), "bad");
      }
    }
    $("apiStatus").textContent = api ? api.status : st.customerId ? "sin consultar" : "sin expediente";
    const c = combined(api, rec);
    if (c) msg("msg5", c[1], c[0]);
    else if (!rec) msg("msg5", "Esta cuenta aún no tiene registro. Completa los pasos 2 a 4.", "info");
    else if (rec.status === "Pending") msg("msg5", "Tu solicitud está en revisión. El verificador debe aprobarla.", "info");
    $("fix").hidden = !(rec && (rec.status === "Rejected" || rec.status === "Revoked"));
    renderTimeline();
  } catch (e) { msg("msg5", explain(e), "bad"); }
  finally { busy(btn, false); }
};
// Rejected or revoked: switch to the other fixture (the correction) and resubmit.
$("fix").onclick = () => { st.fixture = st.fixture === 0 ? 1 : 0; st.hash = null; st.tx = null; save(); go(3); };

// ---- Evidence on Stellar: the registry's events for this address ----
const EVENT_TEXT = { identity_submitted: "Solicitud registrada", identity_verified: "Verificada",
  identity_rejected: "Rechazada", identity_revoked: "Revocada" };
async function addressEvents(addr) {
  // Soroban RPC scans a bounded window per request and returns a cursor, so
  // page forward from about a week back (its retention) to the latest ledger.
  const latest = (await server.getLatestLedger()).sequence;
  const topic = new S.Address(addr).toScVal().toXDR("base64");
  const filters = [{ type: "contract", contractIds: [CONTRACT_ID], topics: [["*", topic]] }];
  const ledgerOf = (cursor) => Number(BigInt(cursor.split("-")[0]) >> 32n);
  const found = [];
  let req = null;
  for (const back of [120000, 60000, 17280, 2000]) {
    try { req = await server.getEvents({ startLedger: Math.max(1, latest - back), filters, limit: 100 }); break; }
    catch { req = null; }
  }
  if (!req) throw new Error("No pudimos leer los eventos de Stellar.");
  for (let page = 0; page < 40; page++) {
    found.push(...(req.events || []));
    if (!req.cursor || ledgerOf(req.cursor) >= latest) break;
    req = await server.getEvents({ cursor: req.cursor, filters, limit: 100 });
  }
  return found.map((ev) => ({
    name: S.scValToNative(ev.topic[0]),
    ledger: ev.ledger,
    at: ev.ledgerClosedAt,
    tx: ev.txHash,
    value: S.scValToNative(ev.value),
  }));
}
async function renderTimeline() {
  const list = $("timeline");
  if (!st.account) return;
  list.innerHTML = "<li class='muted'>Leyendo eventos de Stellar…</li>";
  try {
    const evs = (await addressEvents(st.account)).filter((e) => EVENT_TEXT[e.name]);
    list.innerHTML = "";
    if (!evs.length) { list.innerHTML = "<li class='muted'>Aún no hay eventos para tu cuenta en este contrato.</li>"; return; }
    for (const e of evs) {
      const li = document.createElement("li");
      li.className = "ev " + e.name;
      const b = document.createElement("b"); b.textContent = EVENT_TEXT[e.name];
      const meta = document.createElement("span");
      const when = e.at ? new Date(e.at).toLocaleString("es-CO") : "";
      const who = e.value && e.value.verifier ? " · verificador " + short(e.value.verifier) : "";
      meta.textContent = "Ledger " + e.ledger + (when ? " · " + when : "") + who;
      const a = document.createElement("a");
      a.href = EXPERT + "/tx/" + e.tx; a.target = "_blank"; a.rel = "noopener"; a.className = "txlink";
      a.textContent = "tx " + e.tx.slice(0, 10) + "…";
      li.append(b, meta, a);
      list.appendChild(li);
    }
  } catch (e) { list.innerHTML = ""; const li = document.createElement("li"); li.className = "muted"; li.textContent = explain(e); list.appendChild(li); }
}

async function checkVerifier() {
  if (!st.account) return;
  try { $("verifierCard").hidden = !(await simulate("is_verifier", [addrVal(st.account)])); } catch { $("verifierCard").hidden = true; }
}
// The verifier signs in with its own SEP-10 session; the backend only hands
// over the dossier that matches a pending submission on Stellar.
function renderReview(r) {
  const box = $("vReview");
  box.innerHTML = "";
  if (!r) { box.hidden = true; return; }
  const dl = document.createElement("dl");
  dl.className = "sum";
  const rows = [["Tipo", r.commitment.type === "organization" ? "Organización · KYB" : "Donante · KYC"],
    ["Revisión", String(r.commitment.revision)], ["Huella", r.commitment.dataHash]];
  for (const [k, v] of Object.entries(r.fields || {})) rows.push([LABELS_SEP9[k] || k, String(v)]);
  for (const [k, v] of rows) {
    const dt = document.createElement("dt"); dt.textContent = k;
    const dd = document.createElement("dd"); dd.textContent = v;
    if (k === "Huella") dd.className = "mono";
    dl.append(dt, dd);
  }
  const note = document.createElement("p");
  note.className = "meta";
  note.textContent = r.commitment.linked ? "La huella coincide con la solicitud pendiente en Stellar." : "La huella no coincide con Stellar.";
  box.append(dl, note);
  box.hidden = false;
}
async function loadReview(addr) {
  await ensureSession();
  const r = await truwayApi.review(addr);
  renderReview(r);
  return r;
}
$("vLoad").onclick = async () => {
  const addr = $("vAddr").value.trim(), btn = $("vLoad");
  clearMsg("msgV");
  if (!/^G[A-Z2-7]{55}$/.test(addr)) { msg("msgV", "Escribe una dirección Stellar válida (empieza por G).", "bad"); return; }
  busy(btn, true);
  try {
    await loadReview(addr);
    msg("msgV", "Expediente cargado. Revísalo antes de decidir.", "info");
  } catch (e) {
    renderReview(null);
    const t = e.status === 409 ? "Esa dirección no tiene una solicitud pendiente que coincida con su expediente."
      : e.status === 404 ? "Esa dirección no tiene expediente en el servicio de identidad." : explain(e);
    msg("msgV", t, "bad");
  } finally { busy(btn, false); }
};
document.querySelectorAll("[data-decide]").forEach((b) => (b.onclick = async () => {
  const addr = $("vAddr").value.trim(), decision = b.dataset.decide;
  clearMsg("msgV");
  if (!/^G[A-Z2-7]{55}$/.test(addr)) { msg("msgV", "Escribe una dirección Stellar válida (empieza por G).", "bad"); return; }
  busy(b, true);
  try {
    // Refresh right before signing: the dossier must still match the pending request.
    if (decision !== "revoke") {
      try { await loadReview(addr); }
      catch (e) { if (e.status === 409 || e.status === 404) throw new Error("No hay una solicitud pendiente que coincida. Carga el expediente otra vez."); throw e; }
    }
    msg("msgV", "Firma la decisión en Rabet…");
    const h = await invoke(decision, [addrVal(st.account), addrVal(addr)]);
    const done = { verify: "verificada", reject: "rechazada", revoke: "revocada" }[decision];
    renderReview(null);
    const rec = await getRecord(addr).catch(() => null);
    msg("msgV", "Identidad " + done + ". Estado en Stellar: " + (rec ? LABELS[rec.status] : "—") + ".", "ok");
    showTx("msgV", h);
  } catch (e) { msg("msgV", explain(e), "bad"); }
  finally { busy(b, false); }
}));
// Appends a Stellar Expert link for a confirmed transaction under a message.
function showTx(id, hash) {
  const a = document.createElement("a");
  a.href = EXPERT + "/tx/" + hash; a.target = "_blank"; a.rel = "noopener"; a.className = "txlink";
  a.textContent = "Ver transacción " + hash.slice(0, 10) + "… en Stellar Expert";
  $(id).appendChild(document.createElement("br"));
  $(id).appendChild(a);
}
// ---- Donation gated on KYC and KYB (verified-donations) ----
const DONATION_ERRORS = { 1: "El monto debe ser mayor que cero.",
  2: "Tu identidad de donante (KYC) aún no está verificada. No se movió ningún fondo.",
  3: "La organización (KYB) no está verificada. No se movió ningún fondo." };
const xlm = (stroops) => (Number(stroops) / 1e7).toLocaleString("es-CO", { maximumFractionDigits: 2 });
async function orgBalance() { return simulate("balance", [addrVal(DONATION_ORG)], READER, XLM_SAC); }
async function renderDonation() {
  $("dOrg").textContent = short(DONATION_ORG);
  $("dContract").textContent = short(DONATIONS_ID);
  try {
    const [org, me, bal] = await Promise.all([
      simulate("is_verified", [addrVal(DONATION_ORG), kindVal("Org")]),
      st.account ? simulate("is_verified", [addrVal(st.account), kindVal("Donor")]) : false,
      orgBalance(),
    ]);
    $("dOrgState").textContent = org ? "KYB verificada" : "KYB sin verificar";
    $("dOrgState").className = "badge " + (org ? "ok" : "bad");
    $("dMeState").textContent = me ? "KYC verificado" : "KYC sin verificar";
    $("dMeState").className = "badge " + (me ? "ok" : "bad");
    $("dBalance").textContent = xlm(bal) + " XLM";
  } catch (e) { msg("msgD", explain(e), "bad"); }
}
$("donate").onclick = async () => {
  clearMsg("msgD");
  const amount = Number(String($("dAmount").value).replace(",", "."));
  if (!st.account || !window.rabet) { msg("msgD", "Primero conecta tu wallet en el paso 1.", "bad"); return; }
  if (!(amount > 0)) { msg("msgD", "Escribe un monto en XLM mayor que cero.", "bad"); return; }
  const btn = $("donate"); busy(btn, true);
  try {
    const before = await orgBalance();
    msg("msgD", "Firma la donación en Rabet…");
    const stroops = BigInt(Math.round(amount * 1e7));
    const h = await invoke("donate", [addrVal(st.account), S.nativeToScVal(stroops, { type: "i128" })], false, DONATIONS_ID);
    const after = await orgBalance();
    st.donationTx = h; save();
    msg("msgD", "Donación enviada. La organización pasó de " + xlm(before) + " a " + xlm(after) + " XLM.", "ok");
    showTx("msgD", h);
    renderDonation();
  } catch (e) {
    const m = errText(e).match(/Error\(Contract, #(\d+)\)/);
    msg("msgD", m && DONATION_ERRORS[m[1]] ? DONATION_ERRORS[m[1]] : explain(e), "bad");
  } finally { busy(btn, false); }
};
$("anyCheck").onclick = async () => {
  const addr = $("anyAddr").value.trim(), out = $("anyResult"), btn = $("anyCheck");
  if (!/^G[A-Z2-7]{55}$/.test(addr)) { out.innerHTML = '<div class="msg on bad">Escribe una dirección Stellar válida (empieza por G).</div>'; return; }
  busy(btn, true); out.innerHTML = "";
  try {
    const rec = await getRecord(addr);
    const box = document.createElement("div");
    box.className = "rcard";
    box.innerHTML = '<div class="status"><b></b><span></span></div><p class="meta"></p>';
    paintStatus(box.firstChild, rec, box.querySelector("span"));
    box.querySelector(".meta").textContent = rec
      ? "Huella: " + Array.from(rec.data_hash, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16) + "… · " +
        (rec.verifier ? "Verificador " + short(rec.verifier) : "Sin verificador aún")
      : "Esta dirección nunca se ha registrado.";
    out.appendChild(box);
    if (rec) {
      const evs = (await addressEvents(addr).catch(() => [])).filter((e) => EVENT_TEXT[e.name]);
      const ol = document.createElement("ol"); ol.className = "timeline";
      for (const e of evs) {
        const li = document.createElement("li"); li.className = "ev " + e.name;
        const b = document.createElement("b"); b.textContent = EVENT_TEXT[e.name];
        const m = document.createElement("span"); m.textContent = "Ledger " + e.ledger;
        const a = document.createElement("a"); a.href = EXPERT + "/tx/" + e.tx; a.target = "_blank"; a.rel = "noopener";
        a.className = "txlink"; a.textContent = "tx " + e.tx.slice(0, 10) + "…";
        li.append(b, m, a); ol.appendChild(li);
      }
      if (evs.length) out.appendChild(ol);
    }
  } catch (e) { out.innerHTML = '<div class="msg on bad"></div>'; out.firstChild.textContent = explain(e); }
  finally { busy(btn, false); }
};
$("anyAddr").addEventListener("keydown", (e) => { if (e.key === "Enter") $("anyCheck").click(); });

addEventListener("resize", placeIndicator);

// ---- boot ----
setTimeout(() => document.body.classList.add("settled"), 1200);
$("contractLink").href = EXPERT + "/contract/" + CONTRACT_ID;
setKind(st.kind);
showWho();
checkVerifier();
go(canOpen(st.step) ? st.step : 1);
