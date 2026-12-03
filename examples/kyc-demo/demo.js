// Verifier console (back office) for identity-registry on Stellar testnet: the
// terminal side of docs/demo-kyc-paso-a-paso.md. It prepares an instance with
// admin and verifier keys generated here (testnet only), lists the requests
// sent from the client portal (port 8001) and lets the verifier decide.

const RPC_URL = "https://soroban-testnet.stellar.org";
const EXPERT = "https://stellar.expert/explorer/testnet";
// Any deployed identity-registry instance: its WASM is already on testnet, so a
// new instance is created from the same code without compiling anything.
const REFERENCE = "CCH3E7DYLWERETQ27VDT32ADJVGM7TWHWZOSQCOF3NDFZQLHTH57CEX4";
const PORTAL_PORT = 8001;

const S = window.StellarSdk;
const Rpc = S.rpc || S.SorobanRpc;
const server = new Rpc.Server(RPC_URL);
const PASS = S.Networks.TESTNET;
const $ = (id) => document.getElementById(id);
const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "—");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isG = (a) => /^G[A-Z2-7]{55}$/.test(a);
const ERR = { 1: "Unauthorized", 2: "NotVerifier", 3: "NotFound", 4: "AlreadySubmitted", 5: "InvalidStatus",
              6: "SelfVerification", 7: "AlreadyInitialized", 8: "NotInitialized" };
const ERR_ES = { 1: "Solo el admin puede hacerlo", 2: "Esa cuenta no es verificadora", 3: "La cuenta no tiene registro",
                 4: "Ya tiene un registro pendiente o verificado", 5: "Ese cambio de estado no está permitido",
                 6: "Un verificador no decide sobre sí mismo", 7: "El contrato ya estaba inicializado", 8: "El contrato no está inicializado" };
const STATUS_ES = { Pending: "PENDIENTE", Verified: "VERIFICADA", Rejected: "RECHAZADA", Revoked: "REVOCADA" };

// ---------- state ----------
const KEY = "truway-verifier-console";
let st = { v: 1, admin: null, verifier: null, contract: null, fromLedger: null, ready: false, log: [] };
try { const saved = JSON.parse(localStorage.getItem(KEY) || "{}"); if (saved.v === 1) st = { ...st, ...saved }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
const pub = (secret) => S.Keypair.fromSecret(secret).publicKey();
const A = () => st.admin && pub(st.admin);
const V = () => st.verifier && pub(st.verifier);
const signer = (secret) => { const kp = S.Keypair.fromSecret(secret); return { pub: kp.publicKey(), sign: async (tx) => { tx.sign(kp); return tx; } }; };
const portalUrl = () => `${location.protocol}//${location.hostname}:${PORTAL_PORT}/?contract=${st.contract || ""}`;

// ---------- Stellar helpers ----------
function errText(e) {
  if (!e) return "Error desconocido";
  if (typeof e === "string") return e;
  const t = e.message || e.error || e.reason;
  if (t) return typeof t === "string" ? t : errText(t);
  try { return JSON.stringify(e); } catch { return String(e); }
}
const codeOf = (t) => { const m = String(t).match(/Error\(Contract, #(\d+)\)/); return m ? +m[1] : null; };
const addr = (a) => new S.Address(a).toScVal();
const kind = (k) => S.xdr.ScVal.scvVec([S.xdr.ScVal.scvSymbol(k)]);
const enumName = (v) => (Array.isArray(v) ? v[0] : v);
const hex = (u8) => Array.from(u8 || [], (b) => b.toString(16).padStart(2, "0")).join("");

async function fund(pubkey) {
  try { await server.getAccount(pubkey); return; } catch {}
  await fetch("https://friendbot.stellar.org/?addr=" + encodeURIComponent(pubkey));
  for (let i = 0; i < 10; i++) { try { await server.getAccount(pubkey); return; } catch { await sleep(1000); } }
  throw new Error("Friendbot no fondeó " + short(pubkey));
}
async function build(sourcePub, op) {
  const acc = await server.getAccount(sourcePub);
  return new S.TransactionBuilder(acc, { fee: S.BASE_FEE, networkPassphrase: PASS }).addOperation(op).setTimeout(120).build();
}
// Simulates first: a contract error is reported without sending anything.
async function exec(sg, op) {
  const tx = await build(sg.pub, op);
  const sim = await server.simulateTransaction(tx);
  if (!Rpc.Api.isSimulationSuccess(sim)) return { ok: false, code: codeOf(sim.error), error: String(sim.error || "simulación fallida") };
  const signed = await sg.sign(Rpc.assembleTransaction(tx, sim).build());
  const sent = await server.sendTransaction(signed);
  if (sent.status === "ERROR") return { ok: false, error: "La red rechazó la transacción" };
  for (let i = 0; i < 40; i++) {
    const r = await server.getTransaction(sent.hash);
    if (r.status === "SUCCESS") return { ok: true, hash: sent.hash, ret: r.returnValue, ledger: r.ledger };
    if (r.status === "FAILED") return { ok: false, hash: sent.hash, error: "La transacción falló" };
    await sleep(1000);
  }
  return { ok: false, hash: sent.hash, error: "Sin confirmación todavía" };
}
const call = (sg, method, args) => exec(sg, new S.Contract(st.contract).call(method, ...args));
async function read(method, args) {
  const tx = await build(A(), new S.Contract(st.contract).call(method, ...args));
  const sim = await server.simulateTransaction(tx);
  if (!Rpc.Api.isSimulationSuccess(sim)) throw new Error(sim.error || "simulación fallida");
  return S.scValToNative(sim.result.retval);
}
async function getRecord(a) {
  const r = await read("get_record", [addr(a)]);
  return r ? { ...r, status: enumName(r.status), kind: enumName(r.kind) } : null;
}
const why = (res) => (res.code ? ERR_ES[res.code] + " (#" + res.code + ")" : res.error);

// ---------- UI: log, instance, prep ----------
function log(label, res) {
  st.log.unshift({ label, hash: res && res.hash, err: res && !res.ok ? (res.code ? "#" + res.code + " " + ERR[res.code] : "error") : null });
  st.log = st.log.slice(0, 40); save(); renderLog();
}
function renderLog() {
  const ol = $("log"); ol.innerHTML = "";
  if (!st.log.length) { ol.innerHTML = '<li class="empty">Aún no hay transacciones.</li>'; return; }
  for (const e of st.log) {
    const li = document.createElement("li"); if (e.err) li.className = "err";
    const b = document.createElement("b"); b.textContent = e.label; li.appendChild(b);
    if (e.hash) { const a = document.createElement("a"); a.href = EXPERT + "/tx/" + e.hash; a.target = "_blank"; a.rel = "noopener"; a.textContent = e.hash.slice(0, 8) + "…"; li.appendChild(a); }
    else if (e.err) { const s = document.createElement("span"); s.textContent = e.err; li.appendChild(s); }
    ol.appendChild(li);
  }
}
function renderInstance() {
  const set = (role, value, link) => {
    const li = document.querySelector(`#actors li[data-role="${role}"]`);
    li.classList.toggle("on", !!value);
    const old = li.querySelector("[data-addr]");
    const el = document.createElement(value ? "a" : "span");
    el.className = "mono"; el.dataset.addr = ""; el.textContent = value ? short(value) : old.textContent;
    if (value) { el.href = link; el.target = "_blank"; el.rel = "noopener"; }
    old.replaceWith(el);
  };
  set("contract", st.contract, EXPERT + "/contract/" + st.contract);
  set("admin", A(), EXPERT + "/account/" + A());
  set("verifier", V(), EXPERT + "/account/" + V());
  ["openPortal", "openPortal2"].forEach((id) => ($(id).href = portalUrl()));
}
function prep(html, state) {
  $("prep").className = "prep " + (state || ""); $("prepText").innerHTML = html; $("prepRetry").hidden = state !== "error";
}
function busy(btn, on) { btn.classList.toggle("busy", on); btn.disabled = on; }

// ---------- setup in the background ----------
async function setup() {
  try {
    st.admin = st.admin || S.Keypair.random().secret(); st.verifier = st.verifier || S.Keypair.random().secret(); save();
    prep("Creando las cuentas del admin y de Fecolsure…");
    await Promise.all([fund(A()), fund(V())]); renderInstance();
    if (!st.contract) {
      prep("Desplegando el contrato identity-registry…");
      const wasm = await server.getContractWasmByContractId(REFERENCE);
      const op = S.Operation.createCustomContract({ address: new S.Address(A()), wasmHash: S.hash(wasm), salt: S.Keypair.random().rawPublicKey() });
      const res = await exec(signer(st.admin), op);
      if (!res.ok) throw new Error("No se pudo desplegar: " + res.error);
      st.contract = S.Address.fromScVal(res.ret).toString(); st.fromLedger = res.ledger; st.ready = false; save();
      log("Despliegue del contrato", res); renderInstance();
    }
    if (!st.ready) {
      prep("Inicializando y nombrando a Fecolsure como verificador…");
      const a = await call(signer(st.admin), "init", [addr(A())]); log("init", a);
      if (!a.ok && a.code !== 7) throw new Error("init: " + why(a));
      const b = await call(signer(st.admin), "add_verifier", [addr(V())]); log("add_verifier · Fecolsure", b);
      if (!b.ok) throw new Error("add_verifier: " + why(b));
      st.ready = true; save();
    }
    prep(`Contrato listo · <a href="${EXPERT}/contract/${st.contract}" target="_blank" rel="noopener">${short(st.contract)}</a> · Fecolsure es verificador`, "ready");
    await Promise.all([loadRequests(), loadVerifiers()]);
    startPolling();
  } catch (e) {
    prep("No se pudo preparar el contrato: " + errText(e), "error");
  }
}
$("prepRetry").onclick = setup;

// ---------- requests from the client portal (contract events) ----------
let requests = [], filter = "all", seen = new Set(), loading = false;
async function events() {
  const latest = (await server.getLatestLedger()).sequence;
  let start = Math.max(st.fromLedger || latest - 17000, latest - 110000);
  const out = []; let cursor = null;
  for (let page = 0; page < 5; page++) {
    let res;
    try {
      res = await server.getEvents(cursor ? { cursor, filters: [{ type: "contract", contractIds: [st.contract] }], limit: 200 }
                                          : { startLedger: start, filters: [{ type: "contract", contractIds: [st.contract] }], limit: 200 });
    } catch (e) {
      // The RPC only keeps about a week of events: retry from a recent ledger.
      if (!cursor && start < latest - 15000) { start = latest - 15000; page--; continue; }
      throw e;
    }
    out.push(...res.events);
    if (res.events.length < 200 || !res.cursor) break;
    cursor = res.cursor;
  }
  return out.map((e) => ({ name: S.scValToNative(e.topic[0]), who: e.topic[1] ? S.scValToNative(e.topic[1]) : null, ledger: e.ledger, at: e.ledgerClosedAt }));
}
async function loadRequests() {
  if (!st.contract || !st.ready || loading) return;
  loading = true; busy($("refresh"), true);
  try {
    const evs = await events();
    const last = new Map();
    for (const e of evs) if (String(e.name).startsWith("identity_") && e.who) last.set(e.who, e);
    const rows = await Promise.all([...last.entries()].map(async ([who, e]) => ({ who, at: e.at, ledger: e.ledger, rec: await getRecord(who) })));
    requests = rows.filter((r) => r.rec).sort((a, b) => b.ledger - a.ledger);
    $("auto").textContent = "Actualización automática";
    renderRequests();
  } catch (e) {
    $("auto").textContent = "No se pudieron leer las solicitudes";
  } finally { loading = false; busy($("refresh"), false); }
}
function renderRequests() {
  const counts = { all: requests.length, Pending: 0, Verified: 0, Rejected: 0, Revoked: 0 };
  requests.forEach((r) => counts[r.rec.status]++);
  document.querySelectorAll("[data-c]").forEach((b) => (b.textContent = counts[b.dataset.c]));
  const list = $("reqs"); list.innerHTML = "";
  const shown = requests.filter((r) => filter === "all" || r.rec.status === filter);
  $("empty").hidden = requests.length > 0;
  for (const r of shown) {
    const li = document.createElement("li"); li.className = "req";
    if (!seen.has(r.who + r.ledger)) { li.classList.add("new"); seen.add(r.who + r.ledger); }
    const s = r.rec.status, isOrg = r.rec.kind === "Org";
    li.innerHTML = `
      <span class="rav ${isOrg ? "org" : "donor"}">${isOrg ? "O" : "D"}</span>
      <span class="rinfo">
        <b><a class="mono" href="${EXPERT}/account/${r.who}" target="_blank" rel="noopener">${short(r.who)}</a>
           <span class="kind">${isOrg ? "Organización · KYB" : "Donante · KYC"}</span></b>
        <span class="rmeta"><span class="mono">huella ${hex(r.rec.data_hash).slice(0, 12)}…</span>${r.at ? " · " + new Date(r.at).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" }) : ""}${r.rec.verifier ? " · decidió " + short(r.rec.verifier) : ""}</span>
      </span>
      <span class="status ${s}"><b>${STATUS_ES[s]}</b></span>
      <span class="ractions"></span>
      <span class="rmsg" aria-live="polite"></span>`;
    const actions = li.querySelector(".ractions");
    const add = (label, method, cls) => {
      const b = document.createElement("button"); b.className = "btn sm " + (cls || ""); b.innerHTML = `<span>${label}</span><i class="spin"></i>`;
      b.onclick = () => decide(r, method, b, li); actions.appendChild(b);
    };
    if (s === "Pending") { add("Verificar", "verify"); add("Rechazar", "reject", "ghost"); }
    if (s === "Verified") add("Revocar", "revoke", "danger");
    if (s === "Rejected" || s === "Revoked") { const n = document.createElement("span"); n.className = "wait"; n.textContent = "Esperando reenvío"; actions.appendChild(n); }
    list.appendChild(li);
  }
}
document.querySelectorAll(".fchip").forEach((b) => (b.onclick = () => {
  filter = b.dataset.f; document.querySelectorAll(".fchip").forEach((x) => x.classList.toggle("on", x === b)); renderRequests();
}));
$("refresh").onclick = loadRequests;
let deciding = false;
async function decide(r, method, btn, li) {
  deciding = true; busy(btn, true);
  const res = await call(signer(st.verifier), method, [addr(V()), addr(r.who)]).catch((e) => ({ ok: false, error: errText(e) }));
  log(method + " · " + short(r.who), res);
  const msg = li.querySelector(".rmsg");
  if (res.ok) {
    msg.className = "rmsg ok"; msg.textContent = { verify: "Identidad verificada", reject: "Solicitud rechazada", revoke: "Sello revocado" }[method];
    await sleep(600); await loadRequests();
  } else {
    msg.className = "rmsg bad"; msg.textContent = why(res); busy(btn, false);
    li.classList.remove("shake"); void li.offsetWidth; li.classList.add("shake");
  }
  deciding = false;
}
let poll = null;
function startPolling() {
  clearInterval(poll);
  poll = setInterval(() => {
    if (document.hidden || deciding) return;
    loadRequests();
    if (!$("vers").children.length) loadVerifiers();
  }, 8000);
}

// A request without Rabet, to show the flow when nobody has the wallet at hand.
$("sample").onclick = async () => {
  const btn = $("sample"); busy(btn, true);
  try {
    const kp = S.Keypair.random(); await fund(kp.publicKey());
    const data = { "organization.name": "Asociación de ejemplo", "organization.VAT_number": "900000000-0",
                   "organization.registration_number": "REG-0001", "organization.registered_address": "Ocaña, Norte de Santander" };
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(data))));
    const res = await call(signer(kp.secret()), "submit_kyb", [addr(kp.publicKey()), S.nativeToScVal(h, { type: "bytes" })]);
    log("submit_kyb · cuenta de prueba", res);
    await loadRequests();
  } catch (e) { alert("No se pudo crear la solicitud: " + errText(e)); }
  finally { busy(btn, false); }
};

// ---------- lookup ----------
$("qBtn").onclick = async () => {
  const a = $("qAddr").value.trim(), out = $("qRes"), btn = $("qBtn");
  if (!isG(a)) { out.innerHTML = '<div class="msg on bad">Escribe una dirección Stellar válida (empieza por G).</div>'; return; }
  busy(btn, true); out.innerHTML = "";
  try {
    const rec = await getRecord(a);
    const [org, donor] = await Promise.all([read("is_verified", [addr(a), kind("Org")]), read("is_verified", [addr(a), kind("Donor")])]);
    const box = document.createElement("div"); box.className = "qcard";
    box.innerHTML = rec
      ? `<span class="status ${rec.status}"><b>${STATUS_ES[rec.status]}</b><span>${rec.kind === "Org" ? "Organización / KYB" : "Donante / KYC"}</span></span>
         <dl class="mini"><dt>Huella</dt><dd class="mono">${hex(rec.data_hash)}</dd><dt>Verificador</dt><dd class="mono">${rec.verifier ? short(rec.verifier) : "—"}</dd>
         <dt>is_verified</dt><dd class="mono">Org = ${org} · Donor = ${donor}</dd></dl>`
      : `<span class="status"><b>SIN REGISTRO</b></span><p class="meta">Esta cuenta nunca ha enviado datos a este contrato.</p>`;
    out.appendChild(box);
  } catch (e) { out.innerHTML = '<div class="msg on bad"></div>'; out.firstChild.textContent = errText(e); }
  finally { busy(btn, false); }
};
$("qAddr").addEventListener("keydown", (e) => { if (e.key === "Enter") $("qBtn").click(); });

// ---------- verifiers ----------
async function loadVerifiers() {
  if (!st.contract || !st.ready) return;
  try {
    const evs = await events();
    const set = new Set([V()]);
    evs.forEach((e) => { if (e.name === "verifier_added" && e.who) set.add(e.who); });
    const rows = await Promise.all([...set].map(async (v) => ({ v, on: await read("is_verifier", [addr(v)]) })));
    const ul = $("vers"); ul.innerHTML = "";
    rows.filter((r) => r.on).forEach((r) => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="av on-v">${r.v === V() ? "F" : "V"}</span><span><b>${r.v === V() ? "Fecolsure" : "Verificador"}</b><a class="mono" href="${EXPERT}/account/${r.v}" target="_blank" rel="noopener">${short(r.v)}</a></span>`;
      if (r.v !== V()) {
        const b = document.createElement("button"); b.className = "linkbtn"; b.textContent = "Quitar";
        b.onclick = async () => {
          b.disabled = true; const res = await call(signer(st.admin), "remove_verifier", [addr(r.v)]); log("remove_verifier · " + short(r.v), res);
          vmsg(res.ok ? "Verificador quitado." : why(res), res.ok); loadVerifiers();
        };
        li.appendChild(b);
      }
      ul.appendChild(li);
    });
  } catch {}
}
function vmsg(text, ok) { const el = $("vMsg"); el.className = "vmsg " + (ok ? "ok" : "bad"); el.textContent = text; }
$("vAdd").onclick = async () => {
  const a = $("vNew").value.trim(), btn = $("vAdd");
  if (!isG(a)) { vmsg("Escribe una dirección Stellar válida (empieza por G).", false); return; }
  busy(btn, true);
  try {
    const res = await call(signer(st.admin), "add_verifier", [addr(a)]); log("add_verifier · " + short(a), res);
    vmsg(res.ok ? "Listo: " + short(a) + " ahora puede verificar, también desde el portal del cliente con su Rabet." : why(res), res.ok);
    if (res.ok) { $("vNew").value = ""; loadVerifiers(); }
  } catch (e) { vmsg(errText(e), false); }
  finally { busy(btn, false); }
};

// ---------- header actions ----------
$("copyLink").onclick = async () => {
  try { await navigator.clipboard.writeText(portalUrl()); $("copyLink").querySelector("span").textContent = "Enlace copiado"; }
  catch { prompt("Copia este enlace:", portalUrl()); }
  setTimeout(() => ($("copyLink").querySelector("span").textContent = "Copiar enlace del portal"), 1800);
};
$("reset").onclick = () => {
  if (!confirm("¿Reiniciar? Se crean un admin, un verificador y un contrato nuevos. El portal del cliente deberá abrirse con el enlace nuevo.")) return;
  try { localStorage.removeItem(KEY); } catch {}
  location.reload();
};

// ---------- boot ----------
renderInstance(); renderLog(); setup();
setTimeout(() => document.body.classList.add("settled"), 1500);
