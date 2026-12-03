// Demo console for docs/demo-kyc-paso-a-paso.md: every terminal step runs in the
// browser against Stellar testnet. The admin and verifier keys are generated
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
let st = { admin: null, verifier: null, org: null, contract: null, done: {}, log: [] };
try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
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
function log(label, res) {
  st.log.unshift({ label, hash: res && res.hash, err: res && !res.ok ? (res.code ? "#" + res.code + " " + (ERR[res.code] || "") : "error") : null });
  st.log = st.log.slice(0, 40); save(); renderLog();
}
function renderLog() {
  const ol = $("log"); ol.innerHTML = "";
  if (!st.log.length) { ol.innerHTML = '<li class="empty">Aún no hay transacciones.</li>'; return; }
  for (const e of st.log) {
    const li = document.createElement("li");
    if (e.err) li.className = "err";
    const b = document.createElement("b"); b.textContent = e.label; li.appendChild(b);
    if (e.hash) { const a = document.createElement("a"); a.href = EXPERT + "/tx/" + e.hash; a.target = "_blank"; a.rel = "noopener"; a.textContent = e.hash.slice(0, 8) + "…"; li.appendChild(a); }
    else if (e.err) { const s = document.createElement("span"); s.textContent = e.err; li.appendChild(s); }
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
const expectErr = (code) => async (res) => res.ok ? [false, "Se envió, pero se esperaba el error #" + code + "."]
  : res.code === code ? [true, `Rechazado por el contrato: <b>${ERR[code]} (#${code})</b>, como se esperaba. No se envió nada a la red.`]
  : [false, "Otro error: " + (res.code ? ERR[res.code] + " (#" + res.code + ")" : res.error)];
const expectOk = (status) => async (res) => {
  if (!res.ok) return [false, "Falló: " + (res.code ? ERR[res.code] + " (#" + res.code + ")" : res.error)];
  const r = status ? await record() : null;
  if (status && (!r || r.status !== status)) return [false, "Se envió, pero el estado es " + (r ? r.status : "sin registro")];
  return [true, `Confirmado en Stellar${status ? " · estado <b>" + STATUS_ES[status] + "</b>" : ""} · <a href="${EXPERT}/tx/${res.hash}" target="_blank" rel="noopener">ver transacción</a>`];
};

const SETUP = [
  { id: "keys", title: "Crear las llaves de prueba", roles: ["admin", "verifier"], expect: "Dos cuentas fondeadas",
    desc: "Se crean en este navegador la cuenta del admin, que nombra verificadores, y la de Fecolsure, el verificador. Friendbot les carga XLM de prueba.",
    run: async () => {
      st.admin = st.admin || S.Keypair.random().secret(); st.verifier = st.verifier || S.Keypair.random().secret(); save();
      await Promise.all([fund(A()), fund(V())]); renderActors();
      return [true, `Admin <span class="mono">${short(A())}</span> y Fecolsure <span class="mono">${short(V())}</span> listos.`];
    } },
  { id: "deploy", title: "Desplegar tu instancia del contrato", roles: ["admin"], expect: "Dirección C…",
    desc: "Crea una instancia nueva de identity-registry con el mismo código que ya está en testnet. No hay que compilar nada.",
    run: async () => {
      const wasm = await server.getContractWasmByContractId(REFERENCE);
      const op = S.Operation.createCustomContract({ address: new S.Address(A()), wasmHash: S.hash(wasm), salt: S.Keypair.random().rawPublicKey() });
      const res = await exec(adminSigner(), op);
      if (!res.ok) return [false, "No se pudo desplegar: " + res.error];
      st.contract = S.Address.fromScVal(res.ret).toString(); st.done = { keys: "pass" }; save(); renderActors();
      log("Despliegue", res);
      return [true, `Contrato <a href="${EXPERT}/contract/${st.contract}" target="_blank" rel="noopener"><span class="mono">${short(st.contract)}</span></a> desplegado.`];
    } },
  { id: "init", title: "Inicializar y nombrar al verificador", roles: ["admin"], expect: "is_verifier = true",
    desc: "El admin llama init y luego add_verifier con la cuenta de Fecolsure.",
    run: async () => {
      const a = await call(adminSigner(), "init", [addr(A())]); log("init", a);
      if (!a.ok) return [false, "init falló: " + (a.code ? ERR[a.code] : a.error)];
      const b = await call(adminSigner(), "add_verifier", [addr(V())]); log("add_verifier", b);
      if (!b.ok) return [false, "add_verifier falló: " + (b.code ? ERR[b.code] : b.error)];
      const ok = await read("is_verifier", [addr(V())]);
      return [ok === true, ok ? "Fecolsure quedó como verificador: <b>is_verifier = true</b>." : "is_verifier devolvió false."];
    } },
  { id: "org", title: "Elegir la cuenta de la organización", roles: ["org"], expect: "Cuenta lista",
    desc: "Puedes usar tu wallet Rabet (te pedirá firmar en cada paso de la organización) o una cuenta de prueba creada aquí, ideal para presentar.",
    extra: () => {
      const d = document.createElement("div"); d.className = "who-pick";
      d.innerHTML = '<button class="btn ghost sm" data-pick="local">Cuenta de prueba</button><button class="btn ghost sm" data-pick="rabet"><img src="../kyc-web/assets/rabet.png" alt="">Mi Rabet</button>';
      d.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => { pick = b.dataset.pick; d.querySelectorAll("[data-pick]").forEach((x) => x.classList.toggle("ghost", x !== b)); }));
      return d;
    },
    run: async () => {
      if ((pick || "local") === "rabet") {
        if (!window.rabet) return [false, 'Rabet no está instalado en este navegador. Usa "Cuenta de prueba" o instala Rabet.'];
        const r = await window.rabet.connect();
        if (!r || !r.publicKey) return [false, "Rabet no devolvió una cuenta: " + errText(r)];
        st.org = { mode: "rabet", pub: r.publicKey };
      } else {
        const secret = S.Keypair.random().secret();
        st.org = { mode: "local", secret, pub: pub(secret) };
      }
      save(); await fund(U()); renderActors();
      return [true, `Organización <span class="mono">${short(U())}</span> (${st.org.mode === "rabet" ? "Rabet" : "cuenta de prueba"}).`];
    } },
];
let pick = null;

const DATA1 = ["Asociación de ejemplo", "900000000-0", "REG-0001", "Ocaña, Norte de Santander"];
const DATA2 = ["Asociación de ejemplo", "900000001-8", "REG-0001", "Ocaña, Norte de Santander"];
const submitKyb = (li) => sep12(formData(li)).then((h) => call(orgSigner(), "submit_kyb", [addr(U()), bytes(h)]));

const FLOW = [
  { id: "f1", title: "Estado inicial", roles: ["public"], expect: "Sin registro",
    desc: "Cualquiera consulta la cuenta de la organización antes de que se registre.",
    run: async () => { const r = await record(); return [!r, r ? "Ya tiene registro: " + r.status : "La cuenta <b>no tiene registro</b>."]; } },
  { id: "f2", title: "No se puede verificar a quien no se ha registrado", roles: ["verifier"], expect: "#3 NotFound",
    desc: "Fecolsure intenta aprobar una cuenta que nunca envió datos.",
    run: async () => { const r = await call(verifierSigner(), "verify", [addr(V()), addr(U())]); log("verify sin registro", r); return expectErr(3)(r); } },
  { id: "f3", title: "Registrarse como organización", roles: ["org"], expect: "PENDIENTE",
    desc: "La organización llena sus datos: cambia una letra y mira cómo cambia toda la huella. Solo la huella va a Stellar.",
    extra: orgForm("a", DATA1),
    run: async (li) => { const r = await submitKyb(li); log("submit_kyb", r); return expectOk("Pending")(r); } },
  { id: "f4", title: "Registrarse dos veces", roles: ["org"], expect: "#4 AlreadySubmitted",
    desc: "La organización envía el formulario otra vez mientras sigue pendiente.",
    run: async () => { const h = await sep12(Object.fromEntries(["organization.name"].map((k) => [k, "otra vez"]))); const r = await call(orgSigner(), "submit_kyb", [addr(U()), bytes(h)]); log("submit_kyb repetido", r); return expectErr(4)(r); } },
  { id: "f5", title: "Alguien que no es verificador intenta aprobar", roles: ["admin"], expect: "#2 NotVerifier",
    desc: "El admin no está en la lista de verificadores, así que no puede aprobar.",
    run: async () => { const r = await call(adminSigner(), "verify", [addr(A()), addr(U())]); log("verify por el admin", r); return expectErr(2)(r); } },
  { id: "f6", title: "El verificador rechaza", roles: ["verifier"], expect: "RECHAZADA",
    desc: "Fecolsure revisa los documentos por fuera y rechaza la solicitud.",
    run: async () => { const r = await call(verifierSigner(), "reject", [addr(V()), addr(U())]); log("reject", r); return expectOk("Rejected")(r); } },
  { id: "f7", title: "Rechazar otra vez", roles: ["verifier"], expect: "#5 InvalidStatus",
    desc: "Solo se puede rechazar algo que está pendiente.",
    run: async () => { const r = await call(verifierSigner(), "reject", [addr(V()), addr(U())]); log("reject repetido", r); return expectErr(5)(r); } },
  { id: "f8", title: "Después del rechazo no se cambia de tipo", roles: ["org"], expect: "#5 InvalidStatus",
    desc: "La cuenta intenta registrarse ahora como donante (KYC). Sigue siendo una organización.",
    run: async () => { const h = await sep12({ first_name: "Ana", last_name: "Gómez" }); const r = await call(orgSigner(), "submit_kyc", [addr(U()), bytes(h)]); log("submit_kyc tras rechazo", r); return expectErr(5)(r); } },
  { id: "f9", title: "Corregir y reenviar", roles: ["org"], expect: "PENDIENTE",
    desc: "La organización corrige su NIT y vuelve a enviar. La huella nueva reemplaza la anterior.",
    extra: orgForm("b", DATA2),
    run: async (li) => { const r = await submitKyb(li); log("submit_kyb corregido", r); return expectOk("Pending")(r); } },
  { id: "f10", title: "El verificador aprueba", roles: ["verifier", "public"], expect: "VERIFICADA",
    desc: "Fecolsure aprueba. Luego cualquiera consulta: verificada como organización, no como donante.",
    run: async () => {
      const r = await call(verifierSigner(), "verify", [addr(V()), addr(U())]); log("verify", r);
      const [ok, text] = await expectOk("Verified")(r);
      if (!ok) return [ok, text];
      const org = await read("is_verified", [addr(U()), kind("Org")]), donor = await read("is_verified", [addr(U()), kind("Donor")]);
      return [org === true && donor === false, text + ` · is_verified(Org) = <b>${org}</b> · is_verified(Donor) = <b>${donor}</b>`];
    } },
  { id: "f11", title: "Verificar otra vez", roles: ["verifier"], expect: "#5 InvalidStatus",
    desc: "Ya está verificada: no se puede aprobar dos veces.",
    run: async () => { const r = await call(verifierSigner(), "verify", [addr(V()), addr(U())]); log("verify repetido", r); return expectErr(5)(r); } },
  { id: "f12", title: "El verificador revoca", roles: ["verifier"], expect: "REVOCADA",
    desc: "Por ejemplo, la asociación dejó de cumplir los requisitos.",
    run: async () => { const r = await call(verifierSigner(), "revoke", [addr(V()), addr(U())]); log("revoke", r); return expectOk("Revoked")(r); } },
  { id: "f13", title: "Rechazar algo revocado", roles: ["verifier"], expect: "#5 InvalidStatus",
    desc: "Una identidad revocada no se puede rechazar.",
    run: async () => { const r = await call(verifierSigner(), "reject", [addr(V()), addr(U())]); log("reject tras revocar", r); return expectErr(5)(r); } },
  { id: "f14", title: "Quedar verificada de nuevo", roles: ["org", "verifier"], expect: "VERIFICADA",
    desc: "La organización vuelve a enviar sus datos y Fecolsure la aprueba otra vez.",
    run: async () => {
      const h = await sep12({ "organization.name": DATA2[0], "organization.VAT_number": DATA2[1], "organization.registration_number": "REG-0002", "organization.registered_address": DATA2[3] });
      const a = await call(orgSigner(), "submit_kyb", [addr(U()), bytes(h)]); log("submit_kyb de nuevo", a);
      if (!a.ok) return expectOk("Pending")(a);
      const b = await call(verifierSigner(), "verify", [addr(V()), addr(U())]); log("verify de nuevo", b);
      return expectOk("Verified")(b);
    } },
];
const ALL = [...SETUP, ...FLOW];

// ---------- rendering and running ----------
function render(list, ol, offset) {
  const tpl = $("stepTpl");
  list.forEach((step, i) => {
    const li = tpl.content.firstElementChild.cloneNode(true);
    li.dataset.id = step.id;
    li.style.animationDelay = (0.05 + i * 0.04) + "s";
    li.querySelector(".dnum").textContent = String(i + 1 + (offset || 0)).padStart(2, "0");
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
function ready(step) {
  const i = ALL.indexOf(step);
  return ALL.slice(0, i).every((s) => st.done[s.id] === "pass");
}
function paint() {
  for (const step of ALL) {
    const li = liOf(step.id), state = st.done[step.id];
    li.classList.toggle("pass", state === "pass");
    li.classList.toggle("locked", !ready(step) && state !== "pass");
    li.querySelector(".run span").textContent = state === "pass" ? "Repetir" : "Ejecutar";
    li.querySelector(".run").disabled = !ready(step) || busy;
  }
  $("runAll").disabled = busy;
}
let busy = false;
async function runStep(step) {
  if (busy || !ready(step)) return false;
  const li = liOf(step.id), btn = li.querySelector(".run"), res = li.querySelector(".dres");
  busy = true; paint();
  li.classList.remove("pass", "fail"); li.classList.add("running"); btn.classList.add("busy"); res.className = "dres"; res.textContent = "";
  let ok = false, html = "";
  try { [ok, html] = await step.run(li); } catch (e) { ok = false; html = "Error: " + errText(e); }
  li.classList.remove("running"); btn.classList.remove("busy");
  if (!ok) { void li.offsetWidth; li.classList.add("fail"); }
  res.className = "dres " + (ok ? "ok" : "bad"); res.innerHTML = html;
  st.done[step.id] = ok ? "pass" : "fail";
  if (!ok) ALL.slice(ALL.indexOf(step) + 1).forEach((s) => delete st.done[s.id]);
  save(); busy = false; paint();
  await refreshStatus();
  return ok;
}
$("runAll").onclick = async () => {
  for (const step of ALL) {
    if (st.done[step.id] === "pass") continue;
    liOf(step.id).scrollIntoView({ behavior: "smooth", block: "center" });
    if (!(await runStep(step))) break;
    await sleep(350);
  }
};
$("reset").onclick = () => {
  if (!confirm("¿Reiniciar la demo? Se crean llaves y un contrato nuevos.")) return;
  try { localStorage.removeItem(KEY); } catch {}
  location.reload();
};

// ---------- boot ----------
render(SETUP, $("setup"), 0);
render(FLOW, $("flow"), 0);
// Keep only consistent progress: a step counts if every earlier one passed.
let ok = true;
for (const s of ALL) { if (!ok) delete st.done[s.id]; else if (st.done[s.id] !== "pass") ok = false; }
save(); paint(); renderActors(); renderLog(); refreshStatus();
setTimeout(() => document.body.classList.add("settled"), 1500);
