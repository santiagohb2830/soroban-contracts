// Truway landing: the six animated entries described in DESIGN.md.
// Without JavaScript every section is already in its final state.
document.documentElement.classList.add("js");

// `?motion=on` forces the full motion (for a presentation on a machine with reduced motion on).
const forceMotion = new URLSearchParams(location.search).get("motion") === "on";
const reduced = !forceMotion && matchMedia("(prefers-reduced-motion: reduce)").matches;
if (forceMotion) document.documentElement.classList.add("force-motion");
const $ = (id) => document.getElementById(id);
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (data) =>
  hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? new TextEncoder().encode(data) : data));
const once = (el, fn, threshold = 0.35) => {
  if (!el) return;
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
  }, { threshold });
  io.observe(el);
};

// 1. Hero ledger: rows enter one by one and are sealed with their real SHA-256.
async function ledger() {
  const rows = [...document.querySelectorAll("#ledger li")];
  const hashes = await Promise.all(rows.map((li) => sha256(li.querySelector(".hash").dataset.text)));
  rows.forEach((li, i) => {
    const el = li.querySelector(".hash");
    const final = hashes[i];
    if (reduced) { li.classList.add("in"); el.textContent = final; el.classList.add("sealed"); return; }
    setTimeout(() => {
      li.classList.add("in");
      // Resolve the hash left to right, one character per frame.
      let n = 0;
      const step = () => {
        n += 2;
        el.textContent = final.slice(0, n) + "·".repeat(Math.max(0, 24 - n));
        if (n < final.length) requestAnimationFrame(step);
        else { el.textContent = final; el.classList.add("sealed"); }
      };
      setTimeout(step, 160);
    }, 220 + i * 260);
  });
}
ledger();

// 2. Money trail: the line is drawn with the scroll and lights each step it reaches.
(function trail() {
  const list = $("trail"), svg = $("trailLine"), draw = $("trailDraw");
  if (!list) return;
  const steps = [...list.querySelectorAll("li")];
  let len = 0, current = -1;

  function show(i) {
    if (i === current || i < 0) return;
    current = i;
    const d = steps[i].dataset, body = $("dBody");
    const fill = () => {
      $("dTitle").textContent = steps[i].querySelector("h3").textContent;
      $("dStep").textContent = i + 1 + " / " + steps.length;
      $("dWho").textContent = d.who; $("dFn").textContent = d.fn;
      $("dEvent").textContent = d.event; $("dData").textContent = d.data;
      body.classList.remove("out");
    };
    if (reduced) return fill();
    body.classList.add("out");
    setTimeout(fill, 140);
  }
  function measure() {
    const first = steps[0].querySelector(".dot").getBoundingClientRect();
    const last = steps[steps.length - 1].querySelector(".dot").getBoundingClientRect();
    len = Math.max(0, last.top - first.top);
    svg.style.height = len + "px";
    draw.style.strokeDasharray = len;
  }
  function update() {
    const top = steps[0].querySelector(".dot").getBoundingClientRect().top;
    const reach = window.innerHeight * 0.55 - top; // the line's tip sits at 55% of the viewport
    const p = reduced ? 1 : Math.min(1, Math.max(0, reach / (len || 1)));
    draw.style.strokeDashoffset = len * (1 - p);
    let lit = -1;
    steps.forEach((li, i) => {
      const y = li.querySelector(".dot").getBoundingClientRect().top - top;
      const on = reduced || y <= p * len + 1;
      li.classList.toggle("on", on);
      if (on) lit = i;
    });
    if (!reduced) show(Math.max(0, lit));
  }
  steps.forEach((li, i) => {
    li.tabIndex = 0;
    li.addEventListener("click", () => show(i));
    li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(i); } });
  });
  measure(); update(); if (reduced) show(0);
  let raf = 0;
  addEventListener("scroll", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(update); }, { passive: true });
  addEventListener("resize", () => { measure(); update(); });
})();

// 3. Two signatures: the record is approved only when a second, distinct key signs.
(function signatures() {
  const s1 = $("sign1"), s2 = $("sign2"), self = $("selfApprove"), state = $("recState"),
        note = $("ruleNote"), conv = $("converge"), [left, right] = conv.querySelectorAll("i");
  const reset = () => {
    s1.disabled = false; s2.disabled = true; self.disabled = true;
    $("mark1").textContent = "sin firmar"; $("mark2").textContent = "sin firmar";
    $("mark1").className = "mark"; $("mark2").className = "mark";
    state.textContent = "Sin propuesta"; state.className = "record-state";
    left.classList.remove("on"); right.classList.remove("on"); conv.classList.remove("done");
    note.textContent = ""; note.className = "rule-note";
  };
  s1.onclick = async () => {
    $("mark1").textContent = "G…COORD · " + (await sha256("coordinadora")).slice(0, 12);
    $("mark1").classList.add("signed");
    left.classList.add("on");
    state.textContent = "Pendiente · 1 de 2";
    s1.disabled = true; s2.disabled = false; self.disabled = false;
    note.textContent = "Falta una segunda firma de otro miembro.";
  };
  self.onclick = () => {
    note.textContent = "Rechazado: quien propone no puede aprobar. Error(Contract, #2)";
    note.className = "rule-note bad";
  };
  s2.onclick = async () => {
    $("mark2").textContent = "G…APROB · " + (await sha256("aprobador")).slice(0, 12);
    $("mark2").classList.add("signed");
    right.classList.add("on");
    setTimeout(() => {
      conv.classList.add("done");
      state.textContent = "Aprobado · 2 de 2"; state.className = "record-state ok";
      note.textContent = "Ejecutado: el contrato emite proposal_executed."; note.className = "rule-note";
    }, reduced ? 0 : 280);
    s2.disabled = true; self.disabled = true;
  };
  $("sigReset").onclick = reset;
  reset();
})();

// 5. Figures count up once, with tabular digits so nothing shifts.
once($("figures"), () => {
  document.querySelectorAll("#figures strong").forEach((el) => {
    const to = +el.dataset.to;
    if (reduced || to < 3) { el.textContent = to; return; }
    const t0 = performance.now(), dur = 900;
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / dur), eased = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(to * eased);
      if (k < 1) requestAnimationFrame(tick);
    };
    el.textContent = 0;
    requestAnimationFrame(tick);
  });
});

// 4. Verification: hash a dropped file in the browser and compare it.
(async function verification() {
  const sample = [
    "FACTURA DE EJEMPLO (no es un documento real)",
    "Papelería El Norte · NIT 900.000.000-0",
    "Cliente: Fundación Aurora · Proyecto: Útiles escolares 2027",
    "200 cuadernos · 300 lápices · 40 cajas de colores",
    "Total: 1.840,00 USDC · Fecha: 2027-02-03",
    "",
  ].join("\n");
  const blob = new Blob([sample], { type: "text/plain" });
  $("sample").href = URL.createObjectURL(blob);
  const expected = await sha256(await blob.arrayBuffer());
  $("expected").textContent = expected;

  const drop = $("drop"), input = $("file");
  async function check(file) {
    if (!file) return;
    $("verdict").textContent = "Calculando…"; $("verdict").className = "verdict";
    const actual = await sha256(await file.arrayBuffer());
    $("actual").textContent = actual;
    const ok = actual === expected;
    $("verdict").textContent = ok ? "Coincide: es el documento registrado" : "No coincide: no es el documento registrado";
    $("verdict").className = "verdict " + (ok ? "ok" : "bad");
  }
  input.addEventListener("change", () => check(input.files[0]));
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => check(e.dataTransfer.files[0]));
})();

// 6. Architecture: hovering or focusing a component highlights its flows.
(function architecture() {
  const arch = $("arch");
  if (!arch) return;
  const edges = [...arch.querySelectorAll(".edge")];
  const light = (id) => {
    arch.classList.add("dim");
    arch.querySelectorAll(".lit").forEach((el) => el.classList.remove("lit"));
    const ids = new Set([id]);
    edges.forEach((e) => {
      if (e.dataset.a === id || e.dataset.b === id) { e.classList.add("lit"); ids.add(e.dataset.a); ids.add(e.dataset.b); }
    });
    ids.forEach((n) => arch.querySelector(`.node[data-id="${n}"]`)?.classList.add("lit"));
  };
  const clear = () => { arch.classList.remove("dim"); arch.querySelectorAll(".lit").forEach((el) => el.classList.remove("lit")); };
  arch.querySelectorAll(".node").forEach((n) => {
    n.addEventListener("mouseenter", () => light(n.dataset.id));
    n.addEventListener("focus", () => light(n.dataset.id));
    n.addEventListener("mouseleave", clear);
    n.addEventListener("blur", clear);
  });
})();
