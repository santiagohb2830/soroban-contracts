// truway. Portal de identidad: KYC (donors) and KYB (organisations) on
// identity-registry, Stellar testnet. The user signs in with SEP-10, the SEP-12
// backend stores the dossier encrypted, and only its salted hash reaches
// Stellar, signed with the user's Rabet wallet.

// Contracts and accounts come from config.js (see api.js: resolveConfig). The
// verifier console (port 8002) opens this portal with ?contract=C… so both work
// on the same instance; the choice is remembered and ?contract=default resets it.
const CONTRACT_ID = CFG.registry;
// verified-donations: donate() only succeeds when the donor (KYC) and the
// organisation (KYB) are verified in the registry above.
const DONATIONS_ID = CFG.donations;
// The organisation configured for this portal. The recipient actually paid is
// the one pinned in the donations contract (read from its storage below).
const CONFIG_ORG = CFG.org;
const XLM_SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const RPC_URL = "https://soroban-testnet.stellar.org";
const EXPERT = "https://stellar.expert/explorer/testnet";
// Read-only simulations need any funded source account to load a sequence
// number; it signs nothing.
const READER = CFG.reader;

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
let st = { step: 1, kind: "Donor", kindChosen: false, account: null, hash: null, tx: null };
try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
// A hash from before the SEP-12 backend has no dossier behind it: drop it.
if (st.hash && !st.customerId) { st.hash = null; st.tx = null; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
let entityName = null; // in memory only

// ---- signer: Rabet (real wallet) or a temporary Testnet key in this tab ----
// Both expose { type, name, publicKey, signXdr(xdr) } (api.js). Only the type is
// saved here; the Testnet-only demo secret has its own key in localStorage and
// Rabet keeps its own keys.
function activeSigner() {
  if (!st.account) return null;
  if (st.signer === "demo") {
    const s = truwayApi.storedDemoSigner();
    return s && s.publicKey === st.account ? s : null;
  }
  return window.rabet ? truwayApi.rabetSigner(st.account) : null;
}
// Before any account is connected the buttons name no wallet in particular.
const signerName = () => (st.signer === "demo" ? "tu cuenta de prueba" : st.signer === "rabet" ? "Rabet" : "tu cuenta");
function forgetAccount() {
  Object.assign(st, { account: null, signer: null, customerId: null, hash: null, tx: null, kindChosen: false, donation: null });
  truwayApi.clearSession(); save();
}
// A demo account whose key was forgotten or cleared cannot sign again: start over.
if (st.signer === "demo" && !truwayApi.storedDemoSigner()) forgetAccount();

// ---- navigation ----
// A step is done only when its outcome exists; the lookup (5) is always open.
const isDone = (n) => ({ 1: !!st.account, 2: !!st.account && !!st.kindChosen, 3: !!st.hash, 4: !!st.tx, 5: false })[n];
const canOpen = (n) => n === 1 || n === 5 || [...Array(n - 1)].every((_, i) => isDone(i + 1));
let shown = 0;
function placeIndicator() {
  const cur = document.querySelector(`#steps li[data-step="${st.step}"]`);
  if (cur) $("ind").style.transform = `translateY(${cur.offsetTop}px)`;
}
// focus: move keyboard and screen-reader focus to the new view's heading
// (not on first load, so the page does not jump).
function go(step, { focus = true } = {}) {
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
    const b = li.querySelector("button");
    b.setAttribute("aria-current", n === step ? "step" : "false");
    b.disabled = n !== step && !canOpen(n);
  });
  // On narrow screens the steps scroll sideways: keep the current one in sight.
  const side = document.querySelector(".side"), cur = document.querySelector("#steps li.cur");
  if (side && cur && side.scrollWidth > side.clientWidth) side.scrollLeft = cur.offsetLeft - (side.clientWidth - cur.offsetWidth) / 2;
  const doneCount = [1, 2, 3, 4].filter(isDone).length;
  $("prog").style.transform = `scaleX(${doneCount / 4})`;
  placeIndicator();
  window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  if (focus) { const h = document.querySelector(`.view[data-view="${step}"] h1`); if (h) h.focus({ preventScroll: true }); }
  if (step === 2) paintKind();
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
  if (st.signer !== "demo") {
    if (/lock/i.test(t)) return "Rabet está bloqueada: ábrela, escribe tu contraseña y vuelve a intentar.";
    if (/reject|denied|cancel/i.test(t)) return "Cancelaste la solicitud en Rabet.";
    if (/network|passphrase/i.test(t)) return "Cambia la red de Rabet a Testnet y vuelve a intentar.";
  }
  // Stellar SDK and browser errors arrive in English: say what happened in plain Spanish.
  if (/account not found|Account .* not found/i.test(t)) return "Esta cuenta aún no existe en Testnet. Vuelve al paso 1 para crearla.";
  if (/failed to fetch|networkerror|network error|load failed|timeout|status code 5\d\d|ECONN/i.test(t))
    return "La red de prueba de Stellar no respondió a tiempo. Espera unos segundos y vuelve a intentarlo.";
  if (/status code 429|rate limit/i.test(t)) return "La red de prueba de Stellar recibió demasiadas solicitudes. Espera un minuto y vuelve a intentarlo.";
  if (/HostError|Simulación fallida/.test(t)) return "Stellar rechazó la operación al simularla, así que no se envió nada. Recarga la página y vuelve a intentarlo.";
  return t;
}

// ---- Stellar helpers ----
// Public Soroban RPC sometimes drops one of several parallel reads; retry those, never contract errors.
async function simulate(method, args, source = READER, contract = CONTRACT_ID) {
  for (let attempt = 1; ; attempt++) {
    try { return await simulateOnce(method, args, source, contract); }
    catch (e) {
      if (attempt >= 3 || /Error\(Contract/.test(String(e && e.message))) throw e;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}
async function simulateOnce(method, args, source, contract) {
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
// Ledger of the last confirmed transaction, for the donation certificate.
let lastLedger = null;
async function invoke(method, args, staged = false, contract = CONTRACT_ID) {
  const signer = activeSigner();
  if (!signer) throw new Error("Conecta tu wallet en el paso 1.");
  const account = await server.getAccount(signer.publicKey);
  const tx = new S.TransactionBuilder(account, { fee: S.BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(new S.Contract(contract).call(method, ...args)).setTimeout(120).build();
  const prepared = await server.prepareTransaction(tx);
  if (staged) stage("sign", "active");
  const signed = await signer.signXdr(prepared.toXDR());
  if (staged) { stage("sign", "done"); stage("send", "active"); }
  const sent = await server.sendTransaction(S.TransactionBuilder.fromXDR(signed, PASSPHRASE));
  if (sent.status === "ERROR") throw new Error("La red rechazó la transacción");
  if (staged) { stage("send", "done"); stage("confirm", "active"); }
  for (let i = 0; i < 30; i++) {
    const r = await server.getTransaction(sent.hash);
    if (r.status === "SUCCESS") { lastLedger = r.ledger || null; if (staged) stage("confirm", "done"); return sent.hash; }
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
// Labels that name the signer ("Firmar con Rabet y enviar" / "… con tu cuenta de prueba").
function signerCopy() {
  document.querySelectorAll("[data-signer-label]").forEach((el) => (el.textContent = el.dataset.signerLabel.replace("{}", signerName())));
  $("stageSign").textContent = st.signer === "demo" ? "Firma en el navegador" : st.signer === "rabet" ? "Firma en Rabet" : "Firma";
}
// The extension injects window.rabet a moment after load.
function walletState() {
  const el = $("walletState"), label = el.querySelector("span");
  const demo = st.account && st.signer === "demo";
  if (st.account && !demo) {
    el.className = "wstate ok"; label.textContent = "Conectada · " + short(st.account);
    $("wallet").classList.add("ready"); $("connect").querySelector("span").textContent = "Cambiar";
  } else if (window.rabet) {
    el.className = "wstate ok"; label.textContent = "Extensión detectada";
    $("wallet").classList.toggle("ready", !demo); $("connect").querySelector("span").textContent = "Conectar";
  } else if (!rabetChecked) {
    el.className = "wstate"; label.textContent = "Buscando la extensión…";
  } else {
    el.className = "wstate no"; label.textContent = "No instalada";
    $("wallet").classList.remove("ready"); $("connect").querySelector("span").textContent = "Instalar Rabet";
  }
  // Without Rabet, the demo account is the main path.
  const ds = $("demoState"), dl = ds.querySelector("span");
  ds.className = "wstate" + (demo ? " ok" : "");
  dl.textContent = demo ? "Activa · " + short(st.account) + " · Testnet, sin dinero real" : "Cuenta de prueba de Testnet creada en tu navegador, sin dinero real";
  $("demoWallet").classList.toggle("ready", !!demo);
  $("demoConnect").classList.toggle("ghost", !!window.rabet && !demo);
  $("connect").classList.toggle("ghost", !(window.rabet && !demo));
  $("demoConnect").querySelector("span").textContent = demo ? "Continuar" : "Probar sin wallet";
  $("demoNote").hidden = !demo;
  signerCopy();
}
let rabetChecked = false;
window.addEventListener("load", () => setTimeout(() => { rabetChecked = true; walletState(); }, 900));

// Shared sign-in once a signer exists: fund, SEP-10, recover the dossier.
async function signIn(signer) {
  if (st.account !== signer.publicKey || st.signer !== signer.type) {
    st.tx = null; st.customerId = null; st.hash = null; st.donation = null; truwayApi.clearSession();
  }
  st.account = signer.publicKey; st.signer = signer.type; save(); showWho(); walletState();
  msg("msg1", signer.type === "demo" ? "Fondeando tu cuenta de prueba con Friendbot (Testnet)…" : "Conectado. Preparando tu cuenta de prueba…");
  await ensureFunded(st.account);
  if (truwayApi.session.account !== st.account) {
    truwayApi.clearSession();
    msg("msg1", signer.type === "demo"
      ? "Iniciando sesión (SEP-10): tu cuenta de prueba firma el desafío del servidor…"
      : "Firma en Rabet el inicio de sesión (SEP-10). No es una transacción ni cuesta nada.");
    await truwayApi.login(signer);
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
  msg("msg1", signer.type === "demo" ? "Sesión SEP-10 iniciada con tu cuenta de prueba." : "Sesión iniciada con tu wallet.", "ok");
  checkVerifier();
  go(2);
}
$("connect").onclick = async () => {
  clearMsg("msg1");
  if (!window.rabet) { $("noRabet").classList.add("on"); window.open("https://rabet.io", "_blank", "noopener"); return; }
  const btn = $("connect"); busy(btn, true);
  try {
    let signer;
    try { signer = await truwayApi.connectRabet(); }
    catch (e) {
      $("rabetHelp").classList.add("on"); $("rabetWhy").textContent = "Detalle de Rabet: " + errText(e);
      return;
    }
    $("rabetHelp").classList.remove("on");
    await signIn(signer);
  } catch (e) {
    msg("msg1", explain(e), "bad");
  } finally { busy(btn, false); }
};
$("retry").onclick = () => $("connect").click();
$("demoConnect").onclick = async () => {
  clearMsg("msg1");
  const btn = $("demoConnect"); busy(btn, true);
  try {
    const kept = st.signer === "demo" ? truwayApi.storedDemoSigner() : null;
    const signer = kept && kept.publicKey === st.account ? kept : truwayApi.createDemoSigner();
    await signIn(signer);
  } catch (e) {
    msg("msg1", explain(e), "bad");
  } finally { busy(btn, false); }
};
$("demoForget").onclick = () => {
  truwayApi.forgetDemoSigner();
  forgetAccount(); showWho(); walletState();
  $("verifierCard").hidden = true;
  msg("msg1", "Cuenta de prueba olvidada: su clave se borró de este navegador. Lo que registró en Testnet sigue siendo público.", "info");
  go(1);
};

// ---- 02 Kind ----
document.querySelectorAll(".choice").forEach((c) => (c.onclick = () => { st.kindChosen = true; setKind(c.dataset.kind); go(3); }));
function setKind(k) {
  if (st.kind !== k) { st.hash = null; st.tx = null; }
  st.kind = k; save();
  paintKind();
}
// Nothing looks chosen until the user picks a kind.
function paintKind() {
  document.querySelectorAll(".choice").forEach((c) => c.setAttribute("aria-pressed", !!st.kindChosen && c.dataset.kind === st.kind));
}

// ---- 03 Dossier (SEP-12) and hash ----
// The backend accepts only the published synthetic fixtures
// (services/sep12-kyc/fixtures/synthetic.json). It stores the dossier encrypted
// and returns the salted hash to submit; personal data never reaches Stellar.
const FIXTURES = {
  Donor: [
    { first_name: "Donante", last_name: "Demo", id_type: "CC", id_number: "DEMO-0001", email_address: "donante@example.invalid" },
    { first_name: "Donante", last_name: "Demo", id_type: "CC", id_number: "DEMO-0002", email_address: "donante@example.invalid" },
    { first_name: "Persona", last_name: "Sancionada", id_type: "CC", id_number: "DEMO-0666", email_address: "sancionada@example.invalid" },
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
if (![0, 1, 2].includes(st.fixture)) st.fixture = 0;

// The JWT is kept in memory, so a reload signs in again (Rabet asks; the demo account signs silently).
async function ensureSession() {
  if (truwayApi.session.token && truwayApi.session.account === st.account) return;
  const signer = activeSigner();
  if (!signer) throw new Error("Conecta tu wallet en el paso 1.");
  await truwayApi.login(signer);
}

function renderFields() {
  const org = st.kind === "Org";
  $("eb3").textContent = "Paso 3 de 5 · Registro " + (org ? "KYB" : "KYC");
  $("h3").textContent = org ? "Expediente de la organización" : "Expediente del donante";
  $("formTitle").textContent = org ? "Organización (KYB)" : "Donante (KYC)";
  $("switchKind").textContent = org ? "Cambiar a donante (KYC)" : "Cambiar a organización (KYB)";
  if (!FIXTURES[st.kind][st.fixture]) st.fixture = 0;
  const box = $("fields");
  box.innerHTML = "";
  FIXTURES[st.kind].forEach((fx, i) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "fixture" + (st.fixture === i ? " on" : "");
    card.setAttribute("aria-pressed", st.fixture === i);
    const title = document.createElement("b");
    title.textContent = "Expediente ficticio " + (i + 1) + (i === 1 ? " · para corregir un rechazo"
      : i === 2 ? " · aparece en una lista restrictiva ficticia" : "");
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
  if (!$("consent").checked) {
    msg("msg3", "Para continuar, marca la autorización de tratamiento de datos (Ley 1581 de 2012).", "bad");
    $("consent").focus();
    return;
  }
  const btn = $("toSign"); busy(btn, true);
  try {
    await ensureSession();
    msg("msg3", "Guardando el expediente cifrado (SEP-12)…");
    const { id } = await truwayApi.putCustomer(st.kind, FIXTURES[st.kind][st.fixture], st.customerId || undefined, true);
    const c = await truwayApi.commitment(id);
    if (c.contractId !== CONTRACT_ID) {
      throw new Error("El servicio de identidad usa otro contrato (" + short(c.contractId) + "). Recarga con ?contract=" + c.contractId);
    }
    if (c.account !== st.account) throw new Error("El expediente no corresponde a tu cuenta conectada.");
    st.customerId = id; st.hash = c.dataHash; st.revision = c.revision; st.hashVersion = c.hashVersion; save();
    const fx = FIXTURES[st.kind][st.fixture];
    entityName = st.kind === "Org" ? fx["organization.name"] : fx.first_name + " " + fx.last_name;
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
  if (!activeSigner()) { msg("msg4", "Primero conecta tu wallet en el paso 1.", "bad"); return; }
  if (!st.hash) { msg("msg4", "Genera tu huella en el paso 3.", "bad"); return; }
  const btn = $("submit"); busy(btn, true);
  try {
    // The dossier may have changed since step 3: re-read the commitment first.
    await ensureSession();
    const c = await truwayApi.commitment(st.customerId);
    if (c.contractId !== CONTRACT_ID) throw new Error("El servicio de identidad usa otro contrato. Vuelve al paso 3.");
    if (c.dataHash !== st.hash) { st.hash = c.dataHash; st.revision = c.revision; save(); renderSummary(); }
    msg("msg4", st.signer === "demo" ? "Firmando la solicitud con tu cuenta de prueba…" : "Revisa la ventana de Rabet y firma la solicitud…");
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
// "KYB verificado", like the badges of the donation card.
const BADGE_TEXT = { Pending: "pendiente", Verified: "verificado", Rejected: "rechazado", Revoked: "revocado" };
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
  renderPrivacy();
  renderDonation();
}
// Combined result: the dossier status from the backend (SEP-12) next to the
// record on Stellar, with the texts from services/sep12-kyc/INTEGRACION-ANDRES.md.
function combined(api, rec) {
  if (!api) return null;
  if (api.status === "ACCEPTED") return ["ok", "Identidad verificada. El expediente y el registro en Stellar coinciden."];
  // REJECTED (SEP-12) is what newer backends return for a rejected or revoked record; older ones send NEEDS_INFO.
  if (api.status === "REJECTED") {
    const what = rec && rec.status === "Revoked" ? "Revocada" : "Rechazada";
    return ["bad", api.message ? api.message.replace(/\.?$/, ".") : what + ". Corrige el expediente y vuelve a enviarlo."];
  }
  if (api.status === "NEEDS_INFO" && rec && (rec.status === "Rejected" || rec.status === "Revoked"))
    return ["bad", (rec.status === "Revoked" ? "Revocada" : "Rechazada") + ". Corrige el expediente y vuelve a enviarlo."];
  if (api.status === "NEEDS_INFO") return ["info", "Completa el expediente en el paso 3."];
  if (api.status === "PROCESSING" && api.message) return ["bad", "La revisión o el contrato no coincide: " + api.message + ". Recarga antes de firmar."];
  if (api.status === "PROCESSING" && rec && rec.status === "Pending") return ["info", "Solicitud pendiente de verificación."];
  if (api.status === "PROCESSING") return ["info", "Expediente guardado. Falta confirmar el registro en Stellar (paso 4)."];
  return null;
}
// SEP-12 statuses in plain Spanish, keeping the standard name visible.
const SEP12_TEXT = { NEEDS_INFO: "Faltan datos (NEEDS_INFO)", PROCESSING: "En revisión (PROCESSING)",
  ACCEPTED: "Aceptado (ACCEPTED)", REJECTED: "Rechazado (REJECTED)" };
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
    $("myVerifier").textContent = rec && rec.verifier
      ? "Verificador autorizado: " + short(rec.verifier) + ((await juryInfo()).verifier === rec.verifier ? " (verificador de demo para jurados)" : "")
      : "Verificador: en espera de revisión";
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
    $("apiStatus").textContent = api ? (SEP12_TEXT[api.status] || api.status) : st.customerId ? "sin consultar" : "sin expediente";
    // provided_fields (SEP-12): names and review state only, never the values.
    const provided = api && api.provided_fields ? Object.keys(api.provided_fields) : [];
    $("apiFields").textContent = provided.length
      ? provided.map((k) => (k === "consent_ley_1581" ? "Autorización Ley 1581" : LABELS_SEP9[k] || k)).join(", ")
      : "—";
    const c = combined(api, rec);
    if (c) msg("msg5", c[1], c[0]);
    else if (!rec) msg("msg5", "Esta cuenta aún no tiene registro. Completa los pasos 2 a 4.", "info");
    else if (rec.status === "Pending") msg("msg5", "Tu solicitud está en revisión. El verificador debe aprobarla.", "info");
    $("fix").hidden = !((rec && (rec.status === "Rejected" || rec.status === "Revoked")) || (api && api.status === "REJECTED"));
    await showApprovalRequest(rec);
    renderTimeline();
  } catch (e) { msg("msg5", explain(e), "bad"); }
  finally { busy(btn, false); }
};
// A pending record waits for a person with the verifier's wallet. The issue
// carries only the public address, kind and transaction, never dossier data.
const REPO = "https://github.com/santiagohb2830/soroban-contracts";
let jury = null;
async function juryInfo() {
  if (!jury) { try { jury = await truwayApi.jury(); } catch { return { enabled: false }; } }
  return jury;
}
async function showApprovalRequest(rec) {
  const pending = !!rec && rec.status === "Pending";
  $("ask").hidden = !pending;
  if (!pending) return;
  const kind = st.kind === "Org" ? "KYB" : "KYC";
  // Issue form fields are prefilled by id (.github/ISSUE_TEMPLATE/aprobar-kyc.yml).
  const params = { template: "aprobar-kyc.yml", title: "Aprobar " + kind + " " + st.account, address: st.account,
    kind: kind === "KYB" ? "KYB (organización)" : "KYC (donante)", ...(st.tx && { tx: EXPERT + "/tx/" + st.tx }) };
  $("askLink").href = REPO + "/issues/new?" + new URLSearchParams(params);
  $("juryBox").hidden = !((await juryInfo()).enabled && st.kind === "Donor");
}
// The jury code is published in the README; the backend re-checks everything before signing.
$("juryGo").onclick = async () => {
  const code = $("juryCode").value.trim();
  if (!code) { msg("msg5", "Escribe el código de jurado que está en el README.", "info"); $("juryCode").focus(); return; }
  const btn = $("juryGo"); busy(btn, true); clearMsg("msg5");
  try {
    await ensureSession();
    await truwayApi.approveAsJury(code);
    await $("check").onclick();
  } catch (e) {
    msg("msg5", e.status === 403 ? "Ese no es el código de jurado. Cópialo tal cual del README."
      : e.code === "SCREENING_HIT" ? "El filtro de listas restrictivas encontró una posible coincidencia (listas ficticias de sanciones y PEP). " +
        "El verificador automático no aprueba estos casos: lo decide una persona (puedes pedirlo abajo, en GitHub). " +
        "Para recorrer el resto de la demo, pulsa “Olvidar cuenta” en el paso 1 y empieza con el expediente 1."
      : explain(e), "bad");
  } finally { busy(btn, false); }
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
  if (r.screening) box.append(screeningNote(r.screening));
  box.hidden = false;
}
// Sanctions / PEP screening result for the verifier (fictitious lists in this demo).
const MATCH_TEXT = { name: "nombre", document: "documento" };
function screeningNote(sc) {
  const p = el("p", "proof " + (sc.clear ? "ok" : "bad"));
  if (sc.clear) p.textContent = "Listas restrictivas: sin coincidencias en " + sc.lists.length + " listas ficticias (sanciones y PEP).";
  else p.textContent = "Listas restrictivas: posible coincidencia en " + sc.hits.map((h) => h.listName + " (por " +
    h.match.map((m) => MATCH_TEXT[m] || m).join(" y ") + ")").join("; ") + ". Revisa con cuidado: lo normal es rechazar y pedir aclaración.";
  return p;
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
    msg("msgV", "Firma la decisión con " + signerName() + "…");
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
// ---- Small DOM helpers (all backend and chain data goes in as text) ----
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function link(href, text) {
  const a = el("a", "txlink", text);
  a.href = href; a.target = "_blank"; a.rel = "noopener";
  return a;
}
function sumList(rows) {
  const dl = el("dl", "sum");
  for (const [k, v] of rows) {
    const dd = el("dd");
    if (v instanceof Node) dd.append(v); else dd.textContent = v;
    dl.append(el("dt", "", k), dd);
  }
  return dl;
}
function frag(...parts) {
  const span = el("span");
  for (const p of parts) span.append(p instanceof Node ? p : document.createTextNode(p));
  return span;
}

// ---- Foundation trust: on-chain destination and public KYB profile ----
// verified-donations keeps { registry, organization, token } in its instance
// storage under Key::Config. Reading it straight from the ledger shows where the
// money goes without trusting this page or the backend.
const xget = (o, k) => (o && typeof o[k] === "function" ? o[k]() : o && o[k]);
let donationCfg = null;
function readDonationConfig() {
  if (!DONATIONS_ID) return Promise.reject(new Error("Falta configurar el contrato de donaciones (donations en config.js o ?donations=)."));
  if (!donationCfg) {
    donationCfg = (async () => {
      const res = await server.getLedgerEntries(new S.Contract(DONATIONS_ID).getFootprint());
      const entry = res.entries && res.entries[0];
      if (!entry) throw new Error("No encontramos el contrato de donaciones en Testnet.");
      const instance = xget(xget(xget(entry.val, "contractData"), "val"), "instance");
      const want = S.xdr.ScVal.scvVec([S.xdr.ScVal.scvSymbol("Config")]).toXDR("base64");
      for (const item of xget(instance, "storage") || []) {
        if (xget(item, "key").toXDR("base64") === want) return S.scValToNative(xget(item, "val"));
      }
      throw new Error("El contrato de donaciones no tiene configuración.");
    })().catch((e) => { donationCfg = null; throw e; });
  }
  return donationCfg;
}

// NIT check digit (DIAN, modulo 11): weights from the rightmost digit.
const NIT_WEIGHTS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
function nitCheck(nit) {
  const m = /^(\d{1,15})-(\d)$/.exec(String(nit || "").replace(/[.\s]/g, ""));
  if (!m) return null;
  const sum = m[1].split("").reverse().reduce((acc, d, i) => acc + Number(d) * NIT_WEIGHTS[i], 0);
  const r = sum % 11, expected = r < 2 ? r : 11 - r;
  return { ok: expected === Number(m[2]), expected };
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return hexOf(new Uint8Array(buf));
}
const sortedJson = (fields) => JSON.stringify(Object.fromEntries(Object.keys(fields).sort().map((k) => [k, fields[k]])));
// Recompute the commitment as services/sep12-kyc does: sha256 of
// JSON [scheme, contractId, account, kind, revision, salt, JSON(sorted fields)].
async function checkCommitment(prof, account, onChainHex) {
  const c = prof.commitment || {};
  const fields = c.fields || prof.fields || {};
  const preimage = JSON.stringify([c.scheme || c.hashVersion || "truway-sep12-v1", c.contractId, c.account, c.kind,
    Number(c.revision), c.salt, sortedJson(fields)]);
  const mine = await sha256Hex(preimage);
  const problems = [];
  if (c.contractId !== CONTRACT_ID) problems.push("se calculó para otro registro de identidad");
  if (c.account !== account) problems.push("corresponde a otra cuenta");
  if (c.kind !== "organization") problems.push("no es un expediente KYB");
  if (prof.fields && sortedJson(prof.fields) !== sortedJson(fields)) problems.push("los datos publicados no son los de la huella");
  if (!onChainHex) problems.push("no hay huella en Stellar");
  else if (mine !== onChainHex) problems.push("la huella recalculada no coincide con la de Stellar");
  return { ok: !problems.length, problems, mine, fields, algorithm: c.algorithm };
}

// SEP-1 domain check: the account's home_domain must publish this account in its own stellar.toml.
// It ties the on-chain identity to a website the foundation controls, as anchors and wallets do.
const HORIZON = "https://horizon-testnet.stellar.org";
const tomlString = (text, key) => { const m = new RegExp("^\\s*" + key + "\\s*=\\s*\"([^\"]*)\"", "m").exec(text); return m ? m[1] : null; };
const normName = (t) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const domainCache = new Map();
function checkDomain(account) {
  if (!domainCache.has(account)) domainCache.set(account, (async () => {
    const acc = await fetch(HORIZON + "/accounts/" + account).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const domain = acc && acc.home_domain;
    if (!domain) return { state: "none" };
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain)) return { state: "bad", domain };
    const url = "https://" + domain + "/.well-known/stellar.toml";
    let text;
    try {
      const r = await fetch(url, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
      if (!r.ok) throw new Error(String(r.status));
      text = (await r.text()).slice(0, 65536);
    } catch { return { state: "unreachable", domain, url }; }
    const list = /^\s*ACCOUNTS\s*=\s*\[([^\]]*)\]/m.exec(text);
    const accounts = list ? [...list[1].matchAll(/"(G[A-Z2-7]{55})"/g)].map((m) => m[1]) : [];
    return { state: accounts.includes(account) ? "ok" : "notlisted", domain, url,
      orgName: tomlString(text, "ORG_NAME"), orgUrl: tomlString(text, "ORG_URL") };
  })());
  return domainCache.get(account);
}
function domainRow(d, name) {
  if (d.state === "none") return el("span", "badge warn", "La cuenta no declara un dominio (home_domain)");
  if (d.state === "bad") return el("span", "badge bad", "Dominio no válido: " + d.domain);
  if (d.state === "unreachable") return frag(el("span", "mono", d.domain), " ", el("span", "badge warn", "No pudimos leer su stellar.toml"));
  if (d.state === "notlisted") return frag(link(d.url, d.domain), " ", el("span", "badge bad", "Su stellar.toml no incluye esta cuenta"));
  const sameName = !name || !d.orgName || normName(d.orgName) === normName(name);
  return frag(link("https://" + d.domain, d.domain), " ",
    el("span", "badge " + (sameName ? "ok" : "warn"), sameName ? "Su stellar.toml (SEP-1) declara esta cuenta" : "Declara la cuenta, pero con otro nombre: " + d.orgName),
    " ", link(d.url, "ver stellar.toml"));
}

// Latest organisation profile shown, for the donation certificate.
let trustInfo = null;
async function buildTrust(account, cfg) {
  const box = el("div", "trust");
  if (cfg) {
    if (CONFIG_ORG && cfg.organization !== CONFIG_ORG) {
      box.append(el("p", "alert", "Atención: el contrato de donaciones paga a " + cfg.organization +
        ", no a la organización configurada en este portal (" + CONFIG_ORG + "). El dinero irá a la dirección fijada en el contrato."));
    }
    if (CONTRACT_ID && cfg.registry !== CONTRACT_ID) {
      box.append(el("p", "alert", "Atención: el contrato de donaciones consulta otro registro de identidad (" + cfg.registry +
        ") y no el de este portal (" + CONTRACT_ID + "). Los estados KYC y KYB que ves aquí pueden no ser los que aplica."));
    }
    if (cfg.token !== XLM_SAC) box.append(el("p", "alert", "Atención: el contrato transfiere el token " + cfg.token + ", no XLM nativo."));
  }
  const [rec, prof, dom] = await Promise.all([
    getRecord(account).catch(() => null),
    truwayApi.organization(account).catch((e) => ({ error: e })),
    checkDomain(account),
  ]);
  const onChain = rec ? hexOf(rec.data_hash) : null;
  const verified = !!rec && rec.status === "Verified" && rec.kind === "Org";
  const info = { account, verified, status: rec ? rec.status : null, name: null, nit: null, nitOk: null, hashOk: false,
    domain: dom.state === "ok" ? dom.domain : null, screeningClear: null };
  const rows = [];
  let proof;
  if (prof && !prof.error) {
    const chk = await checkCommitment(prof, account, onChain);
    const f = chk.fields;
    info.name = f["organization.name"] || null; info.nit = f["organization.VAT_number"] || null; info.hashOk = chk.ok;
    const nit = nitCheck(info.nit);
    info.nitOk = nit ? nit.ok : null;
    box.append(el("p", "entity", info.name || "Organización sin nombre publicado"));
    rows.push(["NIT", frag(el("span", "mono", info.nit || "—"), " ",
      el("span", "badge " + (nit && nit.ok ? "ok" : "bad"),
        nit ? (nit.ok ? "Dígito de verificación DIAN válido" : "Dígito de verificación no válido (debería ser " + nit.expected + ")") : "Formato de NIT no válido"))]);
    rows.push(["Matrícula / registro", f["organization.registration_number"] || "—"]);
    rows.push(["Dirección", f["organization.registered_address"] || "—"]);
    rows.push(["Sitio web oficial", domainRow(dom, info.name)]);
    if (prof.screening) {
      info.screeningClear = prof.screening.clear;
      rows.push(["Listas restrictivas", el("span", "badge " + (prof.screening.clear ? "ok" : "bad"), prof.screening.clear
        ? "Sin coincidencias en " + prof.screening.lists.length + " listas (sanciones y PEP, ficticias)" : "Posible coincidencia: revisar")]);
    }
    proof = el("p", "proof " + (chk.ok ? "ok" : "bad"), chk.ok
      ? "Huella verificada en tu navegador: el SHA-256 recalculado con los datos publicados y su sal es igual al de Stellar."
      : "La huella no se pudo comprobar: " + chk.problems.join("; ") + ".");
    const det = el("details");
    det.append(el("summary", "", "Cómo se comprueba"),
      el("p", "", chk.algorithm || "sha256(JSON [esquema, contrato, cuenta, tipo, revisión, sal, JSON(campos ordenados)])"),
      el("span", "mono", "Recalculada: " + chk.mine), el("span", "mono", "En Stellar: " + (onChain || "—")));
    box._details = det;
  } else {
    box.append(el("p", "entity", short(account)));
    const notFound = prof && prof.error && prof.error.status === 404;
    proof = el("p", "proof", notFound
      ? "Sin perfil público: el servicio de identidad solo publica nombre y NIT de organizaciones con KYB verificado y huella coincidente."
      : "No pudimos consultar el perfil público (" + explain(prof && prof.error) + "). El estado en Stellar sigue siendo válido.");
  }
  const statusBadge = el("span", "badge " + (verified ? "ok" : rec ? "warn" : "bad"),
    rec ? (rec.kind === "Org" ? "KYB " : "KYC ") + (BADGE_TEXT[rec.status] || rec.status) : "Sin registro en Stellar");
  rows.push(["Estado en Stellar", statusBadge]);
  rows.push(["Verificador", rec && rec.verifier ? link(EXPERT + "/account/" + rec.verifier, short(rec.verifier)) : "—"]);
  rows.push(["Último cambio", rec && rec.updated_ledger ? link(EXPERT + "/ledger/" + rec.updated_ledger, "Ledger " + rec.updated_ledger) : "—"]);
  rows.push(["Cuenta", el("span", "mono", account)]);
  box.append(sumList(rows), proof);
  if (box._details) box.append(box._details);
  const links = el("div", "links");
  links.append(link(EXPERT + "/account/" + account, "Cuenta en Stellar Expert"),
    link(EXPERT + "/contract/" + CONTRACT_ID, "Registro de identidad"));
  if (cfg) links.append(link(EXPERT + "/contract/" + DONATIONS_ID, "Contrato de donaciones"));
  box.append(links);
  if (verified) {
    // The transaction that verified it, from the registry's events (best effort).
    addressEvents(account).then((evs) => {
      const v = evs.filter((e) => e.name === "identity_verified").pop();
      if (v) links.append(link(EXPERT + "/tx/" + v.tx, "Transacción de verificación"));
    }).catch(() => {});
  }
  if (cfg) trustInfo = info;
  box._info = info;
  return box;
}

// ---- Donation gated on KYC and KYB (verified-donations) ----
const DONATION_ERRORS = { 1: "El monto debe ser mayor que cero.",
  2: "Tu identidad de donante (KYC) aún no está verificada. No se movió ningún fondo.",
  3: "La organización (KYB) no está verificada. No se movió ningún fondo." };
const xlm = (stroops) => (Number(stroops) / 1e7).toLocaleString("es-CO", { maximumFractionDigits: 2 });
async function recipient() { try { return (await readDonationConfig()).organization; } catch { return CONFIG_ORG; } }
async function orgBalance(org) { return simulate("balance", [addrVal(org)], READER, XLM_SAC); }
let trustRun = 0;
async function renderTrustCard() {
  const run = ++trustRun, box = $("trustBox");
  let cfg = null;
  try { cfg = await readDonationConfig(); }
  catch (e) { box.replaceChildren(el("p", "alert", explain(e))); }
  const org = cfg ? cfg.organization : CONFIG_ORG;
  if (!org) return null;
  try {
    const card = await buildTrust(org, cfg);
    if (run !== trustRun) return org;
    if (cfg) card.prepend(el("p", "meta", "Destino fijado en el contrato: " + org));
    else card.prepend(el("p", "alert", "No pudimos leer el destino del contrato. Se muestra la organización configurada en el portal."));
    box.replaceChildren(card);
  } catch (e) { if (run === trustRun) box.replaceChildren(el("p", "alert", explain(e))); }
  return org;
}
async function renderDonation() {
  $("dContract").textContent = DONATIONS_ID ? short(DONATIONS_ID) : "sin configurar";
  $("donate").disabled = !DONATIONS_ID;
  $("certRow").hidden = !(st.donation && st.donation.donor === st.account);
  renderTrustCard();
  const org = await recipient();
  $("dOrg").textContent = org ? short(org) : "sin configurar";
  if (!org) return;
  try {
    const [orgOk, me, bal] = await Promise.all([
      simulate("is_verified", [addrVal(org), kindVal("Org")]),
      st.account ? simulate("is_verified", [addrVal(st.account), kindVal("Donor")]) : false,
      orgBalance(org),
    ]);
    $("dOrgState").textContent = orgOk ? "KYB verificado" : "KYB sin verificar";
    $("dOrgState").className = "badge " + (orgOk ? "ok" : "bad");
    $("dMeState").textContent = st.account ? (me ? "KYC verificado" : "KYC sin verificar") : "Conecta una cuenta en el paso 1";
    $("dMeState").className = "badge " + (me ? "ok" : st.account ? "bad" : "");
    $("dBalance").textContent = xlm(bal) + " XLM";
  } catch (e) { msg("msgD", explain(e), "bad"); }
}
$("donate").onclick = async () => {
  clearMsg("msgD");
  const amount = Number(String($("dAmount").value).replace(",", "."));
  if (!activeSigner()) { msg("msgD", "Primero conecta tu wallet o una cuenta de prueba en el paso 1.", "bad"); return; }
  if (!(amount > 0)) { msg("msgD", "Escribe un monto en XLM mayor que cero.", "bad"); return; }
  const btn = $("donate"); busy(btn, true);
  try {
    const org = await recipient();
    const before = await orgBalance(org);
    msg("msgD", st.signer === "demo" ? "Firmando la donación con tu cuenta de prueba…" : "Firma la donación en Rabet…");
    const stroops = BigInt(Math.round(amount * 1e7));
    const h = await invoke("donate", [addrVal(st.account), S.nativeToScVal(stroops, { type: "i128" })], false, DONATIONS_ID);
    const ledger = lastLedger;
    const after = await orgBalance(org);
    const cfg = await readDonationConfig().catch(() => null);
    const t = trustInfo && trustInfo.account === org ? trustInfo : null;
    st.donationTx = h;
    st.donation = { tx: h, ledger, amount, at: new Date().toISOString(), donor: st.account, signer: st.signer, org,
      orgName: t && t.name, orgNit: t && t.nit, nitOk: t && t.nitOk, hashOk: !!(t && t.hashOk), orgDomain: t && t.domain,
      registry: (cfg && cfg.registry) || CONTRACT_ID, donations: DONATIONS_ID, token: (cfg && cfg.token) || XLM_SAC };
    save();
    msg("msgD", "Donación enviada. La organización pasó de " + xlm(before) + " a " + xlm(after) + " XLM.", "ok");
    showTx("msgD", h);
    $("certRow").hidden = false;
    renderDonation();
  } catch (e) {
    const m = errText(e).match(/Error\(Contract, #(\d+)\)/);
    msg("msgD", m && DONATION_ERRORS[m[1]] ? DONATION_ERRORS[m[1]] : explain(e), "bad");
    // The contract just refused this identity: refresh the status card so it shows the revocation.
    if (m && m[1] === "2") $("check").click();
  } finally { busy(btn, false); }
};

// ---- Donation certificate (printable, demo only) ----
function renderCertificate(d) {
  const body = $("certBody");
  const head = el("header");
  const logo = el("img"); logo.src = "assets/truway-mark.svg"; logo.alt = "";
  head.append(logo, el("b", "", "truway"));
  const when = new Date(d.at).toLocaleString("es-CO", { dateStyle: "long", timeStyle: "short", timeZone: "America/Bogota" });
  const rows = [
    ["Donante", el("span", "mono", d.donor)],
    ["Firmada con", d.signer === "demo" ? "Cuenta de prueba de Testnet creada en el navegador" : "Wallet Rabet"],
    ["Fundación", d.orgName || "Sin perfil público"],
    ["NIT", d.orgNit ? d.orgNit + (d.nitOk ? " (dígito de verificación DIAN válido)" : d.nitOk === false ? " (dígito de verificación no válido)" : "") : "—"],
    ["Cuenta de la fundación", el("span", "mono", d.org)],
    ["Sitio web oficial", d.orgDomain ? d.orgDomain + " (su stellar.toml declara esta cuenta)" : "No comprobado"],
    ["Monto", d.amount.toLocaleString("es-CO", { maximumFractionDigits: 7 }) + " XLM de prueba"],
    ["Fecha", when + " (hora de Bogotá)"],
    ["Transacción", link(EXPERT + "/tx/" + d.tx, d.tx)],
    ["Ledger", d.ledger ? link(EXPERT + "/ledger/" + d.ledger, String(d.ledger)) : "—"],
    ["KYC del donante", "Verificado: el contrato solo transfiere si el donante tiene KYC verificado"],
    ["KYB de la fundación", "Verificado: el contrato solo transfiere si la organización tiene KYB verificado"],
    ["Huella KYB", d.hashOk ? "Recalculada en el navegador e igual a la de Stellar" : "No comprobada en el navegador"],
    ["Registro de identidad", link(EXPERT + "/contract/" + d.registry, d.registry)],
    ["Contrato de donaciones", link(EXPERT + "/contract/" + d.donations, d.donations)],
    ["Token", d.token === XLM_SAC ? "XLM nativo (" + d.token + ")" : d.token],
  ];
  body.replaceChildren(head,
    Object.assign(el("h2", "", "Constancia de donación verificada (demo Testnet)"), { id: "certTitle" }),
    el("p", "sub", "Generada por el portal a partir de una transacción confirmada en la red de prueba de Stellar. Cualquiera puede comprobarla en Stellar Expert."),
    sumList(rows),
    el("p", "legal", "Referencia informativa: el Estatuto Tributario regula las donaciones en sus artículos 125-2 (modalidades de las donaciones) " +
      "y 125-3 (certificación de la entidad donataria, firmada por revisor fiscal o contador). Esta constancia es una demostración en Testnet, " +
      "sin dinero real: no es un certificado de donación y no tiene validez tributaria."));
}
$("certOpen").onclick = () => {
  if (!st.donation) return;
  renderCertificate(st.donation);
  $("cert").showModal();
};
$("certPrint").onclick = () => window.print();
$("certClose").onclick = () => $("cert").close();

// ---- Privacy: who read my dossier, and erasure ----
function renderPrivacy() {
  $("privacyCard").hidden = !st.account;
  $("erase").hidden = !st.customerId;
  if (st.account && truwayApi.session.token && truwayApi.session.account === st.account) loadAudit(true);
}
async function loadAudit(quiet) {
  const box = $("auditBox"), btn = $("auditLoad");
  busy(btn, true);
  try {
    await ensureSession();
    const r = await truwayApi.audit();
    const mine = (r.entries || []).filter((e) => e.account === st.account);
    const head = el("p", "meta");
    head.append(el("span", "badge " + (r.chainValid ? "ok" : "bad"), r.chainValid ? "Registro encadenado íntegro" : "El registro encadenado no cuadra"),
      " " + (mine.length ? mine.length + (mine.length === 1 ? " consulta de tu expediente." : " consultas de tu expediente.") : "Nadie ha consultado tu expediente todavía."));
    const ol = el("ol", "timeline");
    for (const e of mine) {
      const li = el("li");
      li.append(el("b", "", new Date(e.at).toLocaleString("es-CO")),
        frag("Verificador ", link(EXPERT + "/account/" + e.verifier, short(e.verifier)), el("span", "mono", " · huella " + String(e.hash).slice(0, 12) + "…")));
      ol.append(li);
    }
    box.replaceChildren(head, ...(mine.length ? [ol] : []));
  } catch (e) {
    if (e.status === 404) { $("auditWrap").hidden = true; btn.hidden = true; }
    else if (!quiet) msg("msgP", explain(e), "bad");
  } finally { busy(btn, false); }
}
$("auditLoad").onclick = () => { clearMsg("msgP"); loadAudit(false); };
$("erase").onclick = async () => {
  clearMsg("msgP");
  if (!st.account) return;
  const ok = window.confirm("¿Eliminar tu expediente del servicio de identidad?\n\n" +
    "Se borran el expediente cifrado y su sal, y no se puede deshacer. En Stellar quedan solo la huella con sal y el estado: sin la sal, la huella no revela tus datos.");
  if (!ok) return;
  const btn = $("erase"); busy(btn, true);
  try {
    await ensureSession();
    await truwayApi.deleteCustomer(st.account);
    st.customerId = null; st.hash = null; save();
    $("erase").hidden = true;
    msg("msgP", "Expediente eliminado del servicio de identidad. En Stellar solo quedan la huella con sal y el estado, que no permiten reconstruir tus datos.", "ok");
    go(5);
  } catch (e) {
    if (e.status === 404) { st.customerId = null; st.hash = null; save(); $("erase").hidden = true; msg("msgP", "No había un expediente guardado para esta cuenta.", "info"); }
    else msg("msgP", explain(e), "bad");
  } finally { busy(btn, false); }
};

$("anyCheck").onclick = async () => {
  const addr = $("anyAddr").value.trim(), out = $("anyResult"), btn = $("anyCheck");
  if (!/^G[A-Z2-7]{55}$/.test(addr)) { out.replaceChildren(el("div", "msg on bad", "Escribe una dirección Stellar válida (empieza por G).")); return; }
  busy(btn, true); out.replaceChildren();
  try {
    const rec = await getRecord(addr);
    const box = el("div", "rcard");
    const status = el("div", "status"); status.append(el("b"), el("span"));
    const meta = el("p", "meta", rec
      ? "Huella: " + hexOf(rec.data_hash).slice(0, 16) + "… · " + (rec.verifier ? "Verificador " + short(rec.verifier) : "Sin verificador aún")
      : "Esta dirección nunca se ha registrado.");
    box.append(status, meta);
    paintStatus(status, rec, status.querySelector("span"));
    out.appendChild(box);
    if (rec && rec.kind === "Org") {
      const cfg = await readDonationConfig().catch(() => null);
      box.append(await buildTrust(addr, cfg && cfg.organization === addr ? cfg : null));
    }
    if (rec) {
      const evs = (await addressEvents(addr).catch(() => [])).filter((e) => EVENT_TEXT[e.name]);
      const ol = el("ol", "timeline");
      for (const e of evs) {
        const li = el("li", "ev " + e.name);
        li.append(el("b", "", EVENT_TEXT[e.name]), el("span", "", "Ledger " + e.ledger), link(EXPERT + "/tx/" + e.tx, "tx " + e.tx.slice(0, 10) + "…"));
        ol.appendChild(li);
      }
      if (evs.length) out.appendChild(ol);
    }
  } catch (e) { out.replaceChildren(el("div", "msg on bad", explain(e))); }
  finally { busy(btn, false); }
};
$("anyAddr").addEventListener("keydown", (e) => { if (e.key === "Enter") $("anyCheck").click(); });
// One click to the verified foundation, so nobody has to copy an address.
$("tryOrgRow").hidden = !CONFIG_ORG;
$("tryOrg").onclick = async () => { $("anyAddr").value = await recipient() || CONFIG_ORG; $("anyCheck").click(); };

// Landing seal: the foundation the contract pays, with what this browser could check about it.
async function renderHeroOrg() {
  try {
    const cfg = await readDonationConfig().catch(() => null);
    const org = cfg ? cfg.organization : CONFIG_ORG;
    if (!org) return;
    const card = await buildTrust(org, cfg);
    const i = card._info;
    if (!i || !i.verified) return;
    $("heroName").textContent = i.name || short(org);
    const facts = [["KYB verificado en Stellar", true]];
    if (i.nit) facts.push(["NIT " + i.nit + (i.nitOk ? " · dígito DIAN válido" : ""), !!i.nitOk]);
    facts.push([i.hashOk ? "Huella recalculada en tu navegador" : "Huella sin comprobar", i.hashOk]);
    if (i.domain) facts.push(["Sitio oficial: " + i.domain, true]);
    if (i.screeningClear) facts.push(["Sin coincidencias en listas restrictivas", true]);
    $("heroFacts").replaceChildren(...facts.map(([t, ok]) => el("span", "badge " + (ok ? "ok" : "warn"), t)));
    $("heroOrg").hidden = false;
  } catch { /* The seal is optional: the lookup in step 5 shows the details. */ }
}
$("heroOrg").onclick = () => { go(5); $("tryOrg").click(); };

addEventListener("resize", placeIndicator);

// ---- Configuration and server wake-up banners ----
const PARAM = { api: "api", registry: "contract", donations: "donations", org: "org" };
function configBanner() {
  const b = $("cfgBanner");
  if (CFG.missing.length) {
    b.className = "banner bad";
    b.replaceChildren(el("span", "", "Configuración incompleta: falta " + CFG.missing.map((n) => PARAM[n]).join(", ") +
      ". Complétala en config.js o en la URL (por ejemplo ?" + PARAM[CFG.missing[0]] + "=…)."));
    b.hidden = false;
  } else if (CFG.overridden.length) {
    // A remembered override changes where data goes: always make it visible.
    b.className = "banner warn";
    const reset = el("a", "linkbtn", "Volver a la configuración publicada");
    reset.href = "?" + CFG.overridden.map((n) => PARAM[n] + "=default").join("&");
    b.replaceChildren(el("span", "", "Configuración personalizada: " +
      CFG.overridden.map((n) => PARAM[n] + "=" + (n === "api" ? CFG[n] : short(CFG[n]))).join(", ") + "."), reset);
    b.hidden = false;
  }
}
// Free hosting sleeps when idle: ping the SEP-1 file and say so if it is slow.
let waking = false;
async function wakeServer() {
  const b = $("wake");
  if (!API_ORIGIN || waking) return;
  waking = true;
  const show = (cls, text, retry) => {
    b.className = "banner " + cls;
    const parts = [el("i", "dot"), el("span", "", text)];
    if (retry) { const r = el("button", "linkbtn", "Reintentar"); r.type = "button"; r.onclick = wakeServer; parts.push(r); }
    b.replaceChildren(...parts); b.hidden = false;
  };
  let shownSlow = false;
  const slow = setTimeout(() => { shownSlow = true; show("", "Despertando el servidor de verificación (hasta 1 minuto)…"); }, 2500);
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < 90000) {
      if (await truwayApi.ping(15000)) {
        clearTimeout(slow);
        if (shownSlow || !b.hidden) { show("ok", "Servidor de verificación listo."); setTimeout(() => (b.hidden = true), 5000); }
        return;
      }
      await new Promise((ok) => setTimeout(ok, 3000));
    }
    clearTimeout(slow);
    show("bad", "No pudimos contactar el servidor de verificación. La consulta pública en Stellar sigue funcionando.", true);
  } finally { waking = false; }
}

// ---- boot ----
setTimeout(() => document.body.classList.add("settled"), 1200);
$("contractLink").href = EXPERT + "/contract/" + CONTRACT_ID;
configBanner();
// The seal needs the identity service for the public KYB profile, so it waits for the wake-up.
wakeServer().finally(renderHeroOrg);
setKind(st.kind);
showWho();
walletState();
checkVerifier();
go(canOpen(st.step) ? st.step : 1, { focus: false });
