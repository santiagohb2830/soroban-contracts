// Web version of docs/demo-kyc-paso-a-paso.md: the main steps are visible and
// the setup and rule checks run in the background, against Stellar testnet. The admin and verifier keys are generated
// here, funded with Friendbot and kept in localStorage: testnet only.

const RPC_URL = "https://soroban-testnet.stellar.org";
const EXPERT = "https://stellar.expert/explorer/testnet";
// Any deployed identity-registry instance: its WASM is already on testnet, so a
// new instance is created from the same code without compiling anything.
const REFERENCE = "CCH3E7DYLWERETQ27VDT32ADJVGM7TWHWZOSQCOF3NDFZQLHTH57CEX4";

const S = window.StellarSdk;
const Rpc = S.rpc || S.SorobanRpc;
const server = new Rpc.Server(RPC_URL);
const PASS = S.Networks.TESTNET;
const $ = (id) => document.getElementById(id);
const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "—");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ERR = { 1: "Unauthorized", 2: "NotVerifier", 3: "NotFound", 4: "AlreadySubmitted", 5: "InvalidStatus",
              6: "SelfVerification", 7: "AlreadyInitialized", 8: "NotInitialized" };
const STATUS_ES = { Pending: "PENDIENTE", Verified: "VERIFICADA", Rejected: "RECHAZADA", Revoked: "REVOCADA" };

// ---------- state ----------
const KEY = "truway-kyc-demo";
let st = { v: 2, admin: null, verifier: null, org: null, contract: null, done: {}, log: [] };
// Progress saved by an older layout of this page does not match these steps: start clean.
try { const saved = JSON.parse(localStorage.getItem(KEY) || "{}"); if (saved.v === 2) st = { ...st, ...saved }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
const pub = (secret) => S.Keypair.fromSecret(secret).publicKey();
const A = () => st.admin && pub(st.admin);
const V = () => st.verifier && pub(st.verifier);
const U = () => st.org && st.org.pub;

// ---------- signers ----------
function localSigner(secret) {
  const kp = S.Keypair.fromSecret(secret);
  return { pub: kp.publicKey(), sign: async (tx) => { tx.sign(kp); return tx; } };
}
function orgSigner() {
  if (st.org.mode === "local") return localSigner(st.org.secret);
  return {
    pub: st.org.pub,
    sign: async (tx) => {
      const r = await window.rabet.sign(tx.toXDR(), "testnet");
      if (!r || !r.xdr) throw r || new Error("Rabet no devolvió la firma");
      return S.TransactionBuilder.fromXDR(r.xdr, PASS);
    },
  };
}
const adminSigner = () => localSigner(st.admin);
const verifierSigner = () => localSigner(st.verifier);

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
const bytes = (u8) => S.nativeToScVal(u8, { type: "bytes" });
const kind = (k) => S.xdr.ScVal.scvVec([S.xdr.ScVal.scvSymbol(k)]);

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
// Simulates first: an expected contract error is reported without sending anything.
async function exec(signer, op) {
  const tx = await build(signer.pub, op);
  const sim = await server.simulateTransaction(tx);
  if (!Rpc.Api.isSimulationSuccess(sim)) return { ok: false, code: codeOf(sim.error), error: String(sim.error || "simulación fallida") };
  const prepared = Rpc.assembleTransaction(tx, sim).build();
  const signed = await signer.sign(prepared);
  const sent = await server.sendTransaction(signed);
  if (sent.status === "ERROR") return { ok: false, error: "La red rechazó la transacción" };
  for (let i = 0; i < 40; i++) {
    const r = await server.getTransaction(sent.hash);
    if (r.status === "SUCCESS") return { ok: true, hash: sent.hash, ret: r.returnValue };
    if (r.status === "FAILED") return { ok: false, hash: sent.hash, error: "La transacción falló" };
    await sleep(1000);
  }
  return { ok: false, hash: sent.hash, error: "Sin confirmación todavía" };
}
const call = (signer, method, args) => exec(signer, new S.Contract(st.contract).call(method, ...args));
async function read(method, args) {
  const tx = await build(A(), new S.Contract(st.contract).call(method, ...args));
  const sim = await server.simulateTransaction(tx);
  if (!Rpc.Api.isSimulationSuccess(sim)) throw new Error(sim.error || "simulación fallida");
  return S.scValToNative(sim.result.retval);
}
const enumName = (v) => (Array.isArray(v) ? v[0] : v);
async function record() {
  const r = await read("get_record", [addr(U())]);
  return r ? { ...r, status: enumName(r.status), kind: enumName(r.kind) } : null;
}

// ---------- SEP-12 hash, same format as the portal and scripts/demo-kyc.sh ----------
async function sep12(fields) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(fields)));
  return new Uint8Array(d);
}
const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, "0")).join("");

// ---------- UI helpers ----------
function log(label, res, isRule) {
  const code = res && res.code ? "#" + res.code + " " + (ERR[res.code] || "") : "error";
  st.log.unshift({ label, hash: res && res.hash, rule: isRule ? code : null, err: !isRule && res && !res.ok ? code : null });
  st.log = st.log.slice(0, 40); save(); renderLog();
}
function renderLog() {
  const ol = $("log"); ol.innerHTML = "";
  if (!st.log.length) { ol.innerHTML = '<li class="empty">Aún no hay transacciones.</li>'; return; }
  for (const e of st.log) {
    const li = document.createElement("li");
    if (e.err) li.className = "err";
    if (e.rule) li.className = "rule";
    const b = document.createElement("b"); b.textContent = e.label; li.appendChild(b);
    if (e.hash) { const a = document.createElement("a"); a.href = EXPERT + "/tx/" + e.hash; a.target = "_blank"; a.rel = "noopener"; a.textContent = e.hash.slice(0, 8) + "…"; li.appendChild(a); }
    else if (e.err || e.rule) { const s = document.createElement("span"); s.textContent = e.rule ? "rechazo esperado" : e.err; li.appendChild(s); }
    ol.appendChild(li);
  }
}
function renderActors() {
  const set = (role, value, link) => {
    const li = document.querySelector(`#actors li[data-role="${role}"]`);
    const el = li.querySelector("[data-addr]");
    li.classList.toggle("on", !!value);
    if (value && link) { const a = document.createElement("a"); a.className = "mono"; a.dataset.addr = ""; a.href = link; a.target = "_blank"; a.rel = "noopener"; a.textContent = short(value); el.replaceWith(a); }
    else el.textContent = value ? short(value) : el.textContent;
  };
  set("admin", A(), A() && EXPERT + "/account/" + A());
  set("verifier", V(), V() && EXPERT + "/account/" + V());
  set("org", U(), U() && EXPERT + "/account/" + U());
  set("contract", st.contract, st.contract && EXPERT + "/contract/" + st.contract);
}
async function refreshStatus() {
  if (!st.contract || !U() || !A()) return;
  try {
    const r = await record();
    const box = $("status");
    box.className = "status " + (r ? r.status : ""); void box.offsetWidth; box.classList.add("flash");
    $("stLabel").textContent = r ? STATUS_ES[r.status] : "SIN REGISTRO";
    $("stKind").textContent = r ? (r.kind === "Org" ? "Organización / KYB" : "Donante / KYC") : "";
    $("stHash").textContent = r ? hex(r.data_hash).slice(0, 20) + "…" : "—";
    $("stVerifier").textContent = r && r.verifier ? short(r.verifier) : "—";
    $("seal").classList.toggle("on", !!r && r.status === "Verified");
  } catch {}
}
const R = { org: ["org", "Organización"], verifier: ["verifier", "Fecolsure"], admin: ["admin", "Admin"], public: ["public", "Cualquiera"] };

// ---------- steps ----------
const orgForm = (prefix, data) => () => {
  const wrap = document.createElement("div"); wrap.className = "mform";
  const fields = [["organization.name", "Nombre"], ["organization.VAT_number", "NIT"],
                  ["organization.registration_number", "Matrícula"], ["organization.registered_address", "Dirección"]];
  const hashEl = document.createElement("div"); hashEl.className = "mhash mono";
  const update = async () => {
    const d = {}; wrap.querySelectorAll("input").forEach((i) => (d[i.dataset.key] = i.value.trim()));
    hashEl.innerHTML = "<small>Huella SHA-256 (lo único que se envía)</small>" + hex(await sep12(d));
  };
  fields.forEach(([k, label], i) => {
    const f = document.createElement("div"); f.className = "field";
    const l = document.createElement("label"); l.textContent = label; l.htmlFor = prefix + i;
    const inp = document.createElement("input"); inp.id = prefix + i; inp.dataset.key = k; inp.value = data[i]; inp.oninput = update;
    f.append(l, inp); wrap.appendChild(f);
  });
  wrap.appendChild(hashEl); update();
  return wrap;
};
const formData = (li) => { const d = {}; li.querySelectorAll(".mform input").forEach((i) => (d[i.dataset.key] = i.value.trim())); return d; };
const submitKyb = (li) => sep12(formData(li)).then((h) => call(orgSigner(), "submit_kyb", [addr(U()), bytes(h)]));
const okText = (res, status) => `Confirmado en Stellar · estado <b>${STATUS_ES[status]}</b> · <a href="${EXPERT}/tx/${res.hash}" target="_blank" rel="noopener">ver transacción</a>`;
const failText = (res) => "Falló: " + (res.code ? ERR[res.code] + " (#" + res.code + ")" : res.error);
async function expectStatus(res, status) {
  if (!res.ok) return [false, failText(res)];
  const r = await record();
  return r && r.status === status ? [true, okText(res, status)] : [false, "Se envió, pero el estado es " + (r ? r.status : "sin registro")];
}
// A rule the contract must enforce: the call has to fail with `code`. Nothing is sent.
async function rule(label, signer, method, args, code) {
  const r = await call(signer, method, args);
  const ok = !r.ok && r.code === code;
  log("Regla: " + label, r.ok ? r : { ok: false, code: r.code, error: r.error }, ok);
  return { label, ok };
}

const DATA1 = ["Asociación de ejemplo", "900000000-0", "REG-0001", "Ocaña, Norte de Santander"];
const DATA2 = ["Asociación de ejemplo", "900000001-8", "REG-0001", "Ocaña, Norte de Santander"];

const FLOW = [
  { id: "s1", title: "La organización se registra", roles: ["org"], expect: "PENDIENTE",
    desc: "Llena sus datos y firma. A Stellar solo llega la huella SHA-256: cambia una letra y mira cómo cambia toda.",
    extra: orgForm("a", DATA1),
    run: async (li) => {
      const res = await submitKyb(li); log("submit_kyb", res);
      const out = await expectStatus(res, "Pending");
      if (!out[0]) return out;
      const checks = [await rule("No se registra dos veces", orgSigner(), "submit_kyb", [addr(U()), bytes(await sep12({ again: "1" }))], 4)];
      return [...out, checks];
    } },
  { id: "s2", title: "Fecolsure rechaza la solicitud", roles: ["verifier"], expect: "RECHAZADA",
    desc: "El verificador revisa los documentos por fuera de la cadena y encuentra un error en el NIT.",
    run: async () => {
      const checks = [await rule("Solo un verificador decide", adminSigner(), "verify", [addr(A()), addr(U())], 2)];
      const res = await call(verifierSigner(), "reject", [addr(V()), addr(U())]); log("reject", res);
      const out = await expectStatus(res, "Rejected");
      if (!out[0]) return out;
      checks.push(await rule("No se rechaza dos veces", verifierSigner(), "reject", [addr(V()), addr(U())], 5));
      checks.push(await rule("No cambia de tipo tras el rechazo", orgSigner(), "submit_kyc", [addr(U()), bytes(await sep12({ first_name: "Ana" }))], 5));
      return [...out, checks];
    } },
  { id: "s3", title: "La organización corrige y reenvía", roles: ["org"], expect: "PENDIENTE",
    desc: "Corrige el NIT y vuelve a firmar. La huella nueva reemplaza la anterior.",
    extra: orgForm("b", DATA2),
    run: async (li) => { const res = await submitKyb(li); log("submit_kyb corregido", res); return expectStatus(res, "Pending"); } },
  { id: "s4", title: "Fecolsure aprueba", roles: ["verifier", "public"], expect: "VERIFICADA",
    desc: "El verificador aprueba. Desde ahí cualquiera puede consultar el sello, sin ver ningún dato personal.",
    run: async () => {
      const res = await call(verifierSigner(), "verify", [addr(V()), addr(U())]); log("verify", res);
      const out = await expectStatus(res, "Verified");
      if (!out[0]) return out;
      const org = await read("is_verified", [addr(U()), kind("Org")]), donor = await read("is_verified", [addr(U()), kind("Donor")]);
      const checks = [
        { label: "Verificada como organización", ok: org === true },
        { label: "No cuenta como donante", ok: donor === false },
        await rule("No se aprueba dos veces", verifierSigner(), "verify", [addr(V()), addr(U())], 5),
      ];
      return [out[0], out[1], checks];
    } },
  { id: "s5", title: "Fecolsure revoca el sello", roles: ["verifier"], expect: "REVOCADA",
    desc: "Si la organización deja de cumplir, el verificador le quita el sello y queda registrado quién y cuándo.",
    run: async () => {
      const res = await call(verifierSigner(), "revoke", [addr(V()), addr(U())]); log("revoke", res);
      const out = await expectStatus(res, "Revoked");
      if (!out[0]) return out;
      return [...out, [await rule("Lo revocado no se rechaza", verifierSigner(), "reject", [addr(V()), addr(U())], 5)]];
    } },
];

// ---------- background preparation ----------
let envReady = false;
function prep(text, state) {
  const el = $("prep"); el.className = "prep " + (state || ""); $("prepText").innerHTML = text;
  $("prepRetry").hidden = state !== "error";
}
async function setup() {
  envReady = false; paint();
  try {
    if (!st.admin || !st.verifier) { st.admin = st.admin || S.Keypair.random().secret(); st.verifier = st.verifier || S.Keypair.random().secret(); save(); }
    prep("Creando las cuentas de prueba…");
    await Promise.all([fund(A()), fund(V())]); renderActors();
    if (!st.contract) {
      prep("Desplegando el contrato identity-registry…");
      const wasm = await server.getContractWasmByContractId(REFERENCE);
      const op = S.Operation.createCustomContract({ address: new S.Address(A()), wasmHash: S.hash(wasm), salt: S.Keypair.random().rawPublicKey() });
      const res = await exec(adminSigner(), op);
      if (!res.ok) throw new Error("No se pudo desplegar: " + res.error);
      st.contract = S.Address.fromScVal(res.ret).toString(); st.done = {}; st.ready = false; save(); log("Despliegue", res); renderActors();
    }
    if (!st.ready) {
      prep("Nombrando a Fecolsure como verificador…");
      const a = await call(adminSigner(), "init", [addr(A())]); log("init", a);
      if (!a.ok && a.code !== 7) throw new Error("init: " + failText(a));
      const b = await call(adminSigner(), "add_verifier", [addr(V())]); log("add_verifier", b);
      if (!b.ok) throw new Error("add_verifier: " + failText(b));
      st.ready = true; save();
    }
    if (!st.org) {
      prep("Preparando la cuenta de la organización…");
      const secret = S.Keypair.random().secret(); st.org = { mode: "local", secret, pub: pub(secret) }; save();
    }
    await fund(U()); renderActors();
    if (!st.checked) {
      // Rules from the guide that need no visible step: an unregistered account cannot be verified.
      const r = await read("get_record", [addr(U())]);
      const c = await rule("Sin registro no se verifica", verifierSigner(), "verify", [addr(V()), addr(U())], 3);
      st.checked = !r && c.ok; save();
    }
    envReady = true;
    prep(`Entorno listo · contrato <a href="${EXPERT}/contract/${st.contract}" target="_blank" rel="noopener">${short(st.contract)}</a>`, "ready");
  } catch (e) {
    prep("No se pudo preparar el entorno: " + errText(e), "error");
  }
  paint(); refreshStatus();
}
$("prepRetry").onclick = setup;
$("useRabet").onclick = async () => {
  if (!window.rabet) { alert("Rabet no está instalado en este navegador."); return; }
  try {
    const r = await window.rabet.connect();
    if (!r || !r.publicKey) throw r;
    st.org = { mode: "rabet", pub: r.publicKey }; st.done = {}; st.checked = false; save();
    document.querySelectorAll(".dstep .dres").forEach((d) => { d.className = "dres"; d.textContent = ""; });
    await setup();
  } catch (e) { alert("Rabet no se conectó: " + errText(e)); }
};

// ---------- rendering and running ----------
function render(list, ol) {
  const tpl = $("stepTpl");
  list.forEach((step, i) => {
    const li = tpl.content.firstElementChild.cloneNode(true);
    li.dataset.id = step.id;
    li.style.animationDelay = (0.1 + i * 0.06) + "s";
    li.querySelector(".dnum").textContent = String(i + 1).padStart(2, "0");
    li.querySelector("h3").textContent = step.title;
    li.querySelector(".ddesc").textContent = step.desc;
    li.querySelector(".exp").textContent = step.expect;
    const roles = li.querySelector(".roles");
    step.roles.forEach((r) => { const s = document.createElement("span"); s.className = "role " + R[r][0]; s.textContent = R[r][1]; roles.appendChild(s); });
    if (step.extra) li.querySelector(".dextra").appendChild(step.extra());
    li.querySelector(".run").onclick = () => runStep(step);
    ol.appendChild(li);
  });
}
const liOf = (id) => document.querySelector(`.dstep[data-id="${id}"]`);
const ready = (step) => envReady && FLOW.slice(0, FLOW.indexOf(step)).every((s) => st.done[s.id] === "pass");
let busy = false;
function paint() {
  for (const step of FLOW) {
    const li = liOf(step.id), state = st.done[step.id];
    li.classList.toggle("pass", state === "pass");
    li.classList.toggle("locked", !ready(step) && state !== "pass");
    li.querySelector(".run span").textContent = state === "pass" ? "Hecho" : "Ejecutar";
    li.querySelector(".run").disabled = !ready(step) || busy || state === "pass";
  }
  $("runAll").disabled = busy || !envReady;
}
async function runStep(step) {
  if (busy || !ready(step) || st.done[step.id] === "pass") return st.done[step.id] === "pass";
  const li = liOf(step.id), btn = li.querySelector(".run"), res = li.querySelector(".dres");
  busy = true; paint();
  li.classList.remove("pass", "fail"); li.classList.add("running"); btn.classList.add("busy"); res.className = "dres"; res.textContent = "";
  let ok = false, html = "", checks = [];
  try { [ok, html, checks = []] = await step.run(li); } catch (e) { ok = false; html = "Error: " + errText(e); }
  li.classList.remove("running"); btn.classList.remove("busy");
  if (checks.some((c) => !c.ok)) ok = false;
  if (!ok) { void li.offsetWidth; li.classList.add("fail"); }
  res.className = "dres " + (ok ? "ok" : "bad"); res.innerHTML = html;
  if (checks.length) {
    const box = document.createElement("div"); box.className = "checks";
    checks.forEach((c, i) => { const s = document.createElement("span"); s.className = "chk" + (c.ok ? "" : " no"); s.textContent = c.label; s.style.animationDelay = i * 0.08 + "s"; box.appendChild(s); });
    res.appendChild(box);
  }
  st.done[step.id] = ok ? "pass" : "fail";
  save(); busy = false; paint();
  await refreshStatus();
  return ok;
}
$("runAll").onclick = async () => {
  for (const step of FLOW) {
    if (st.done[step.id] === "pass") continue;
    liOf(step.id).scrollIntoView({ behavior: "smooth", block: "center" });
    if (!(await runStep(step))) break;
    await sleep(400);
  }
};
$("reset").onclick = () => {
  if (!confirm("¿Reiniciar? Se crean cuentas y un contrato nuevos.")) return;
  try { localStorage.removeItem(KEY); } catch {}
  location.reload();
};

// ---------- boot ----------
render(FLOW, $("flow"));
let consistent = true;
for (const s of FLOW) { if (!consistent) delete st.done[s.id]; else if (st.done[s.id] !== "pass") { delete st.done[s.id]; consistent = false; } }
save(); paint(); renderActors(); renderLog();
setup();
setTimeout(() => document.body.classList.add("settled"), 1500);
