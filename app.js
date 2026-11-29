/* Synopsis Studio v2 — phone-first synopsis writing app (offline, device-only storage) */
"use strict";

/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const wc = s => (s || "").trim() ? s.trim().split(/\s+/).length : 0;
const ic = (n, c = "") => `<svg class="ic ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const isWide = () => matchMedia("(min-width:1024px)").matches;
const code = i => "§" + String(i + 1).padStart(2, "0");
function toast(msg, ms = 2200) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), ms); }
function getPath(o, p) { return p.split(".").reduce((a, k) => a == null ? a : a[k], o); }
function setPath(o, p, v) { const k = p.split("."); let x = o; k.slice(0, -1).forEach(s => { if (x[s] == null) x[s] = {}; x = x[s]; }); x[k[k.length - 1]] = v; }
const loaded = {};
function loadScript(src) { return loaded[src] || (loaded[src] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error("Could not load " + src)); }; document.head.appendChild(s); })); }

/* ================= storage: IndexedDB with localStorage fallback ================= */
const Store = {
  db: null, fallback: false,
  open() {
    return new Promise(res => {
      try {
        const r = indexedDB.open("synopsis-studio", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("projects", { keyPath: "id" });
        r.onsuccess = () => { this.db = r.result; res(); };
        r.onerror = () => { this.fallback = true; res(); };
      } catch (e) { this.fallback = true; res(); }
    });
  },
  _ls() { try { return JSON.parse(localStorage.getItem("ss_projects") || "{}"); } catch (e) { return {}; } },
  _lsw(o) { try { localStorage.setItem("ss_projects", JSON.stringify(o)); } catch (e) { toast("Storage is full. Download a backup."); } },
  tx(mode) { return this.db.transaction("projects", mode).objectStore("projects"); },
  all() {
    if (this.fallback) return Promise.resolve(Object.values(this._ls()));
    return new Promise(res => { const r = this.tx("readonly").getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); });
  },
  put(p) {
    if (this.fallback) { const o = this._ls(); o[p.id] = p; this._lsw(o); return Promise.resolve(); }
    return new Promise(res => { const r = this.tx("readwrite").put(JSON.parse(JSON.stringify(p))); r.onsuccess = res; r.onerror = res; });
  },
  del(id) {
    if (this.fallback) { const o = this._ls(); delete o[id]; this._lsw(o); return Promise.resolve(); }
    return new Promise(res => { const r = this.tx("readwrite").delete(id); r.onsuccess = res; r.onerror = res; });
  }
};
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

/* ================= project model ================= */
const blank = (name = "My synopsis") => ({
  id: uid(), name, updated: Date.now(), v: 2,
  meta: { title: "", student: "", regno: "", programme: "", dept: "", guide: "", coguide: "", hod: "",
    institution: "Yenepoya School of Allied Health Sciences (YSAHS), Yenepoya (Deemed to be University), Mangaluru", month: "" },
  prog: "other", text: {}, checks: {}, ready: {}, limits: {}, guidelines: "",
  pico: { type: "intervention", p: "", i: "", c: "", o: "", t: "" },
  gantt: { start: "", phases: [["Literature review & synopsis", 2], ["SRB & ethics approval", 2], ["Data collection", 6], ["Analysis", 1], ["Writing & corrections", 2], ["Submission", 1]] },
  budget: [["Consumables", 0], ["Printing & stationery", 0]], refs: [],
  pis: { purpose: "", procedure: "", duration: "", risks: "Minimal risk is expected from participation.", benefits: "There may be no direct benefit to you. The findings may help improve care for others in future.", compensation: "You will not be paid for taking part, and you will not be charged for any study procedure.", contact: "", ec: "Member Secretary, Yenepoya Ethics Committee, Yenepoya (Deemed to be University), Mangaluru" },
  front: { decl: true, cert: true, hod: true, toc: true }, path: {}, objs: []
});
let P = null, PROJECTS = [];
let saveT;
function save() { P.updated = Date.now(); clearTimeout(saveT); saveT = setTimeout(() => Store.put(P), 350); }
function hydrate(o) { const b = blank(); const p = Object.assign(b, o || {}); ["meta", "pico", "gantt", "pis", "front"].forEach(k => p[k] = Object.assign(blank()[k], (o || {})[k] || {})); return p; }
const lim = sec => P.limits[sec.id] || sec.limit;
const titleText = (fb = "Title of the study") => ((P.text.title || P.meta.title || "").split(/\n+/).map(x => x.trim()).find(Boolean)) || fb;
function status(sec) {
  const n = wc(P.text[sec.id]), [mn] = lim(sec);
  const has = n || (sec.id === "timeline" && P.gantt.start) || (sec.id === "refs" && P.refs.length) || (sec.id === "budget" && P.budget.some(b => +b[1]));
  if (!has) return "";
  const ck = sec.checks.filter((c, i) => P.checks[sec.id + i]).length;
  return (n >= mn || mn === 0) && ck === sec.checks.length ? "done" : "part";
}
const pct = () => Math.round(SECTIONS.filter(s => status(s) === "done").length / SECTIONS.length * 100);

/* ================= navigation ================= */
let VIEW = "write", SUB = null, TOOLSUB = null;
function go(view, sub = null, push = true) {
  VIEW = view;
  if (view === "write") SUB = sub; if (view === "toolkit") TOOLSUB = sub;
  if (push) history.pushState({ view, sub }, "", location.pathname + location.search);
  render(); window.scrollTo(0, 0);
}
window.addEventListener("popstate", e => { const s = e.state || { view: "write", sub: null }; VIEW = s.view; if (s.view === "write") SUB = s.sub; if (s.view === "toolkit") TOOLSUB = s.sub; if (!s.sub) { if (s.view === "write") SUB = null; if (s.view === "toolkit") TOOLSUB = null; } render(); });

function render() {
  $$("[data-act=nav]").forEach(b => b.classList.toggle("on", b.dataset.view === VIEW));
  $("#projName").textContent = P.name;
  const v = $("#view");
  v.innerHTML = (VIEW === "write" ? vWrite() : VIEW === "import" ? vImport() : VIEW === "toolkit" ? vToolkit() : vExport()) +
    `<footer class="foot">Synopsis Studio · prepared by Hemaraja Nayaka S, Dept. of Audiology & Speech-Language Pathology, Yenepoya Medical College Hospital, for the SRB–YEC-4 Research Orientation, YSAHS (4 Dec 2026). Your work stays on this device. Default limits and examples are teaching aids; follow the format issued by your SRB and guide.</footer>`;
  after();
}

/* ================= WRITE ================= */
function progPicker() {
  return `<label class="prog-pick">${ic("example")}<span>Examples for</span><select data-act-change="prog" aria-label="Programme for worked examples">${PROGRAMMES.map(([k, n]) => `<option value="${k}" ${P.prog === k ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
}
function vIndex() {
  const p = pct(), done = SECTIONS.filter(s => status(s) === "done").length;
  let h = `<div class="progress-card"><div class="ring" style="--p:${p}"><b>${p}%</b></div><div><div class="t">${done} of ${SECTIONS.length} sections complete</div><div class="s">${p >= 100 ? "Ready for your guide's review" : "Green tab = section written and checklist ticked"}</div></div></div>`;
  h += `<button class="idx ${SUB === "details" ? "on" : ""} ${P.meta.student && P.meta.guide ? "done" : P.meta.student || P.meta.title ? "part" : ""}" data-act="sec" data-id="details"><span class="tab">${ic("person")}</span><span class="nm">Investigator details<small>${esc(P.meta.student || "Name, programme, guide")}</small></span><span class="st"></span></button>`;
  let g = "";
  SECTIONS.forEach((s, i) => {
    if (s.group !== g) { g = s.group; h += `<div class="idx-group">${esc(g)}</div>`; }
    const st = status(s), n = wc(P.text[s.id]);
    h += `<button class="idx ${st} ${SUB === s.id ? "on" : ""}" data-act="sec" data-id="${s.id}"><span class="tab">${code(i)}</span><span class="nm">${esc(s.name)}<small>${n ? n + " words" : "Not started"}</small></span><span class="st">${st === "done" ? `<span class="pill ok">${ic("check")}</span>` : ""}</span></button>`;
  });
  return h;
}
function vWrite() {
  const head = `<div class="page-head"><div><div class="eyebrow">Research Orientation · From Idea to Approval</div><h1>Your synopsis dossier</h1></div>${progPicker()}</div>`;
  if (!isWide()) {
    if (!SUB) return head + vIndex();
    return SUB === "details" ? vDetails(true) : vEditor(SECTIONS.find(s => s.id === SUB), true);
  }
  const right = !SUB || SUB === "details" ? vDetails(false) : vEditor(SECTIONS.find(s => s.id === SUB), false);
  return head + `<div class="write-grid"><div class="write-index">${vIndex()}</div><div>${right}</div></div>`;
}
function backBar(label) { return `<button class="btn ghost sm" data-act="back">${ic("back")}${esc(label)}</button>`; }
function vDetails(phone) {
  const m = P.meta, f = (k, l, full) => `<label class="f ${full ? "full" : ""}">${l}<input type="text" data-bind="meta.${k}" value="${esc(m[k])}" autocomplete="off"></label>`;
  return `${phone ? `<div class="row" style="margin-bottom:10px">${backBar("Sections")}</div>` : ""}
  <div class="sheetcard"><h2>${ic("person")}Investigator details</h2><p class="note">These appear on the title page, declaration and certificates of your PDF and Word files.</p>
   <div class="stack">${f("title", "Working title")}
   <div class="grid2">${f("student", "Name of PG student")}${f("regno", "Register number")}
   <label class="f">Programme<select data-bind="meta.programme"><option value="">Select…</option>${PROGRAMMES.filter(p => p[0] !== "other").map(([k, n]) => `<option ${m.programme === n ? "selected" : ""}>${esc(n)}</option>`).join("")}<option ${m.programme === "Other" ? "selected" : ""}>Other</option></select></label>
   ${f("dept", "Department")}${f("guide", "Guide (name, designation)")}${f("coguide", "Co-guide (optional)")}${f("hod", "Head of Department")}${f("month", "Month and year of submission")}</div>
   ${f("institution", "Institution")}</div></div>
  <div class="sheetcard"><h2>${ic("alert")}Ten reasons synopses come back from review</h2><ol class="guide-list">${PITFALLS.map(p => `<li>${esc(p)}</li>`).join("")}</ol></div>
  ${phone ? "" : `<div class="sheetcard"><h2>${ic("import")}Already have notes?</h2><p class="note">Photograph handwritten pages, or drop a PDF or Word file. The app reads the text and sorts it into the right sections for you to check.</p><button class="btn hi" data-act="nav" data-view="import">${ic("scan")}Import notes</button></div>`}`;
}
let EDTAB = "guide";
function vEditor(sec, phone) {
  const i = SECTIONS.indexOf(sec), t = P.text[sec.id] || "", [mn, mx] = lim(sec), e = EX[P.prog] || EX.other, prog = PROGRAMMES.find(p => p[0] === P.prog)[1];
  const tabs = [["guide", "guide", "Guide"], ["example", "example", "Example"], ["check", "check", "Checklist"]];
  if (sec.tool) tabs.push(["tool", { pico: "target", sample: "calc", gantt: "calendar", budget: "wallet", refs: "book" }[sec.tool], { pico: "PICO builder", sample: "Sample size", gantt: "Gantt chart", budget: "Budget", refs: "References" }[sec.tool]]);
  if (P.guidelines) tabs.push(["srb", "file", "SRB format"]);
  if (!tabs.find(x => x[0] === EDTAB)) EDTAB = "guide";
  let panel = "";
  if (EDTAB === "guide") panel = `<ul class="guide-list">${sec.guide.map(g => `<li>${g}</li>`).join("")}</ul>`;
  if (EDTAB === "example") panel = `<div class="example"><div class="lab">Worked example · ${esc(prog)}</div>${sec.ex(e)}</div>${sec.id === "rq" && e.pico ? `<div class="tablewrap" style="margin-top:10px"><table><tr><th>P</th><td>${e.pico[0]}</td></tr><tr><th>I/E</th><td>${e.pico[1]}</td></tr><tr><th>C</th><td>${e.pico[2]}</td></tr><tr><th>O</th><td>${e.pico[3]}</td></tr></table></div>` : ""}`;
  if (EDTAB === "check") panel = `<div class="checks">${sec.checks.map((c, k) => `<label><input type="checkbox" data-check="${sec.id + k}" ${P.checks[sec.id + k] ? "checked" : ""}>${esc(c)}</label>`).join("")}</div>`;
  if (EDTAB === "tool") panel = TOOL_RENDER[sec.tool](true);
  if (EDTAB === "srb") panel = `<div style="max-height:360px;overflow:auto;white-space:pre-wrap;font-size:14.5px">${esc(P.guidelines)}</div>`;
  const prev = SECTIONS[i - 1], next = SECTIONS[i + 1];
  return `${phone ? `<div class="row" style="margin-bottom:10px">${backBar("Sections")}</div>` : ""}
  <div class="sheetcard">
   <div class="ed-head"><span class="ed-code">${code(i)} · ${esc(sec.group)}</span></div>
   <h1 style="font-size:clamp(22px,5vw,30px);font-weight:800;margin-bottom:12px">${esc(sec.name)}</h1>
   <textarea class="editor" id="ed" data-sec="${sec.id}" placeholder="Write your ${esc(sec.name.toLowerCase())} here. Tap Example below to see a model for your programme." spellcheck="true">${esc(t)}</textarea>
   <div class="meter" id="meter"><i></i></div>
   <div class="metaline"><span id="wcount"></span><span>Limit ${mn ? mn + "–" : "up to "}${mx} words${P.limits[sec.id] ? " (your SRB format)" : ""}</span></div>
   <ul class="lint" id="lint"></ul>
   <div class="seg" role="tablist">${tabs.map(([k, icn, l]) => `<button role="tab" class="${EDTAB === k ? "on" : ""}" data-act="edtab" data-tab="${k}">${ic(icn)}${l}</button>`).join("")}</div>
   <div id="edpanel">${panel}</div>
   <div class="ed-foot">${prev ? `<button class="btn ghost sm" data-act="sec" data-id="${prev.id}">${ic("back")}${esc(prev.name.split(" ")[0])}</button>` : `<span></span>`}${next ? `<button class="btn sm" data-act="sec" data-id="${next.id}">${esc(next.name.split(" ")[0])}${ic("next")}</button>` : `<button class="btn hi sm" data-act="nav" data-view="export">Export${ic("next")}</button>`}</div>
  </div>`;
}
function updEditor(sec) {
  const n = wc(P.text[sec.id]), [mn, mx] = lim(sec), m = $("#meter");
  if (!m) return;
  m.className = "meter" + (n > mx ? " over" : n < mn ? " under" : "");
  $("i", m).style.width = Math.min(100, mx ? n / mx * 100 : 0) + "%";
  $("#wcount").innerHTML = `<span class="pill ${n === 0 ? "mute" : n < mn ? "warn" : n > mx ? "bad" : "ok"} num">${n} words</span> ${n > mx ? "Over the limit by " + (n - mx) : n && n < mn ? "Below the suggested minimum" : ""}`;
  const L = lint(sec.id, P.text[sec.id] || "");
  $("#lint").innerHTML = L.map(x => `<li class="warn">${ic("alert")}<span>${esc(x)}</span></li>`).join("") || (n ? `<li class="ok">${ic("check")}<span>No common problems found.</span></li>` : "");
}
function lint(id, t) {
  const out = [], low = (t || "").toLowerCase(); if (!t.trim()) return out;
  if (id === "title") {
    if (wc(t) > lim(SECTIONS[0])[1]) out.push("Title is longer than the word limit.");
    if (/^\s*(a\s+)?study\s+(on|of|to)/i.test(t)) out.push("Avoid starting with 'A study on/of/to'. Begin with the content.");
    const ab = (t.match(/\b[A-Z]{2,6}\b/g) || []); if (ab.length) out.push("Abbreviations found (" + [...new Set(ab)].join(", ") + "). Expand them in the title.");
    if (!/(study|trial|survey|analysis|review|cohort|cross-sectional|comparative|randomi[sz]ed|pilot|experimental|qualitative)/i.test(t)) out.push("Consider naming the study design in the title.");
  }
  if (id === "aims") {
    const v = low.match(/\bto (know|understand|study|learn|see|find out|observe)\b/g);
    if (v) out.push("Vague verbs found (" + [...new Set(v)].join(", ") + "). Use estimate, compare, determine, assess or correlate.");
    if (!/aim/i.test(t)) out.push("State the aim separately from the objectives.");
  }
  if (id === "method") [["inclusion", "inclusion criteria"], ["exclusion", "exclusion criteria"], ["sample size", "sample size"], ["sampling", "sampling technique"], ["setting", "study setting"], ["duration", "study duration"], ["design", "study design"]].forEach(([k, l]) => { if (!low.includes(k)) out.push("Not found: " + l + "."); });
  if (id === "stats") {
    if (!/(spss|jamovi|r version|\br\b|stata|epi info|excel|python|graphpad|jasp)/i.test(t)) out.push("Name the statistical software and version.");
    if (!/(0\.05|p\s*<|significan)/i.test(t)) out.push("State the level of significance (e.g., p<0.05).");
    if (!/(normal|shapiro|kolmogorov)/i.test(t)) out.push("Mention how normality will be tested.");
  }
  if (id === "ethics") {
    if (!/consent/i.test(t)) out.push("Describe informed consent.");
    if (!/confidential|anonym/i.test(t)) out.push("Describe confidentiality or anonymisation.");
    if (!/icmr/i.test(t)) out.push("Cite the ICMR National Ethical Guidelines (2017).");
    if (P.pico.type === "intervention" && !/ctri/i.test(t)) out.push("Interventional study: mention prospective CTRI registration.");
  }
  if ((id === "intro" || id === "rol") && !/\[\d|\(\d|\d\]/.test(t) && wc(t) > 80) out.push("No citation numbers found. Reference every factual statement.");
  return out;
}

/* ================= TOOLS (shared between sections and toolkit) ================= */
function picoBuild() {
  const p = P.pico, Pp = p.p || "[population]", I = p.i || "[intervention]", C = p.c || "[comparison]", O = p.o || "[outcome]", T = p.t ? " " + p.t : "";
  return {
    intervention: [`In ${Pp}, does ${I} compared with ${C} improve ${O}${T}?`, `Effect of ${I} versus ${C} on ${O} among ${Pp}: a randomised controlled trial`, "RCT or quasi-experimental", "CONSORT (RCT) / TREND"],
    diagnostic: [`In ${Pp}, what is the diagnostic accuracy of ${I} compared with the reference standard ${C} for ${O}?`, `Diagnostic accuracy of ${I} compared with ${C} for ${O} among ${Pp}`, "Diagnostic accuracy study", "STARD"],
    prevalence: [`What is the prevalence of ${O} among ${Pp}${T}?`, `Prevalence of ${O} among ${Pp}${T}: a cross-sectional study`, "Cross-sectional", "STROBE"],
    association: [`Among ${Pp}, is ${I} associated with ${O} compared with ${C}?`, `Association between ${I} and ${O} among ${Pp}: an analytical study`, "Case-control, cohort or analytical cross-sectional", "STROBE"],
    prognosis: [`In ${Pp}, does ${I} predict ${O}${T}?`, `${I} as a predictor of ${O} among ${Pp}: a prospective cohort study`, "Prospective cohort", "STROBE / TRIPOD"],
    qualitative: [`What are the experiences of ${Pp} regarding ${I}?`, `Experiences of ${Pp} regarding ${I}: a qualitative study`, "Qualitative (interviews or focus groups)", "COREQ / SRQR"]
  }[p.type];
}
const TOOL_RENDER = {
  pico() {
    const p = P.pico, types = [["intervention", "Intervention / therapy"], ["diagnostic", "Diagnostic accuracy"], ["prevalence", "Prevalence / descriptive"], ["association", "Association / risk factor"], ["prognosis", "Prognosis"], ["qualitative", "Qualitative (PEO)"]];
    const f = (k, l) => `<label class="f">${l}<input type="text" data-bind="pico.${k}" data-live="pico" value="${esc(p[k])}"></label>`;
    return `<div class="stack"><label class="f">Type of question<select data-bind="pico.type" data-live="pico">${types.map(([k, n]) => `<option value="${k}" ${p.type === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <div class="grid2">${f("p", "P · Population")}${f("i", p.type === "qualitative" ? "E · Experience / phenomenon" : "I/E · Intervention or exposure")}${f("c", "C · Comparison / reference")}${f("o", "O · Outcome")}</div>${f("t", "T · Time frame or setting (optional)")}
    <div class="result" id="picoOut"></div>
    <div class="row"><button class="btn sm" data-act="picoIns">${ic("plus")}Add to Research Question</button><button class="btn ghost sm" data-act="picoTitle">${ic("swap")}Use as title</button></div></div>`;
  },
  sample() {
    return `<div class="tabs" id="ssTabs">${[["p1", "Single proportion"], ["m1", "Single mean"], ["p2", "Two proportions"], ["m2", "Two means"], ["pr", "Paired pre–post"], ["r", "Correlation"], ["dx", "Diagnostic (Buderer)"]].map(([k, n]) => `<button data-act="ssTab" data-k="${k}" class="${SSK === k ? "on" : ""}">${n}</button>`).join("")}</div>
    <div id="ssForm"></div><div class="result" id="ssOut" style="margin-top:12px"></div>
    <p class="note">Cite: Charan J, Biswas T. How to calculate sample size for different study designs in medical research? Indian J Psychol Med. 2013;35(2):121-6. Take p, SD or effect size from a published study or your pilot, and cite that source too.</p>
    <button class="btn sm" data-act="ssIns">${ic("plus")}Add to Materials & Methods</button>`;
  },
  gantt() {
    const g = P.gantt;
    return `<label class="f" style="max-width:240px">Start month<input type="month" data-bind="gantt.start" data-live="gantt" value="${esc(g.start)}"></label>
    <div class="tablewrap" style="margin-top:10px"><table><tr><th>Phase</th><th style="width:96px">Months</th><th style="width:52px"></th></tr>
    ${g.phases.map((p, i) => `<tr><td><input type="text" data-bind="gantt.phases.${i}.0" data-live="gantt" value="${esc(p[0])}"></td><td><input type="number" min="0" inputmode="numeric" data-bind="gantt.phases.${i}.1" data-num="1" data-live="gantt" value="${p[1]}"></td><td><button class="iconbtn" data-act="gDel" data-i="${i}" aria-label="Remove phase">${ic("trash")}</button></td></tr>`).join("")}</table></div>
    <div class="row" style="margin-top:8px"><button class="btn ghost sm" data-act="gAdd">${ic("plus")}Add phase</button></div>
    <div class="tablewrap" id="gOut" style="margin-top:12px"></div>`;
  },
  budget() {
    const tot = P.budget.reduce((a, b) => a + (+b[1] || 0), 0);
    return `<div class="tablewrap"><table><tr><th>Item</th><th style="width:130px">Amount (₹)</th><th style="width:52px"></th></tr>
    ${P.budget.map((b, i) => `<tr><td><input type="text" data-bind="budget.${i}.0" value="${esc(b[0])}"></td><td><input type="number" min="0" inputmode="numeric" data-bind="budget.${i}.1" data-num="1" data-live="budget" value="${b[1]}"></td><td><button class="iconbtn" data-act="bDel" data-i="${i}" aria-label="Remove item">${ic("trash")}</button></td></tr>`).join("")}
    <tr><th>Total</th><th class="num" id="bTot">₹ ${tot.toLocaleString("en-IN")}</th><th></th></tr></table></div>
    <div class="row" style="margin-top:8px"><button class="btn ghost sm" data-act="bAdd">${ic("plus")}Add item</button></div>`;
  },
  refs() {
    return `<div class="stack"><div class="sheetcard" style="box-shadow:none;background:var(--sheet-2)"><h2 style="font-size:16px">${ic("scan")}Import by DOI or PubMed ID</h2>
     <div class="row"><input type="text" id="rId" placeholder="10.4103/0253-7176.116232 or 23833349" style="flex:1;min-width:180px"><button class="btn sm" data-act="refFetch">${ic("plus")}Fetch</button></div>
     <p class="note">Looks up CrossRef (DOI) or PubMed (PMID) and formats the reference in Vancouver style. Needs internet.</p></div>
    <details><summary style="cursor:pointer;font-weight:700;padding:6px 0">Type a reference manually</summary>
     <div class="grid2" style="margin-top:8px"><label class="f full">Authors (e.g., Charan J, Biswas T)<input type="text" id="rA"></label><label class="f">Article title<input type="text" id="rT"></label>
     <label class="f">Journal (NLM abbreviation)<input type="text" id="rJ"></label><label class="f">Year<input type="text" id="rY" inputmode="numeric"></label><label class="f">Volume<input type="text" id="rV"></label><label class="f">Issue<input type="text" id="rI"></label><label class="f">Pages (e.g., 121-6)<input type="text" id="rP"></label><label class="f">DOI (optional)<input type="text" id="rD"></label></div>
     <button class="btn sm" data-act="refAdd" style="margin-top:8px">${ic("plus")}Add reference</button></details>
    ${P.refs.length ? `<ol style="padding-left:22px;margin:0">${P.refs.map((r, i) => `<li style="margin-bottom:8px">${esc(r)} <button class="iconbtn" data-act="refDel" data-i="${i}" aria-label="Remove reference" style="width:32px;height:32px">${ic("trash")}</button></li>`).join("")}</ol>` : `<p class="note">No references added yet. References listed here are numbered in the order you add them and appear at the end of your exports.</p>`}</div>`;
  }
};
/* --- sample size --- */
let SSK = "p1", ssText = "";
const Z = { a: { "0.05": 1.96, "0.01": 2.576 }, b: { "80": 0.8416, "90": 1.2816 } };
const SS = {
  p1: { f: [["p", "Expected proportion (0–1)", 0.5], ["d", "Absolute precision d", 0.05], ["N", "Population size (optional)", ""]], c: v => { let n = Z.a[v.alpha] ** 2 * v.p * (1 - v.p) / v.d ** 2; if (v.N > 0) n = n / (1 + (n - 1) / v.N); return [n, `n = Z²·p(1−p)/d² = ${Z.a[v.alpha]}² × ${v.p} × ${(1 - v.p).toFixed(2)} / ${v.d}²${v.N > 0 ? " (finite population correction)" : ""}`]; } },
  m1: { f: [["s", "Standard deviation (SD)", 10], ["d", "Absolute precision d", 2]], c: v => [Z.a[v.alpha] ** 2 * v.s ** 2 / v.d ** 2, `n = Z²·SD²/d² = ${Z.a[v.alpha]}² × ${v.s}² / ${v.d}²`] },
  p2: { f: [["p1", "Proportion in group 1", 0.2], ["p2", "Proportion in group 2", 0.08]], pw: 1, g: 1, c: v => { const pb = (v.p1 + v.p2) / 2, za = Z.a[v.alpha], zb = Z.b[v.power]; return [(za * Math.sqrt(2 * pb * (1 - pb)) + zb * Math.sqrt(v.p1 * (1 - v.p1) + v.p2 * (1 - v.p2))) ** 2 / (v.p1 - v.p2) ** 2, "n per group = [Zα√(2p̄q̄) + Zβ√(p₁q₁+p₂q₂)]² / (p₁−p₂)²"]; } },
  m2: { f: [["s", "Common SD", 10], ["d", "Clinically important difference", 5]], pw: 1, g: 1, c: v => [2 * (Z.a[v.alpha] + Z.b[v.power]) ** 2 * v.s ** 2 / v.d ** 2, `n per group = 2(Zα+Zβ)²·SD²/Δ² = 2(${Z.a[v.alpha]}+${Z.b[v.power]})² × ${v.s}² / ${v.d}²`] },
  pr: { f: [["s", "SD of the differences", 8], ["d", "Expected mean difference", 4]], pw: 1, c: v => [(Z.a[v.alpha] + Z.b[v.power]) ** 2 * v.s ** 2 / v.d ** 2, `n = (Zα+Zβ)²·SDd²/d² = (${Z.a[v.alpha]}+${Z.b[v.power]})² × ${v.s}² / ${v.d}²`] },
  r: { f: [["r", "Expected correlation r", 0.3]], pw: 1, c: v => { const C = 0.5 * Math.log((1 + v.r) / (1 - v.r)); return [((Z.a[v.alpha] + Z.b[v.power]) / C) ** 2 + 3, `n = [(Zα+Zβ)/C]² + 3, C = 0.5·ln[(1+r)/(1−r)] = ${C.toFixed(3)}`]; } },
  dx: { f: [["se", "Expected sensitivity (0–1)", 0.9], ["d", "Precision d", 0.07], ["prev", "Prevalence (0–1)", 0.4]], c: v => { const tp = Z.a[v.alpha] ** 2 * v.se * (1 - v.se) / v.d ** 2; return [tp / v.prev, `Cases = Z²·Se(1−Se)/d² = ${Math.ceil(tp)}; total = cases ÷ prevalence (Buderer, 1996). Repeat with specificity and use the larger total.`]; } }
};
function renderSS() {
  const d = SS[SSK], box = $("#ssForm"); if (!box) return;
  box.innerHTML = `<div class="grid2">${d.f.map(([k, l, v]) => `<label class="f">${l}<input type="number" step="any" inputmode="decimal" data-ss="${k}" value="${v}"></label>`).join("")}
   <label class="f">Significance (α)<select data-ss="alpha"><option value="0.05">0.05 (95% confidence)</option><option value="0.01">0.01 (99%)</option></select></label>
   ${d.pw ? `<label class="f">Power<select data-ss="power"><option value="80">80%</option><option value="90">90%</option></select></label>` : ""}
   <label class="f">Expected attrition (%)<input type="number" inputmode="numeric" data-ss="att" value="10"></label></div>`;
  calcSS();
}
function calcSS() {
  const v = { alpha: "0.05", power: "80" }; $$("[data-ss]").forEach(e => v[e.dataset.ss] = e.tagName === "SELECT" ? e.value : parseFloat(e.value));
  let r; try { r = SS[SSK].c(v); } catch (e) { r = [NaN, ""]; }
  const n = Math.ceil(r[0]), att = v.att || 0, adj = Math.ceil(n / (1 - att / 100)), per = SS[SSK].g ? " per group" : "";
  const o = $("#ssOut");
  if (!isFinite(n) || n <= 0 || att >= 100) { o.innerHTML = "Enter valid values."; ssText = ""; return; }
  o.innerHTML = `<div class="k">Final sample size</div><div class="big-num num">${adj}<small style="font-size:16px">${per}</small></div><div style="margin-top:6px">${n}${per} before adding ${att}% attrition.</div><div class="note" style="margin-top:6px">${esc(r[1])} · α=${v.alpha}${SS[SSK].pw ? " · power " + v.power + "%" : ""}</div>`;
  ssText = `Sample size: ${r[1]}, with α=${v.alpha}${SS[SSK].pw ? " and power of " + v.power + "%" : ""}, gives n = ${n}${per}. Allowing ${att}% attrition, the final sample size is ${adj}${per}. [Cite the source of the values used] (Charan & Biswas, 2013).`;
}
function ganttData() {
  const g = P.gantt; if (!g.start) return null; const total = g.phases.reduce((a, p) => a + (+p[1] || 0), 0); if (!total) return null;
  const [y, m] = g.start.split("-").map(Number);
  const months = [...Array(total)].map((_, i) => { const d = new Date(y, m - 1 + i, 1); return d.toLocaleString("en-GB", { month: "short" }) + " " + String(d.getFullYear()).slice(2); });
  let pos = 0; const rows = g.phases.map(p => { const s = pos; pos += (+p[1] || 0); const e = pos; return { name: p[0], on: i => i >= s && i < e }; });
  return { months, rows };
}
function renderGantt() {
  const o = $("#gOut"); if (!o) return; const g = ganttData();
  o.innerHTML = g ? `<table class="gantt"><tr><th>Phase</th>${g.months.map(x => `<th class="m">${x}</th>`).join("")}</tr>${g.rows.map(r => `<tr><td>${esc(r.name)}</td>${g.months.map((_, i) => `<td class="${r.on(i) ? "on" : ""}"></td>`).join("")}</tr>`).join("")}</table>` : `<p class="note">Choose a start month to draw the chart. Data collection should begin only after ethics approval.</p>`;
}
function renderPico() { const o = $("#picoOut"); if (!o) return; const m = picoBuild(); o.innerHTML = `<div class="k">Research question</div><div style="font-weight:700;margin-bottom:8px">${esc(m[0])}</div><div class="k">Suggested title</div><div style="margin-bottom:8px">${esc(m[1])}</div><div class="note">Design: ${m[2]} · Reporting guideline: ${m[3]}</div>`; }
function vancouver(authors, title, journal, year, vol, iss, pages, doi) {
  const au = authors.length > 6 ? authors.slice(0, 6).join(", ") + ", et al" : authors.join(", ");
  let r = `${au}. ${String(title).replace(/\.$/, "")}. ${journal}. ${year}${vol ? ";" + vol : ""}${iss ? "(" + iss + ")" : ""}${pages ? ":" + pages : ""}.`;
  if (doi) r += ` doi:${String(doi).replace(/^https?:\/\/(dx\.)?doi\.org\//, "")}`;
  return r.replace(/\s+/g, " ").trim();
}
async function fetchRef(id) {
  id = id.trim();
  if (/^\d{5,9}$/.test(id)) {
    const j = await (await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${id}&retmode=json`)).json();
    const r = j.result && j.result[id]; if (!r || r.error) throw new Error("PMID not found");
    const doi = (r.articleids || []).find(a => a.idtype === "doi");
    return vancouver((r.authors || []).map(a => a.name), r.title, r.source, (r.pubdate || "").slice(0, 4), r.volume, r.issue, r.pages, doi && doi.value);
  }
  const doi = id.replace(/^https?:\/\/(dx\.)?doi\.org\//, "").replace(/^doi:\s*/i, "");
  if (!/^10\.\S+\/\S+/.test(doi)) throw new Error("Enter a DOI (10.xxxx/…) or a PubMed ID (numbers only)");
  const m = (await (await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`)).json()).message;
  const au = (m.author || []).map(a => (a.family || a.name || "") + (a.given ? " " + a.given.split(/[\s-]+/).filter(Boolean).map(x => x[0].toUpperCase()).join("") : ""));
  const yr = ((m.issued || m.published || {})["date-parts"] || [[""]])[0][0];
  let pg = m.page || ""; const mm = pg.match(/^(\d+)-(\d+)$/); if (mm && mm[2].length === mm[1].length) { let k = 0; while (k < mm[1].length && mm[1][k] === mm[2][k]) k++; pg = mm[1] + "-" + mm[2].slice(k); }
  return vancouver(au, (m.title || [""])[0], (m["short-container-title"] || m["container-title"] || [""])[0], yr, m.volume, m.issue, pg, doi);
}

/* ================= IMPORT ================= */
const IMP = { files: [], segs: [], lang: lsGet("ss_ocr") || "eng", busy: false };
function vImport() {
  return `<div class="page-head"><div><div class="eyebrow">Import</div><h1>Turn notes into sections</h1></div></div>
  <div class="sheetcard">
   <div class="drop" id="drop">${ic("scan", "lg")}<div class="big">Drop files here</div><div class="note">Photos of handwritten or printed notes, scanned pages, PDF, Word (.docx) or text files</div>
    <div class="row" style="justify-content:center"><label class="btn hi">${ic("camera")}Take photo<input type="file" accept="image/*" capture="environment" id="camIn" hidden multiple></label><label class="btn ghost">${ic("file")}Choose files<input type="file" id="fileIn" hidden multiple accept="image/*,.pdf,.docx,.txt,.md"></label></div></div>
   <div class="grid2" style="margin-top:14px"><label class="f">Language of the notes (for photos and scans)<select id="ocrLang">${[["eng", "English"], ["eng+kan", "English + Kannada"], ["eng+mal", "English + Malayalam"], ["eng+hin", "English + Hindi"], ["eng+tel", "English + Telugu"]].map(([k, n]) => `<option value="${k}" ${IMP.lang === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
   <div class="note" style="align-self:end">Text is read on this device with free open-source OCR (Tesseract). The first photo downloads the reading engine once (about 5–15 MB), so use Wi-Fi. Printed text reads well; neat handwriting partly; cursive poorly. Always check the text before adding it.</div></div>
   <div class="queue" id="queue">${IMP.files.map(qItem).join("")}</div>
  </div>
  ${IMP.segs.length ? vMap() : `<div class="sheetcard"><h2>${ic("sliders")}How sorting works</h2><p class="note" style="margin:0">The app looks for headings such as "Introduction", "Objectives", "Inclusion criteria", "Statistical analysis" or "References" and proposes a section for each block. You review every block, change the section if needed, then add it to your synopsis. Nothing is added without your confirmation.</p></div>`}`;
}
function qItem(f) {
  return `<div class="qitem" id="q-${f.id}">${f.thumb ? `<img class="preview-thumb" src="${f.thumb}" alt="">` : `<span class="preview-thumb">${ic(f.kind === "pdf" ? "file" : f.kind === "docx" ? "word" : "file")}</span>`}
  <div style="min-width:0"><div class="nm">${esc(f.name)}</div><div class="note">${esc(f.msg || "")}</div><div class="bar"><i style="width:${Math.round((f.prog || 0) * 100)}%"></i></div></div>
  <span class="pill ${f.status === "done" ? "ok" : f.status === "error" ? "bad" : "mute"}">${f.status === "done" ? "Read" : f.status === "error" ? "Failed" : "Working"}</span></div>`;
}
function updQ(f) { const el = $("#q-" + f.id); if (el) el.outerHTML = qItem(f); }
function vMap() {
  const opts = id => [`<option value="">Do not add</option>`, `<option value="details" ${id === "details" ? "selected" : ""}>Title page details</option>`, ...SECTIONS.map((s, i) => `<option value="${s.id}" ${id === s.id ? "selected" : ""}>${code(i)} ${esc(s.name)}</option>`)].join("");
  return `<div class="sheetcard"><h2>${ic("sliders")}Review and sort <span class="pill mute">${IMP.segs.length} block${IMP.segs.length > 1 ? "s" : ""}</span></h2>
  <p class="note">Check each block, correct any misread words, and choose its section. "Add to end" keeps what you already wrote; "Replace" overwrites that section.</p>
  <div class="stack">${IMP.segs.map((s, k) => `<div class="map-item ${s.target ? "" : "off"}">
   <div class="top"><span class="pill ${s.guess ? "ok" : "warn"}">${s.guess ? "Heading found" : "Please choose"}</span><select data-seg="${k}" data-f="target" aria-label="Section for block ${k + 1}">${opts(s.target)}</select>
   <select data-seg="${k}" data-f="mode" aria-label="How to add block ${k + 1}"><option value="append" ${s.mode === "append" ? "selected" : ""}>Add to end</option><option value="replace" ${s.mode === "replace" ? "selected" : ""}>Replace</option></select><span class="note">${wc(s.text)} words${s.from ? " · " + esc(s.from) : ""}</span></div>
   <textarea data-seg="${k}" data-f="text" aria-label="Text of block ${k + 1}">${esc(s.text)}</textarea></div>`).join("")}</div>
  <div class="row" style="margin-top:14px"><button class="btn hi" data-act="mapApply">${ic("check")}Add to my synopsis</button><button class="btn ghost" data-act="mapClear">${ic("trash")}Discard</button></div></div>`;
}
function kindOf(f) { const n = f.name.toLowerCase(); if (f.type === "application/pdf" || n.endsWith(".pdf")) return "pdf"; if (n.endsWith(".docx")) return "docx"; if (f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|bmp|gif)$/.test(n)) return "image"; if (f.type.startsWith("text/") || /\.(txt|md)$/.test(n)) return "text"; return "other"; }
async function addFiles(list) {
  const files = [...list]; if (!files.length) return;
  for (const file of files) { IMP.files.push({ id: uid(), name: file.name || "photo.jpg", kind: kindOf(file), file, status: "work", prog: 0, msg: "Waiting" }); }
  if (VIEW !== "import") go("import"); else { $("#queue").innerHTML = IMP.files.map(qItem).join(""); }
  if (!IMP.busy) processQueue();
}
let OCRW = null, OCRLANG = null, ocrProg = null;
async function ocrWorker(onProg) {
  ocrProg = onProg;
  await loadScript("/vendor/tesseract.min.js");
  if (OCRW && OCRLANG === IMP.lang) return OCRW;
  if (OCRW) { try { await OCRW.terminate(); } catch (e) {} OCRW = null; }
  OCRW = await Tesseract.createWorker(IMP.lang, 1, { workerPath: "/vendor/tesseract.worker.min.js", logger: m => ocrProg && ocrProg(m) });
  OCRLANG = IMP.lang; return OCRW;
}
async function imageToCanvas(src) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("This image format cannot be read. Use JPG or PNG.")); i.src = src; });
  const sc = Math.min(1, 2200 / Math.max(img.width, img.height)); const c = document.createElement("canvas");
  c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), a = d.data; let mn = 255, mx = 0;
  for (let i = 0; i < a.length; i += 4) { const g = (a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114) | 0; a[i] = g; if (g < mn) mn = g; if (g > mx) mx = g; }
  const rg = Math.max(1, mx - mn);
  for (let i = 0; i < a.length; i += 4) { const v = Math.max(0, Math.min(255, (a[i] - mn) * 255 / rg)); a[i] = a[i + 1] = a[i + 2] = v; }
  x.putImageData(d, 0, 0); return c;
}
async function ocrCanvas(c, f, base, span) {
  const w = await ocrWorker(m => { if (m.status === "recognizing text") { f.prog = base + span * m.progress; f.msg = "Reading text…"; updQ(f); } else if (m.status) { f.msg = m.status.replace(/^\w/, s => s.toUpperCase()) + "…"; updQ(f); } });
  const r = await w.recognize(c); return r.data.text || "";
}
async function processQueue() {
  IMP.busy = true;
  let f;
  while ((f = IMP.files.find(x => x.status === "work" && !x.started))) {
    f.started = true;
    try {
      let text = "";
      if (f.kind === "image") {
        const url = URL.createObjectURL(f.file); f.thumb = url; f.msg = "Preparing image…"; updQ(f);
        const c = await imageToCanvas(url); text = await ocrCanvas(c, f, 0, 1);
      } else if (f.kind === "pdf") {
        await loadScript("/vendor/pdf.min.js"); pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.js";
        const pdf = await pdfjsLib.getDocument({ data: await f.file.arrayBuffer() }).promise;
        for (let p = 1; p <= pdf.numPages; p++) {
          f.msg = `Page ${p} of ${pdf.numPages}`; f.prog = (p - 1) / pdf.numPages; updQ(f);
          const page = await pdf.getPage(p), tc = await page.getTextContent();
          let t = ""; tc.items.forEach(it => { t += it.str; if (it.hasEOL) t += "\n"; else if (it.str && !/\s$/.test(it.str)) t += " "; });
          if (t.replace(/\s/g, "").length < 40) {
            const vp = page.getViewport({ scale: 2 }), c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
            await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
            t = await ocrCanvas(c, f, (p - 1) / pdf.numPages, 1 / pdf.numPages);
          }
          text += t + "\n\n";
        }
      } else if (f.kind === "docx") {
        f.msg = "Reading Word file…"; updQ(f); await loadScript("/vendor/mammoth.browser.min.js");
        text = (await mammoth.extractRawText({ arrayBuffer: await f.file.arrayBuffer() })).value;
      } else if (f.kind === "text") { text = await f.file.text(); }
      else throw new Error("Unsupported file type. Use images, PDF, .docx or .txt.");
      text = cleanText(text);
      if (!text.trim()) throw new Error("No readable text found. Try a sharper, well-lit photo.");
      const segs = mapText(text, f.name); IMP.segs.push(...segs);
      f.status = "done"; f.prog = 1; f.msg = `${wc(text)} words · ${segs.length} block${segs.length > 1 ? "s" : ""} found`;
    } catch (e) { f.status = "error"; f.msg = (e && e.message) || "Could not read this file"; if (/load/i.test(f.msg)) f.msg += ". Check your internet connection for the first use."; }
    updQ(f);
  }
  IMP.busy = false; if (VIEW === "import") render();
}
function cleanText(t) {
  return t.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/(\w)-\n(\w)/g, "$1$2").replace(/\n{3,}/g, "\n\n").split("\n").map(l => l.trim()).join("\n").trim();
}
function headingOf(line) {
  const raw = line.trim(); if (!raw || raw.length > 80) return null;
  const s = raw.replace(/^(\d+(\.\d+)*|[ivx]+|[a-h])[.)]\s*/i, "").replace(/[:.\-–]+\s*$/, "").trim();
  if (!s || s.split(/\s+/).length > 9) return null;
  for (const [id, re] of SECTION_KEYS) if (re.test(s)) {
    const rest = s.replace(re, "").trim();
    if (rest.split(/\s+/).filter(Boolean).length <= 4) return id;
  }
  return null;
}
function mapText(text, from) {
  const lines = text.split("\n"), segs = []; let cur = { target: "", guess: false, lines: [] };
  const push = () => { const t = cur.lines.join("\n").trim(); if (t) segs.push({ target: cur.target, guess: cur.guess, text: t, mode: "append", from }); };
  for (const ln of lines) {
    let h = headingOf(ln), rest = "";
    if (!h) { const m = ln.match(/^\s*([^:]{3,45}):\s*(\S.*)$/); if (m) { h = headingOf(m[1]); rest = m[2]; } }
    if (h) { push(); cur = { target: h, guess: true, lines: rest ? [rest] : [] }; } else cur.lines.push(ln);
  }
  push();
  segs.forEach(s => { if (!s.target) { s.target = wc(s.text) <= 30 && segs.length > 1 && s === segs[0] ? "title" : "intro"; s.guess = false; } if (s.target === "title") s.mode = "replace"; });
  const merged = []; segs.forEach(s => { const last = merged[merged.length - 1]; if (last && last.target === s.target) last.text += "\n\n" + s.text; else merged.push(s); });
  return merged;
}

/* ================= TOOLKIT ================= */
const TOOLS = [
  ["pathway", "flow", "Idea to approval", "The steps from topic to data collection"],
  ["design", "design", "Study design picker", "Answer 2 questions, get a design and guideline"],
  ["tests", "stats", "Statistical test picker", "Match each objective to the right test"],
  ["sample", "calc", "Sample size", "Seven formulas with attrition"],
  ["pico", "target", "PICO builder", "Question and title from PICO"],
  ["objectives", "list", "Objectives builder", "SMART objectives with action verbs"],
  ["consent", "consent", "Consent form maker", "Participant information sheet and ICF"],
  ["refs", "book", "References", "DOI and PubMed lookup, Vancouver style"],
  ["gantt", "calendar", "Gantt chart", "Timeline for your synopsis"],
  ["budget", "wallet", "Budget table", "Itemised costs and total"],
  ["guidelines", "sliders", "SRB format", "Paste guidelines and set word limits"]
];
let DT = { node: "start", trail: [] }, TP = { aim: "", out: "", grp: "" };
function vToolkit() {
  if (!TOOLSUB) return `<div class="page-head"><div><div class="eyebrow">Toolkit</div><h1>Research tools</h1></div>${progPicker()}</div>
   <div class="tools">${TOOLS.map(([k, icn, n, d]) => `<button class="tool" data-act="tool" data-k="${k}"><span class="ico">${ic(icn)}</span><b>${n}</b><span>${d}</span></button>`).join("")}</div>`;
  const t = TOOLS.find(x => x[0] === TOOLSUB);
  let body = "";
  if (TOOLSUB === "pathway") body = `<div class="flow">${PATHWAY.map((s, i) => `<div class="step ${P.path[s.k] ? "done" : ""}"><span class="dot">${P.path[s.k] ? ic("check") : i + 1}</span><div><b>${esc(s.t)}</b><div class="note">${esc(s.d)}</div><div class="out">Outcome: ${esc(s.out)}</div><label><input type="checkbox" data-path="${s.k}" ${P.path[s.k] ? "checked" : ""}>Done</label></div></div>`).join("")}</div><p class="note">A general pathway. Follow the current SOP and forms issued by your SRB and Ethics Committee.</p>`;
  if (TOOLSUB === "design") {
    const r = DT.node.startsWith("R:") ? DESIGNS[DT.node.slice(2)] : null, n = DESIGN_TREE[DT.node];
    body = r ? `<div class="result"><div class="k">Suggested design</div><div class="v">${esc(r.name)}</div>
      <div><b>Reporting guideline:</b> ${esc(r.guide)}</div><div><b>Sample size approach:</b> ${esc(r.ss)}</div><div><b>Typical analysis:</b> ${esc(r.tests)}</div><p style="margin:8px 0 0">${esc(r.note)}</p></div>
      <div class="row" style="margin-top:12px"><button class="btn sm" data-act="dtUse">${ic("plus")}Add to Materials & Methods</button><button class="btn ghost sm" data-act="dtReset">${ic("swap")}Start again</button></div>`
      : `<p style="font-weight:700;font-size:17px;margin:0 0 10px">${esc(n.q)}</p><div class="choice">${n.opts.map(([l, to]) => `<button data-act="dtGo" data-to="${to}"><span>${esc(l)}</span>${ic("next")}</button>`).join("")}</div>${DT.trail.length ? `<button class="btn ghost sm" data-act="dtBack" style="margin-top:12px">${ic("back")}Back</button>` : ""}`;
  }
  if (TOOLSUB === "tests") {
    const sel = (k, arr, l) => `<label class="f">${l}<select data-tp="${k}"><option value="">Choose…</option>${arr.map(([v, n]) => `<option value="${v}" ${TP[k] === v ? "selected" : ""}>${n}</option>`).join("")}</select></label>`;
    let res = "";
    if (TP.aim && TP.out && (TP.aim !== "compare" || TP.grp)) {
      const t = TP.aim === "compare" ? TESTS.compare[TP.out][TP.grp] : TESTS[TP.aim][TP.out];
      res = `<div class="result" style="margin-top:12px"><div class="k">Recommended test</div><div class="v">${esc(t)}</div><div class="note">Check normality first (Shapiro–Wilk for n &lt; 50, Kolmogorov–Smirnov for larger samples). Report effect sizes with 95% CI, not only p values.</div></div><button class="btn sm" data-act="tpIns" style="margin-top:10px">${ic("plus")}Add to Statistical Analysis</button>`;
    }
    body = `<div class="grid2">${sel("aim", TEST_AIMS, "What do you want to do?")}${sel("out", TEST_OUTCOMES, "Type of outcome variable")}${TP.aim === "compare" ? sel("grp", TEST_GROUPS, "Groups or measurements") : ""}</div>${res}`;
  }
  if (TOOLSUB === "objectives") {
    body = `<div class="grid2"><label class="f">Action verb<select id="obV">${OBJ_VERBS.map(v => `<option>${v}</option>`).join("")}</select></label><label class="f">Outcome / variable<input type="text" id="obO" placeholder="prevalence of digital eye strain"></label>
     <label class="f">Population<input type="text" id="obP" placeholder="university students aged 18–25"></label><label class="f">Comparison or factor (optional)<input type="text" id="obC" placeholder="daily screen time above 6 hours"></label>
     <label class="f">Setting or time (optional)<input type="text" id="obS" placeholder="at Yenepoya University"></label><label class="f">Type<select id="obT"><option value="Primary">Primary objective</option><option value="Secondary">Secondary objective</option></select></label></div>
     <button class="btn sm" data-act="obAdd" style="margin-top:10px">${ic("plus")}Build objective</button>
     ${P.objs.length ? `<ol style="padding-left:22px">${P.objs.map((o, i) => `<li style="margin:6px 0"><b>${esc(o.t)}:</b> ${esc(o.s)} <button class="iconbtn" data-act="obDel" data-i="${i}" aria-label="Remove" style="width:32px;height:32px">${ic("trash")}</button></li>`).join("")}</ol><button class="btn hi sm" data-act="obIns">${ic("plus")}Add all to Aim & Objectives</button>` : `<p class="note">Build one primary objective and two to four secondary objectives. Each should map to one outcome and one statistical test.</p>`}`;
  }
  if (TOOLSUB === "consent") {
    const p = P.pis, f = (k, l, ph = "") => `<label class="f">${l}<textarea data-bind="pis.${k}" rows="2" placeholder="${esc(ph)}">${esc(p[k])}</textarea></label>`;
    body = `<p class="note">Fills a participant information sheet (PIS) and informed consent form (ICF) using the elements in the ICMR National Ethical Guidelines (2017). Your study title, name and guide are taken from Investigator details. Check against the YEC template before submitting.</p>
     <div class="stack">${f("purpose", "Why is the study being done?", "To find out how common digital eye strain is among students…")}${f("procedure", "What will participants be asked to do?", "Answer a 10-minute questionnaire and undergo a painless eye examination…")}${f("duration", "How long will participation take?", "About 20 minutes on a single visit")}${f("risks", "Possible risks or discomforts")}${f("benefits", "Possible benefits")}${f("compensation", "Payment and costs")}${f("contact", "Investigator contact (phone / email)", "98xxxxxxxx, name@yenepoya.edu.in")}${f("ec", "Ethics Committee contact")}</div>
     <div class="row" style="margin-top:12px"><button class="btn hi sm" data-act="pisIns">${ic("plus")}Add PIS and ICF to Annexures</button><button class="btn ghost sm" data-act="pisCopy">${ic("copy")}Copy text</button></div>
     <p class="note">The English form must be translated into the participant's language (Kannada, Malayalam, Hindi as needed) with back-translation, as your Ethics Committee requires.</p>`;
  }
  if (["sample", "pico", "refs", "gantt", "budget"].includes(TOOLSUB)) body = TOOL_RENDER[TOOLSUB]();
  if (TOOLSUB === "guidelines") body = vGuidelines();
  return `<div class="row" style="margin-bottom:10px">${backBar("Toolkit")}</div><div class="sheetcard"><h2>${ic(t[1])}${esc(t[2])}</h2><p class="note" style="margin-top:0">${esc(t[3])}</p>${body}</div>`;
}
function vGuidelines() {
  return `<div class="stack"><label class="f">Paste your SRB synopsis format or guidelines<textarea id="gl" rows="8">${esc(P.guidelines)}</textarea></label>
  <div class="row"><button class="btn sm" data-act="glSave">${ic("save")}Save guidelines</button><label class="btn ghost sm">${ic("file")}Load .txt file<input type="file" id="glFile" accept=".txt,.md" hidden></label></div>
  <h3>Word limits per section</h3><div class="tablewrap"><table><tr><th>Section</th><th style="width:84px">Min</th><th style="width:84px">Max</th></tr>
  ${SECTIONS.map(s => { const l = P.limits[s.id]; return `<tr><td>${esc(s.name)}</td><td><input type="number" inputmode="numeric" min="0" data-l="${s.id}" data-i="0" value="${l ? l[0] : ""}" placeholder="${s.limit[0]}"></td><td><input type="number" inputmode="numeric" min="0" data-l="${s.id}" data-i="1" value="${l ? l[1] : ""}" placeholder="${s.limit[1]}"></td></tr>`; }).join("")}</table></div>
  <div class="row"><button class="btn sm" data-act="limSave">${ic("save")}Save limits</button><button class="btn ghost sm" data-act="limReset">Reset to defaults</button></div>
  <h3>Share with your class</h3><p class="note" style="margin:0">Coordinators: save the guidelines and limits as a pack file and send it on WhatsApp or email. Students load it here in one tap.</p>
  <div class="row"><button class="btn sm" data-act="packDl">${ic("export")}Download guideline pack</button><label class="btn ghost sm">${ic("import")}Load guideline pack<input type="file" id="packUp" accept=".json,application/json" hidden></label></div></div>`;
}
function pisText() {
  const m = P.meta, p = P.pis, t = titleText("[Study title]");
  return `ANNEXURE: PARTICIPANT INFORMATION SHEET
Study title: ${t}
Investigator: ${m.student || "[Name]"}, ${m.programme || "[Programme]"}${m.dept ? ", " + m.dept : ""}
Guide: ${m.guide || "[Guide]"}${m.coguide ? "; Co-guide: " + m.coguide : ""}

You are invited to take part in a research study. Please read this information carefully and ask any questions before you decide.

1. Why is this study being done? ${p.purpose || "[Purpose]"}
2. What will you be asked to do? ${p.procedure || "[Procedures]"}
3. How long will it take? ${p.duration || "[Duration]"}
4. Are there any risks? ${p.risks}
5. Are there any benefits? ${p.benefits}
6. Payment and costs: ${p.compensation}
7. Confidentiality: Your name and personal details will be kept confidential. Data will be stored securely, identified only by a code, and used only for research. Results will be published without identifying you.
8. Voluntary participation: Taking part is your choice. You may refuse or withdraw at any time without giving a reason, and your care will not be affected.
9. Contact: For questions about the study, contact ${p.contact || "[investigator phone / email]"}. For questions about your rights as a participant, contact the ${p.ec}.

ANNEXURE: INFORMED CONSENT FORM
Study title: ${t}
Participant ID: ____________

Please initial each box:
[ ] I confirm that I have read (or had read to me) and understood the information sheet for the above study, and have had the opportunity to ask questions.
[ ] I understand that my participation is voluntary and that I am free to withdraw at any time, without giving any reason, without my medical care or legal rights being affected.
[ ] I understand that the investigators, the Ethics Committee and regulatory authorities may look at my records for this study. I understand that my identity will not be revealed in any information released or published.
[ ] I agree not to restrict the use of any data or results that arise from this study, provided such use is only for scientific purposes.
[ ] I agree to take part in the above study.

Name of participant: ______________________  Signature / thumb impression: ____________  Date: ________
Name of witness (if participant cannot read): ______________  Signature: ____________  Date: ________
Name of investigator: ${m.student || "______________________"}  Signature: ____________  Date: ________`;
}

/* ================= EXPORT ================= */
function vExport() {
  const p = pct(), rc = READINESS.filter((r, i) => P.ready[i]).length, ready = p >= 100 && rc === READINESS.length;
  const rows = SECTIONS.map((s, i) => { const n = wc(P.text[s.id]), [mn, mx] = lim(s), st = status(s); return `<tr><td><span class="ed-code">${code(i)}</span> ${esc(s.name)}</td><td class="num">${n}</td><td class="num">${mn ? mn + "–" : "≤"}${mx}</td><td><span class="pill ${st === "done" ? "ok" : st === "part" ? "warn" : "mute"}">${st === "done" ? "Complete" : st === "part" ? "In progress" : "Empty"}</span></td></tr>`; }).join("");
  const fo = (k, l, d) => `<label class="opt"><input type="checkbox" data-bind="front.${k}" ${P.front[k] ? "checked" : ""}><span><b>${l}</b><br><span class="note">${d}</span></span></label>`;
  return `<div class="page-head"><div><div class="eyebrow">Export</div><h1>Print-ready synopsis</h1></div></div>
  <div class="grid2"><div>
   <div class="sheetcard"><div class="stampbox"><div class="stamp ${ready ? "ready" : ""}">${ready ? "Ready<br>for SRB" : p + "%<br>written"}</div><div><h2 style="margin:0 0 4px">${ready ? "Ready to submit to your guide" : "Keep going"}</h2><p class="note" style="margin:0">${ready ? "All sections and the submission checklist are complete." : `${SECTIONS.filter(s => status(s) === "done").length} of ${SECTIONS.length} sections complete · checklist ${rc}/${READINESS.length}`}</p></div></div></div>
   <div class="sheetcard"><h2>${ic("export")}Download</h2>
    <div class="export-actions"><button class="btn hi" data-act="exPdf">${ic("file")}PDF (A4)</button><button class="btn" data-act="exDocx">${ic("word")}Word (.docx)</button><button class="btn ghost" data-act="exShare">${ic("share")}Share PDF</button><button class="btn ghost" data-act="exCopy">${ic("copy")}Copy all text</button></div>
    <p class="note">A4, Times 12 pt, 1.5 spacing, 25 mm binding margin, numbered pages, contents page. Use "Share PDF" to send it to your guide on WhatsApp or email from your phone. Text in Kannada or other Indian scripts exports correctly in Word; the PDF supports English text.</p>
    <h3>Pages before the synopsis</h3>${fo("decl", "Declaration by the candidate", "Signed statement that this is your own work")}${fo("cert", "Certificate by the guide", "Guide (and co-guide) certify the synopsis")}${fo("hod", "Endorsement by the Head of Department", "Forwarding note with HOD signature")}${fo("toc", "Table of contents", "With page numbers")}
   </div>
   <div class="sheetcard"><h2>${ic("stamp")}Submission checklist <span class="pill ${rc === READINESS.length ? "ok" : "warn"}">${rc}/${READINESS.length}</span></h2><div class="checks">${READINESS.map((r, i) => `<label><input type="checkbox" data-ready="${i}" ${P.ready[i] ? "checked" : ""}>${esc(r)}</label>`).join("")}</div></div>
  </div><div>
   <div class="sheetcard"><h2>${ic("list")}Section status</h2><div class="tablewrap"><table><tr><th>Section</th><th>Words</th><th>Limit</th><th>Status</th></tr>${rows}</table></div></div>
   <div class="sheetcard"><h2>${ic("save")}Backup and projects</h2><p class="note">Your writing is stored only on this device. Download a backup before changing phones or clearing browser data.</p>
    <div class="row"><button class="btn ghost sm" data-act="bk">${ic("save")}Download backup</button><label class="btn ghost sm">${ic("import")}Restore backup<input type="file" id="rsIn" accept=".json,application/json" hidden></label><button class="btn ghost sm" data-act="projects">${ic("folder")}Manage synopses</button></div>
    <textarea id="copyBox" hidden readonly rows="6" style="margin-top:10px"></textarea></div>
  </div></div>`;
}

/* ---------- PDF (A4) with jsPDF ---------- */
const PDF_MAP = { "−": "-", "\u2009": " ", "\u202f": " ", "≥": ">=", "≤": "<=", "≠": "!=", "≈": "~", "α": "alpha", "β": "beta", "χ": "chi", "Δ": "Delta", "δ": "delta", "σ": "sigma", "Σ": "Sigma", "μ": "µ", "√": "sqrt", "→": "->", "←": "<-", "′": "'", "″": '"', "✓": "v", "₀": "0", "₁": "1", "₂": "2", "₃": "3", "⁴": "4", "̄": "", " ": " ", "₹": "Rs.", "•": "•" };
const CP1252 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
let pdfLost = 0;
function pdfSafe(s) { return String(s ?? "").replace(/./gsu, ch => { if (PDF_MAP[ch] !== undefined) return PDF_MAP[ch]; const c = ch.codePointAt(0); if (c < 256 || CP1252.includes(ch)) return ch; pdfLost++; return "?"; }); }
async function buildPDF() {
  if (!window.jspdf) await loadScript("/vendor/jspdf.umd.min.js");
  if (!window.jspdf.jsPDF.API.autoTable) await loadScript("/vendor/jspdf.plugin.autotable.min.js");
  pdfLost = 0;
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const W = 210, H = 297, L = 25, R = 20, T = 22, B = 24, TW = W - L - R, LH = 6.35;
  const m = P.meta, title = pdfSafe(titleText());
  let y = T; const toc = [];
  const page = () => doc.getCurrentPageInfo().pageNumber;
  const ensure = h => { if (y + h > H - B) { doc.addPage(); y = T; } };
  const font = (st = "normal", sz = 12) => { doc.setFont("times", st); doc.setFontSize(sz); };
  function justifyLine(line, x, yy, w) {
    const words = line.trim().split(/\s+/); if (words.length < 2) { doc.text(line, x, yy); return; }
    const tw = words.reduce((a, wd) => a + doc.getTextWidth(wd), 0), gap = (w - tw) / (words.length - 1);
    if (gap > doc.getTextWidth(" ") * 3) { doc.text(line, x, yy); return; }
    let cx = x; words.forEach(wd => { doc.text(wd, cx, yy); cx += doc.getTextWidth(wd) + gap; });
  }
  function para(text, o = {}) {
    font(o.bold ? "bold" : o.italic ? "italic" : "normal", o.size || 12);
    const ind = o.indent || 0, w = TW - ind, lh = o.lh || LH;
    String(text).split(/\n/).forEach((src, pi, arr) => {
      const lines = doc.splitTextToSize(pdfSafe(src), w);
      if (!lines.length || !src.trim()) { y += lh * 0.5; return; }
      lines.forEach((ln, i) => {
        ensure(lh); const last = i === lines.length - 1;
        if (o.center) doc.text(ln, W / 2, y, { align: "center" });
        else if (o.just !== false && !last) justifyLine(ln, L + ind, y, w);
        else doc.text(ln, L + ind + (o.hang && i > 0 ? o.hang : 0), y);
        y += lh;
      });
    });
    y += o.after ?? 2.5;
  }
  function heading(text, num) { ensure(LH * 4); y += 4; font("bold", 13); const t = (num ? num + ". " : "") + text.toUpperCase(); doc.text(pdfSafe(t), L, y); toc.push({ t: (num ? num + ". " : "") + text, p: page() }); y += LH + 1.5; }
  function table(head, body, opts = {}) {
    doc.autoTable(Object.assign({ startY: y, head: [head], body, theme: "grid", margin: { left: L, right: R, top: T, bottom: B },
      styles: { font: "times", fontSize: 10, cellPadding: 1.6, lineColor: [120, 120, 120], lineWidth: 0.2, textColor: [20, 20, 20] },
      headStyles: { fillColor: [29, 47, 82], textColor: 255, fontStyle: "bold" } }, opts));
    y = doc.lastAutoTable.finalY + 5;
  }
  // Title page
  doc.setDrawColor(29, 47, 82); doc.setLineWidth(0.8); doc.rect(12, 12, W - 24, H - 24); doc.setLineWidth(0.3); doc.rect(14, 14, W - 28, H - 28);
  y = 40; para(m.institution, { center: 1, bold: 1, size: 14, after: 6 });
  para("SYNOPSIS", { center: 1, bold: 1, size: 13, after: 1 }); para("submitted to the Scientific Review Board", { center: 1, italic: 1, after: 14 });
  font("bold", 17); const tl = doc.splitTextToSize(title, TW - 10); tl.forEach(l => { doc.text(l, W / 2, y, { align: "center" }); y += 8; }); y += 14;
  para("Submitted by", { center: 1, italic: 1, after: 1 });
  para([m.student || "[Name of candidate]", m.regno ? "Reg. No. " + m.regno : "", m.programme, m.dept].filter(Boolean).join("\n"), { center: 1, bold: 1, after: 12 });
  para("Under the guidance of", { center: 1, italic: 1, after: 1 }); para(m.guide || "[Guide]", { center: 1, bold: 1, after: m.coguide ? 6 : 12 });
  if (m.coguide) { para("Co-guide", { center: 1, italic: 1, after: 1 }); para(m.coguide, { center: 1, bold: 1, after: 12 }); }
  y = H - 45; para(m.month || new Date().toLocaleString("en-GB", { month: "long", year: "numeric" }), { center: 1, after: 0 });
  const sign = (rows) => { y = Math.max(y + 12, H - B - rows.length * LH * 1.2 - 6); rows.forEach(([a, b]) => { font("normal", 12); doc.text(pdfSafe(a), L, y); if (b) doc.text(pdfSafe(b), W - R, y, { align: "right" }); y += LH * 1.2; }); };
  if (P.front.decl) { doc.addPage(); y = T + 10; font("bold", 14); doc.text("DECLARATION BY THE CANDIDATE", W / 2, y, { align: "center" }); toc.push({ t: "Declaration by the candidate", p: page() }); y += 14;
    para(`I hereby declare that this synopsis entitled "${titleText("[title]")}" is a bonafide and genuine research proposal prepared by me under the guidance of ${m.guide || "[guide]"}${m.coguide ? " and the co-guidance of " + m.coguide : ""}. This work has not been submitted earlier, in part or in full, for any degree or diploma of this or any other university.`);
    sign([["Date:", "Signature of the candidate"], ["Place:", m.student || "[Name]"]]); }
  if (P.front.cert) { doc.addPage(); y = T + 10; font("bold", 14); doc.text("CERTIFICATE BY THE GUIDE", W / 2, y, { align: "center" }); toc.push({ t: "Certificate by the guide", p: page() }); y += 14;
    para(`This is to certify that the synopsis entitled "${titleText("[title]")}" is a bonafide research proposal prepared by ${m.student || "[candidate]"}${m.programme ? ", " + m.programme : ""}, under my guidance and supervision, in partial fulfilment of the requirements of the programme.`);
    sign([["Date:", "Signature of the guide"], ["Place:", m.guide || "[Guide]"]].concat(m.coguide ? [["", ""], ["", "Signature of the co-guide"], ["", m.coguide]] : [])); }
  if (P.front.hod) { doc.addPage(); y = T + 10; font("bold", 14); doc.text("ENDORSEMENT BY THE HEAD OF THE DEPARTMENT", W / 2, y, { align: "center" }); toc.push({ t: "Endorsement by the Head of the Department", p: page() }); y += 14;
    para(`This is to certify that the synopsis entitled "${titleText("[title]")}" prepared by ${m.student || "[candidate]"} under the guidance of ${m.guide || "[guide]"} is forwarded to the Scientific Review Board for review.`);
    sign([["Date:", "Signature of the Head of the Department"], ["Place:", m.hod || "[Name]"]]); }
  const tocAt = page() + 1;
  // Body
  doc.addPage(); y = T; let n = 0;
  SECTIONS.filter(s => s.id !== "title").forEach(s => {
    const c = (P.text[s.id] || "").trim(), g = s.id === "timeline" ? ganttData() : null, hasB = s.id === "budget" && P.budget.some(b => +b[1]), hasR = s.id === "refs" && P.refs.length;
    if (!c && !g && !hasB && !hasR) return;
    n++; heading(s.name, n);
    if (c) c.split(/\n{2,}/).forEach(pp => para(pp));
    if (g) table(["Phase", ...g.months], g.rows.map(r => [pdfSafe(r.name), ...g.months.map(() => "")]), { styles: { font: "times", fontSize: 8, cellPadding: 1.2, lineColor: [120, 120, 120], lineWidth: 0.2 }, columnStyles: { 0: { cellWidth: 46 } }, didParseCell: d => { if (d.section === "body" && d.column.index > 0 && g.rows[d.row.index].on(d.column.index - 1)) d.cell.styles.fillColor = [29, 47, 82]; } });
    if (hasB) { const tot = P.budget.reduce((a, b) => a + (+b[1] || 0), 0); table(["Item", "Amount (Rs.)"], [...P.budget.filter(b => b[0] || +b[1]).map(b => [pdfSafe(b[0]), (+b[1] || 0).toLocaleString("en-IN")]), [{ content: "Total", styles: { fontStyle: "bold" } }, { content: tot.toLocaleString("en-IN"), styles: { fontStyle: "bold" } }]], { columnStyles: { 1: { halign: "right", cellWidth: 40 } } }); }
    if (hasR) P.refs.forEach((r, i) => para((i + 1) + ".  " + r, { just: false, hang: 7, lh: 5.6, after: 1.5 }));
  });
  // Contents page
  if (P.front.toc) {
    doc.insertPage(tocAt); doc.setPage(tocAt); y = T + 10; font("bold", 14); doc.text("CONTENTS", W / 2, y, { align: "center" }); y += 14;
    toc.forEach(e => { const pg = e.p >= tocAt ? e.p + 1 : e.p; font("normal", 12); const t = pdfSafe(e.t); doc.text(t, L, y); const tw = doc.getTextWidth(t), pw = doc.getTextWidth(String(pg)); let dots = ""; while (doc.getTextWidth(dots + " .") < TW - tw - pw - 4) dots += " ."; doc.text(dots, L + tw + 1, y); doc.text(String(pg), W - R, y, { align: "right" }); y += LH * 1.25; });
  }
  // Header and footer
  const total = doc.getNumberOfPages(), short = title.length > 70 ? title.slice(0, 67) + "..." : title;
  for (let i = 2; i <= total; i++) { doc.setPage(i); font("italic", 9); doc.setTextColor(90); doc.text(short, W - R, 13, { align: "right" }); doc.setDrawColor(170); doc.setLineWidth(0.2); doc.line(L, 15, W - R, 15); font("normal", 10); doc.text(`Page ${i} of ${total}`, W / 2, H - 12, { align: "center" }); doc.setTextColor(0); }
  doc.setProperties({ title: titleText("Synopsis"), author: m.student || "", subject: "Synopsis for Scientific Review Board", creator: "Synopsis Studio" });
  return doc.output("blob");
}

/* ---------- Word (.docx) ---------- */
const xe = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const RPR = (o = {}) => `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${o.b ? "<w:b/>" : ""}${o.i ? "<w:i/>" : ""}<w:sz w:val="${o.sz || 24}"/><w:szCs w:val="${o.sz || 24}"/></w:rPr>`;
const WP = (text, o = {}) => `<w:p><w:pPr>${o.h ? '<w:keepNext/><w:outlineLvl w:val="0"/>' : ""}<w:spacing w:before="${o.before || 0}" w:after="${o.after ?? 120}" w:line="${o.line || 360}" w:lineRule="auto"/>${o.ind ? `<w:ind w:left="${o.ind}" w:hanging="${o.ind}"/>` : ""}${o.center ? '<w:jc w:val="center"/>' : o.right ? '<w:jc w:val="right"/>' : o.just ? '<w:jc w:val="both"/>' : ""}</w:pPr>${String(text).split("\n").map((ln, i) => (i ? "<w:r><w:br/></w:r>" : "") + `<w:r>${RPR(o)}<w:t xml:space="preserve">${xe(ln)}</w:t></w:r>`).join("")}</w:p>`;
const WPB = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
function WTBL(rows, shade) {
  const bd = "<w:tblBorders>" + ["top", "left", "bottom", "right", "insideH", "insideV"].map(k => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="888888"/>`).join("") + "</w:tblBorders>";
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>${bd}</w:tblPr>${rows.map((r, ri) => `<w:tr>${r.map((c, ci) => `<w:tc><w:tcPr>${ri === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="1D2F52"/>' : shade && shade(ri, ci) ? '<w:shd w:val="clear" w:color="auto" w:fill="1D2F52"/>' : ""}</w:tcPr>${ri === 0 ? `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${xe(c)}</w:t></w:r></w:p>` : WP(c, { sz: 20, line: 240, after: 0 })}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>${WP("", { after: 0 })}`;
}
function docxBody() {
  const m = P.meta, t = titleText(); let x = "";
  x += WP(m.institution, { center: 1, b: 1, sz: 28, before: 600, after: 240 }) + WP("SYNOPSIS", { center: 1, b: 1, sz: 26, after: 0 }) + WP("submitted to the Scientific Review Board", { center: 1, i: 1, after: 600 });
  x += WP(t, { center: 1, b: 1, sz: 34, after: 600 }) + WP("Submitted by", { center: 1, i: 1, after: 0 }) + WP([m.student || "[Name of candidate]", m.regno ? "Reg. No. " + m.regno : "", m.programme, m.dept].filter(Boolean).join("\n"), { center: 1, b: 1, after: 360 });
  x += WP("Under the guidance of", { center: 1, i: 1, after: 0 }) + WP(m.guide || "[Guide]", { center: 1, b: 1, after: 240 }) + (m.coguide ? WP("Co-guide", { center: 1, i: 1, after: 0 }) + WP(m.coguide, { center: 1, b: 1, after: 240 }) : "");
  x += WP(m.month || new Date().toLocaleString("en-GB", { month: "long", year: "numeric" }), { center: 1, before: 600 });
  const front = (head, body, signs) => WPB + WP(head, { center: 1, b: 1, sz: 28, before: 240, after: 360, h: 1 }) + WP(body, { just: 1 }) + WP("", { after: 1200 }) + signs.map(([a, b]) => (b ? WP(b, { right: 1, after: 0 }) : "") + WP(a || " ", { after: 120 })).join("");
  if (P.front.decl) x += front("DECLARATION BY THE CANDIDATE", `I hereby declare that this synopsis entitled "${t}" is a bonafide and genuine research proposal prepared by me under the guidance of ${m.guide || "[guide]"}${m.coguide ? " and the co-guidance of " + m.coguide : ""}. This work has not been submitted earlier, in part or in full, for any degree or diploma of this or any other university.`, [["Date:", "Signature of the candidate"], ["Place:", m.student || "[Name]"]]);
  if (P.front.cert) x += front("CERTIFICATE BY THE GUIDE", `This is to certify that the synopsis entitled "${t}" is a bonafide research proposal prepared by ${m.student || "[candidate]"}${m.programme ? ", " + m.programme : ""}, under my guidance and supervision, in partial fulfilment of the requirements of the programme.`, [["Date:", "Signature of the guide"], ["Place:", m.guide || "[Guide]"]].concat(m.coguide ? [["", ""], ["", "Signature of the co-guide"], ["", m.coguide]] : []));
  if (P.front.hod) x += front("ENDORSEMENT BY THE HEAD OF THE DEPARTMENT", `This is to certify that the synopsis entitled "${t}" prepared by ${m.student || "[candidate]"} under the guidance of ${m.guide || "[guide]"} is forwarded to the Scientific Review Board for review.`, [["Date:", "Signature of the Head of the Department"], ["Place:", m.hod || "[Name]"]]);
  if (P.front.toc) x += WPB + WP("CONTENTS", { center: 1, b: 1, sz: 28, after: 240 }) + `<w:p><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-1" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r>${RPR({ i: 1, sz: 22 })}<w:t>Right-click here and choose Update Field to build the contents list.</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
  x += WPB; let n = 0;
  SECTIONS.filter(s => s.id !== "title").forEach(s => {
    const c = (P.text[s.id] || "").trim(); let extra = "";
    if (s.id === "timeline") { const g = ganttData(); if (g) extra = WTBL([["Phase", ...g.months], ...g.rows.map(r => [r.name, ...g.months.map(() => "")])], (ri, ci) => ri > 0 && ci > 0 && g.rows[ri - 1].on(ci - 1)); }
    if (s.id === "budget" && P.budget.some(b => +b[1])) { const tot = P.budget.reduce((a, b) => a + (+b[1] || 0), 0); extra = WTBL([["Item", "Amount (Rs.)"], ...P.budget.filter(b => b[0] || +b[1]).map(b => [b[0], (+b[1] || 0).toLocaleString("en-IN")]), ["Total", tot.toLocaleString("en-IN")]]); }
    if (s.id === "refs" && P.refs.length) extra = P.refs.map((r, i) => WP((i + 1) + ".\t" + r, { line: 276, ind: 400 })).join("");
    if (!c && !extra) return;
    n++; x += WP(n + ". " + s.name.toUpperCase(), { b: 1, sz: 26, before: 240, h: 1 });
    if (c) c.split(/\n{2,}/).forEach(pp => x += WP(pp, { just: 1 }));
    x += extra;
  });
  return x;
}
async function buildDocx() {
  if (typeof JSZip === "undefined") await loadScript("/vendor/jszip.min.js");
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const z = new JSZip();
  z.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>');
  z.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdF1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rIdS1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>');
  z.file("word/settings.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ${W}><w:updateFields w:val="true"/></w:settings>`);
  z.file("word/footer1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r>${RPR({ sz: 20 })}<w:t xml:space="preserve">Page </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r>${RPR({ sz: 20 })}<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r>${RPR({ sz: 20 })}<w:t>2</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`);
  z.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${docxBody()}<w:sectPr><w:footerReference w:type="default" r:id="rIdF1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1247" w:right="1134" w:bottom="1361" w:left="1418" w:header="708" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr></w:body></w:document>`);
  return z.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
function plainText() {
  const m = P.meta; let t = titleText("") + "\n" + [m.student, m.regno, m.programme, m.dept].filter(Boolean).join(" | ") + "\nGuide: " + (m.guide || "") + (m.coguide ? " | Co-guide: " + m.coguide : "") + "\n\n";
  let n = 0; SECTIONS.filter(s => s.id !== "title").forEach(s => { const c = (P.text[s.id] || "").trim(), refs = s.id === "refs" && P.refs.length ? P.refs.map((r, i) => (i + 1) + ". " + r).join("\n") : ""; if (!c && !refs) return; n++; t += n + ". " + s.name.toUpperCase() + "\n" + c + (c && refs ? "\n" : "") + refs + "\n\n"; });
  return t;
}
const fileBase = () => (P.meta.student || P.name || "synopsis").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "") + "_synopsis";
function saveBlob(name, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }

/* ================= sheets: install + projects ================= */
function openSheet(title, html) { $("#sheetTitle").textContent = title; $("#sheetBody").innerHTML = html; $("#sheet").hidden = false; $("#sheetBg").hidden = false; setTimeout(() => { const f = $("#sheet button, #sheet input"); f && f.focus(); }, 30); }
function closeSheet() { $("#sheet").hidden = true; $("#sheetBg").hidden = true; }
const UA = navigator.userAgent, IS_IOS = /iphone|ipad|ipod/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const IS_STANDALONE = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredPrompt = e; $("#installBtn").hidden = false; });
window.addEventListener("appinstalled", () => { deferredPrompt = null; $("#installBtn").hidden = true; toast("Installed. Open Synopsis from your home screen."); });
function installHelp() {
  const step = (n, h) => `<div class="ios-step"><span class="n">${n}</span><div>${h}</div></div>`;
  if (IS_IOS) return openSheet("Install on iPhone or iPad", `<p class="note">Apple allows installing web apps only from the Share menu. It takes three taps.</p>${step(1, `Open this page in <b>Safari</b> (or Chrome on iOS 16.4 or later).`)}${step(2, `Tap the <b>Share</b> button ${ic("share")} at the bottom or top of the screen.`)}${step(3, `Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.`)}<p class="note">The Synopsis icon appears on your home screen and opens full screen, even offline.</p>`);
  openSheet("Install the app", `<p class="note">Your browser did not offer one-tap install yet. Use its menu instead:</p>${step(1, `<b>Android (Chrome):</b> tap the ⋮ menu, then <b>Install app</b> or <b>Add to Home screen</b>.`)}${step(2, `<b>Windows or Mac (Chrome / Edge):</b> click the install icon ${ic("install")} at the right end of the address bar, or ⋯ menu → <b>Apps</b> → <b>Install</b>.`)}${step(3, `<b>Samsung Internet:</b> tap ☰ menu → <b>Add page to</b> → <b>Home screen</b>.`)}`);
}
async function refreshProjects() { PROJECTS = (await Store.all()).sort((a, b) => b.updated - a.updated); }
async function projectsSheet() {
  await refreshProjects();
  openSheet("My synopses", `<label class="f">Name of this synopsis<input type="text" id="projRename" value="${esc(P.name)}"></label>
  <div style="margin-top:8px">${PROJECTS.map(p => `<div class="proj ${p.id === P.id ? "on" : ""}"><div><b>${esc(p.name)}</b><div class="note">${p.id === P.id ? "Open now · " : ""}edited ${new Date(p.updated).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div></div><div class="row">${p.id === P.id ? "" : `<button class="btn ghost sm" data-act="projOpen" data-id="${p.id}">Open</button>`}<button class="iconbtn" data-act="projDel" data-id="${p.id}" aria-label="Delete ${esc(p.name)}">${ic("trash")}</button></div></div>`).join("")}</div>
  <div class="row" style="margin-top:12px"><button class="btn sm" data-act="projNew">${ic("plus")}New synopsis</button><button class="btn ghost sm" data-act="projDup">${ic("copy")}Duplicate this one</button></div>`);
}

/* ================= events ================= */
const ACT = {
  nav: t => { closeSheet(); go(t.dataset.view, null); },
  back: () => history.length > 1 ? history.back() : go(VIEW, null),
  sec: t => { EDTAB = "guide"; go("write", t.dataset.id); },
  edtab: t => { EDTAB = t.dataset.tab; const sec = SECTIONS.find(s => s.id === SUB); const v = $("#view"); const y = window.scrollY; render(); window.scrollTo(0, y); },
  tool: t => { go("toolkit", t.dataset.k); },
  install: async () => { if (deferredPrompt) { deferredPrompt.prompt(); const r = await deferredPrompt.userChoice; deferredPrompt = null; if (r.outcome !== "accepted") $("#installBtn").hidden = false; } else installHelp(); },
  closeSheet,
  projects: () => projectsSheet(),
  projOpen: async t => { await Store.put(P); const p = PROJECTS.find(x => x.id === t.dataset.id); if (p) { P = hydrate(p); lsSet("ss_current", P.id); } closeSheet(); go("write", null); toast("Opened " + P.name); },
  projNew: async () => { await Store.put(P); P = blank("Synopsis " + (PROJECTS.length + 1)); await Store.put(P); lsSet("ss_current", P.id); closeSheet(); go("write", "details"); toast("New synopsis started"); },
  projDup: async () => { await Store.put(P); const c = hydrate(JSON.parse(JSON.stringify(P))); c.id = uid(); c.name = P.name + " (copy)"; await Store.put(c); P = c; lsSet("ss_current", P.id); closeSheet(); render(); toast("Duplicated"); },
  projDel: async t => {
    if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.innerHTML = `<span class="pill bad">Tap again</span>`; t.style.width = "auto"; setTimeout(() => { if (t.isConnected) { t.dataset.armed = ""; t.innerHTML = ic("trash"); t.style.width = ""; } }, 3500); return; }
    await Store.del(t.dataset.id); await refreshProjects();
    if (t.dataset.id === P.id) { P = PROJECTS[0] ? hydrate(PROJECTS[0]) : blank(); await Store.put(P); lsSet("ss_current", P.id); }
    projectsSheet(); render(); toast("Deleted");
  },
  picoIns: () => { const m = picoBuild(), p = P.pico; appendTo("rq", `Research question: ${m[0]}\n\nP: ${p.p}\nI/E: ${p.i}\nC: ${p.c}\nO: ${p.o}${p.t ? "\nT: " + p.t : ""}\n\nStudy design: ${m[2]} (reporting guideline: ${m[3]})`); },
  picoTitle: () => { P.text.title = picoBuild()[1]; save(); toast("Saved to Title"); if (VIEW === "write") render(); },
  ssTab: t => { SSK = t.dataset.k; $$("#ssTabs button").forEach(b => b.classList.toggle("on", b === t)); renderSS(); },
  ssIns: () => ssText && appendTo("method", ssText),
  gAdd: () => { P.gantt.phases.push(["New phase", 1]); save(); rerender(); },
  gDel: t => { P.gantt.phases.splice(+t.dataset.i, 1); save(); rerender(); },
  bAdd: () => { P.budget.push(["", 0]); save(); rerender(); },
  bDel: t => { P.budget.splice(+t.dataset.i, 1); save(); rerender(); },
  refAdd: () => { const v = id => ($(id).value || "").trim(); const a = v("#rA").split(",").map(x => x.trim()).filter(Boolean); if (!a.length || !v("#rT")) return toast("Add at least the authors and title"); P.refs.push(vancouver(a, v("#rT"), v("#rJ"), v("#rY"), v("#rV"), v("#rI"), v("#rP"), v("#rD"))); save(); rerender(); toast("Reference added"); },
  refDel: t => { P.refs.splice(+t.dataset.i, 1); save(); rerender(); },
  refFetch: async t => { const id = $("#rId").value; if (!id.trim()) return toast("Enter a DOI or PubMed ID"); t.disabled = true; t.textContent = "Looking up…"; try { P.refs.push(await fetchRef(id)); save(); rerender(); toast("Reference added"); } catch (e) { toast(e.message && !/fetch/i.test(e.message) ? e.message : "Not found, or no internet connection"); t.disabled = false; t.innerHTML = ic("plus") + "Fetch"; } },
  dtGo: t => { DT.trail.push(DT.node); DT.node = t.dataset.to; rerender(); },
  dtBack: () => { DT.node = DT.trail.pop() || "start"; rerender(); },
  dtReset: () => { DT = { node: "start", trail: [] }; rerender(); },
  dtUse: () => { const r = DESIGNS[DT.node.slice(2)]; P.pico.type = r.pico; appendTo("method", `Study design: ${r.name}. The study will be reported following the ${r.guide} guideline.`); },
  tpIns: () => { const t = TP.aim === "compare" ? TESTS.compare[TP.out][TP.grp] : TESTS[TP.aim][TP.out]; appendTo("stats", `${TEST_AIMS.find(a => a[0] === TP.aim)[1]} (${TEST_OUTCOMES.find(a => a[0] === TP.out)[1].toLowerCase()}): ${t}. Normality will be tested using the Shapiro–Wilk test. A p value < 0.05 will be considered statistically significant.`); },
  obAdd: () => { const v = id => ($(id).value || "").trim(); if (!v("#obO") || !v("#obP")) return toast("Fill in the outcome and population"); const s = `To ${v("#obV")} the ${v("#obO")} among ${v("#obP")}${v("#obC") ? " in relation to " + v("#obC") : ""}${v("#obS") ? " " + v("#obS") : ""}.`; P.objs.push({ t: v("#obT"), s }); save(); rerender(); },
  obDel: t => { P.objs.splice(+t.dataset.i, 1); save(); rerender(); },
  obIns: () => { const pri = P.objs.filter(o => o.t === "Primary"), sec = P.objs.filter(o => o.t === "Secondary"); appendTo("aims", (pri.length ? "Primary objective:\n" + pri.map((o, i) => (i + 1) + ". " + o.s).join("\n") : "") + (sec.length ? (pri.length ? "\n\n" : "") + "Secondary objectives:\n" + sec.map((o, i) => (i + 1) + ". " + o.s).join("\n") : "")); },
  pisIns: () => appendTo("annex", pisText()),
  pisCopy: () => copyText(pisText()),
  glSave: () => { P.guidelines = $("#gl").value; save(); toast("Guidelines saved. They now appear beside every section."); },
  limSave: () => { $$("[data-l]").forEach(e => { const id = e.dataset.l, i = +e.dataset.i; if (e.value === "") return; P.limits[id] = P.limits[id] || [...SECTIONS.find(s => s.id === id).limit]; P.limits[id][i] = +e.value; }); save(); toast("Word limits saved"); },
  limReset: () => { P.limits = {}; save(); rerender(); toast("Default limits restored"); },
  packDl: () => saveBlob("synopsis_guideline_pack.json", new Blob([JSON.stringify({ type: "synopsis-guideline-pack", guidelines: P.guidelines, limits: P.limits }, null, 2)], { type: "application/json" })),
  mapApply: () => {
    let n = 0; IMP.segs.forEach(s => { if (!s.target || !s.text.trim()) return; n++;
      if (s.target === "details") { if (!P.meta.title) P.meta.title = s.text.split("\n")[0].trim(); return; }
      P.text[s.target] = s.mode === "replace" || !(P.text[s.target] || "").trim() ? s.text.trim() : P.text[s.target].trimEnd() + "\n\n" + s.text.trim(); });
    save(); IMP.segs = []; IMP.files = IMP.files.filter(f => f.status === "work"); toast(`${n} block${n === 1 ? "" : "s"} added to your synopsis`); go("write", null);
  },
  mapClear: () => { IMP.segs = []; IMP.files = []; render(); },
  exPdf: async t => { await withBusy(t, "Building PDF…", async () => { const b = await buildPDF(); saveBlob(fileBase() + ".pdf", b); toast(pdfLost ? `PDF saved. ${pdfLost} non-English characters were replaced; use Word for Indian scripts.` : "PDF saved", 4000); }); },
  exDocx: async t => { await withBusy(t, "Building Word file…", async () => { saveBlob(fileBase() + ".docx", await buildDocx()); toast("Word file saved. Right-click the contents line and choose Update Field.", 4200); }); },
  exShare: async t => { await withBusy(t, "Preparing…", async () => { const f = new File([await buildPDF()], fileBase() + ".pdf", { type: "application/pdf" }); if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: "Synopsis", text: P.text.title || P.meta.title || "" }); } catch (e) { if (e.name !== "AbortError") toast("Sharing was cancelled"); } } else { saveBlob(f.name, f); toast("Sharing is not supported here, so the PDF was saved instead."); } }); },
  exCopy: () => copyText(plainText()),
  bk: () => saveBlob(fileBase() + "_backup.json", new Blob([JSON.stringify(P, null, 2)], { type: "application/json" }))
};
async function withBusy(btn, label, fn) { const old = btn.innerHTML; btn.disabled = true; btn.textContent = label; try { await fn(); } catch (e) { console.error(e); toast("Export failed: " + (e.message || e)); } btn.disabled = false; btn.innerHTML = old; }
function copyText(t) {
  const fb = () => { const b = $("#copyBox"); if (b) { b.hidden = false; b.value = t; b.focus(); b.select(); toast("Text selected. Copy it from the box."); } else toast("Copy is not available here"); };
  try { navigator.clipboard.writeText(t).then(() => toast("Copied. Paste into Word, Google Docs or WhatsApp."), fb); } catch (e) { fb(); }
}
function appendTo(id, txt) { P.text[id] = (P.text[id] || "").trim() ? P.text[id].trimEnd() + "\n\n" + txt : txt; save(); const s = SECTIONS.find(x => x.id === id); toast("Added to " + s.name); if (VIEW === "write" && SUB === id) { const e = $("#ed"); if (e) { e.value = P.text[id]; updEditor(s); } } }
function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }

document.addEventListener("click", e => { const t = e.target.closest("[data-act]"); if (!t) return; const f = ACT[t.dataset.act]; if (f) { e.preventDefault(); f(t, e); } });
$("#sheetBg").addEventListener("click", closeSheet);
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#sheet").hidden) closeSheet(); });
document.addEventListener("input", e => {
  const t = e.target;
  if (t.id === "ed") { const sec = SECTIONS.find(s => s.id === t.dataset.sec); P.text[sec.id] = t.value; save(); updEditor(sec); const b = $(`.idx[data-id="${sec.id}"]`); if (b) { const st = status(sec); b.className = `idx ${st} on`; $("small", b).textContent = wc(t.value) ? wc(t.value) + " words" : "Not started"; } return; }
  if (t.dataset.bind) { let v = t.type === "checkbox" ? t.checked : t.value; if (t.dataset.num) v = +v || 0; setPath(P, t.dataset.bind, v); save();
    if (t.dataset.live === "pico") renderPico(); if (t.dataset.live === "gantt") renderGantt();
    if (t.dataset.live === "budget") { const el = $("#bTot"); if (el) el.textContent = "₹ " + P.budget.reduce((a, b) => a + (+b[1] || 0), 0).toLocaleString("en-IN"); }
    return; }
  if (t.dataset.ss !== undefined) return calcSS();
  if (t.dataset.seg !== undefined) { const s = IMP.segs[+t.dataset.seg]; s[t.dataset.f] = t.value; if (t.dataset.f === "target") t.closest(".map-item").classList.toggle("off", !t.value); return; }
  if (t.id === "projRename") { P.name = t.value.trim() || "My synopsis"; save(); $("#projName").textContent = P.name; return; }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.actChange === "prog") { P.prog = t.value; save(); rerender(); return; }
  if (t.dataset.check) { P.checks[t.dataset.check] = t.checked; save(); const sec = SECTIONS.find(s => s.id === SUB); if (sec) { const b = $(`.idx[data-id="${sec.id}"]`); if (b) b.className = `idx ${status(sec)} on`; } return; }
  if (t.dataset.ready !== undefined) { P.ready[t.dataset.ready] = t.checked; save(); rerender(); return; }
  if (t.dataset.path) { P.path[t.dataset.path] = t.checked; save(); rerender(); return; }
  if (t.dataset.tp) { TP[t.dataset.tp] = t.value; if (t.dataset.tp === "aim") TP.grp = ""; rerender(); return; }
  if (t.dataset.bind && t.type === "checkbox") { setPath(P, t.dataset.bind, t.checked); save(); return; }
  if (t.dataset.bind === "meta.programme") { const k = PROGRAMMES.find(p => p[1] === t.value); if (k && P.prog === "other") { P.prog = k[0]; save(); rerender(); } return; }
  if (t.id === "ocrLang") { IMP.lang = t.value; lsSet("ss_ocr", t.value); return; }
  if (t.id === "fileIn" || t.id === "camIn") { addFiles(t.files); t.value = ""; return; }
  const readJSON = (inp, cb) => { const f = inp.files[0]; if (!f) return; f.text().then(s => { try { cb(JSON.parse(s)); } catch (x) { toast("That file could not be read"); } }); inp.value = ""; };
  if (t.id === "glFile") { const f = t.files[0]; if (f) f.text().then(s => { P.guidelines = s; save(); rerender(); toast("Guidelines loaded"); }); return; }
  if (t.id === "packUp") return readJSON(t, j => { if (j.type !== "synopsis-guideline-pack") return toast("That is not a guideline pack"); P.guidelines = j.guidelines || ""; P.limits = j.limits || {}; save(); rerender(); toast("Guideline pack loaded"); });
  if (t.id === "rsIn") return readJSON(t, async j => { const list = Array.isArray(j) ? j : [j]; let n = 0; for (const o of list) { if (!o || typeof o !== "object" || !o.text) continue; const p = hydrate(o); p.id = uid(); p.name = (o.name || "Restored synopsis") + " (restored)"; await Store.put(p); P = p; n++; } if (!n) return toast("That is not a Synopsis Studio backup"); lsSet("ss_current", P.id); render(); toast("Backup restored as a new synopsis"); });
});
// drag and drop anywhere (only acts on the Import screen's drop zone highlight)
let dragDepth = 0;
document.addEventListener("dragenter", e => { if (![...(e.dataTransfer?.types || [])].includes("Files")) return; e.preventDefault(); dragDepth++; const d = $("#drop"); if (d) d.classList.add("over"); });
document.addEventListener("dragover", e => { if ([...(e.dataTransfer?.types || [])].includes("Files")) e.preventDefault(); });
document.addEventListener("dragleave", () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) { const d = $("#drop"); if (d) d.classList.remove("over"); } });
document.addEventListener("drop", e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); dragDepth = 0; const d = $("#drop"); if (d) d.classList.remove("over"); addFiles(e.dataTransfer.files); });
document.addEventListener("paste", e => { if (VIEW !== "import") return; const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } });
let lastWide = isWide(); window.addEventListener("resize", () => { if (isWide() !== lastWide) { lastWide = isWide(); render(); } });

function after() {
  if ($("#picoOut")) renderPico();
  if ($("#ssForm")) renderSS();
  if ($("#gOut")) renderGantt();
  const sec = VIEW === "write" && SUB && SUB !== "details" ? SECTIONS.find(s => s.id === SUB) : null; if (sec) updEditor(sec);
}

/* ================= boot ================= */
(async function boot() {
  await Store.open(); await refreshProjects();
  if (!PROJECTS.length) {
    let first = blank();
    const old = lsGet("synopsisStudio_v1"); if (old) { try { first = hydrate(Object.assign(JSON.parse(old), { id: uid(), name: "My synopsis" })); } catch (e) {} }
    await Store.put(first); PROJECTS = [first];
  }
  const cur = lsGet("ss_current"); P = hydrate(PROJECTS.find(p => p.id === cur) || PROJECTS[0]); lsSet("ss_current", P.id);
  const q = new URLSearchParams(location.search).get("go"); if (["import", "toolkit", "export", "write"].includes(q)) VIEW = q;
  history.replaceState({ view: VIEW, sub: null }, "", location.pathname);
  if (!IS_STANDALONE()) $("#installBtn").hidden = false;
  render();
  window.addEventListener("pagehide", () => Store.put(P)); document.addEventListener("visibilitychange", () => { if (document.hidden) Store.put(P); });
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("/sw.js").then(reg => {
      const offer = w => { const b = document.createElement("div"); b.className = "toast show"; b.style.pointerEvents = "auto"; b.innerHTML = `A new version is ready <button class="btn hi sm" style="margin-left:8px">Update</button>`; document.body.appendChild(b); $("button", b).onclick = () => { w.postMessage("skipWaiting"); b.remove(); }; };
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener("updatefound", () => { const w = reg.installing; w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offer(w); }); });
    }).catch(() => {});
    let reloaded = false; navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }
})();
