// Cineteca: stato nell'URL, filtri a faccette, avvio e gestione degli eventi.
import { buildIndex, search } from "./search.js";
import * as V from "./views.js";
import { focusFirst, setupTvNav } from "./tvnav.js";

// L'app Cineteca per Android TV si presenta così: la pagina passa ai comandi del telecomando.
const ON_TV = typeof navigator !== "undefined" && navigator.userAgent.includes("CinetecaTV") && !!globalThis.CinetecaTV;

// ---------- faccette ----------
function band(score) {
  if (score == null) return "nd";
  if (score >= 90) return "90+";
  if (score >= 80) return "80-89";
  if (score >= 70) return "70-79";
  if (score >= 60) return "60-69";
  return "<60";
}
function runtimeBand(m) {
  if (!m) return null;
  return m < 90 ? "<90" : m <= 120 ? "90-120" : ">120";
}
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const uniq = (xs) => [...new Set(xs)];

// [chiave interna, parametro nell'URL, estrattore dei valori]
export const FACETS = [
  ["kind", "tipo", (t) => [t.kind]],
  ["raccolta", "raccolta", (t) => [...(t.cult ? ["cult"] : []), ...(t.autore ? ["autore"] : [])]],
  ["section", "sezione", (t) => arr(t.section)],
  ["genre", "genere", (t) => arr(t.genres)],
  ["mood", "mood", (t) => arr(t.moods)],
  ["impegno", "impegno", (t) => arr(t.impegno)],
  ["decade", "decennio", (t) => (t.year ? [String(Math.floor(t.year / 10) * 10)] : [])],
  ["country", "paese", (t) => arr(t.countries)],
  ["language", "lingua", (t) => arr(t.language)],
  ["director", "regista", (t) => uniq([...arr(t.directors), ...arr(t.creators)])],
  ["actor", "attore", (t) => uniq(arr(t.cast))],
  ["score", "voto", (t) => [band(t.score)]],
  ["importance", "importanza", (t) => (t.importance > 0 ? [String(t.importance)] : [])],
  ["runtime", "durata", (t) => arr(runtimeBand(t.runtime))],
  ["disk", "disco", (t) => uniq(t.locations.map((l) => l.disk))],
  ["sub_ita", "sub", (t) => (t.sub_ita ? ["si"] : [])],
];
const FACET_BY_KEY = Object.fromEntries(FACETS.map((f) => [f[0], f]));
const FACET_BY_PARAM = Object.fromEntries(FACETS.map((f) => [f[1], f]));

// Registi (con chi ha ideato una serie) o interpreti, dal più presente; a pari merito in ordine alfabetico.
export function rankPeople(titles, field, min = 2) {
  const pick = field === "directors" ? (t) => uniq([...arr(t.directors), ...arr(t.creators)]) : (t) => uniq(arr(t[field]));
  const by = new Map();
  for (const t of titles) for (const name of pick(t)) {
    if (!by.has(name)) by.set(name, []);
    by.get(name).push(t);
  }
  return [...by].filter(([, ts]) => ts.length >= min)
    .map(([name, ts]) => ({ name, titles: ts.sort((a, b) => (b.score ?? -1) - (a.score ?? -1)) }))
    .sort((a, b) => b.titles.length - a.titles.length || a.name.localeCompare(b.name, "it"));
}

// Film sui tuoi abbonamenti da mostrare sotto il catalogo: quelli del regista scelto, altrimenti della sezione scelta.
export function streamingFor(st, filters) {
  if (!st) return null;
  const one = (k) => ((filters[k] || []).length === 1 ? filters[k][0] : null);
  const pick = (refs, title) => {
    const films = (refs || []).map((id) => st.films[id] && { id, ...st.films[id] }).filter(Boolean);
    return films.length ? { title, films } : null;
  };
  const dir = one("director"), sec = one("section");
  if (dir && st.directors[dir]) return pick(st.directors[dir], `Altri film di ${dir} sui tuoi abbonamenti`);
  if (sec && st.sections[sec]) return pick(st.sections[sec], `${sec}: i più apprezzati sui tuoi abbonamenti`);
  return null;
}

// ---------- rassegna: i titoli da vedere prossimamente (salvati sul Mac) ----------
export function rassegnaToggle(items, id, today = new Date().toISOString().slice(0, 10)) {
  return items.some((x) => x.id === id) ? items.filter((x) => x.id !== id) : [...items, { id, added: today, seen: false }];
}

// Scambia il titolo con il vicino da vedere sopra (-1) o sotto (+1); i già visti restano dove sono.
export function rassegnaMove(items, id, delta) {
  const i = items.findIndex((x) => x.id === id);
  if (i < 0) return items;
  let j = i + delta;
  while (j >= 0 && j < items.length && items[j].seen) j += delta;
  if (j < 0 || j >= items.length) return items;
  const out = items.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export function rassegnaSeen(items, id, seen) {
  const it = items.find((x) => x.id === id);
  if (!it) return items;
  const rest = items.filter((x) => x.id !== id);
  return seen ? items.map((x) => (x.id === id ? { ...x, seen: true } : x)) : [...rest, { ...it, seen: false }];
}

// Menu del disco (solo versione personale): null = tutti i dischi, altrimenti l'elenco dei dischi ammessi.
export function scopeTitles(titles, disks) {
  return disks ? titles.filter((t) => t.locations.some((l) => disks.includes(l.disk))) : titles.slice();
}

export function applyFilters(titles, filters) {
  const active = Object.entries(filters || {}).filter(([k, vs]) => vs && vs.length && FACET_BY_KEY[k]);
  if (!active.length) return titles.slice();
  return titles.filter((t) => active.every(([k, vs]) => {
    const have = FACET_BY_KEY[k][2](t);
    return vs.some((v) => have.includes(v));
  }));
}

export function facetCounts(titles, filters) {
  const out = {};
  for (const [key, , values] of FACETS) {
    const others = { ...(filters || {}) };
    delete others[key];
    const counts = {};
    for (const t of applyFilters(titles, others)) for (const v of values(t)) counts[v] = (counts[v] || 0) + 1;
    out[key] = counts;
  }
  return out;
}

// ---------- stato nell'URL ----------
const VIEWS = ["catalogo", "percorsi", "percorso", "titolo", "valore", "altro", "registi", "attori", "streaming", "suggerimenti", "rassegna", "in-arrivo"];
const encId = (s) => encodeURIComponent(s).replace(/%3A/gi, ":");

// Un link copiato male (es. «%» da solo) non deve lasciare la pagina bianca: si tiene il testo com'è.
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

export function parseState(hash) {
  const h = String(hash || "").replace(/^#\/?/, "");
  const [path, query = ""] = h.split("?");
  const [first, ...rest] = path.split("/");
  const view = VIEWS.includes(first) ? first : "catalogo";
  const state = { view, q: "", filters: {}, sort: "", id: null, threshold: null, layout: "" };
  if ((view === "titolo" || view === "percorso") && rest.length) state.id = dec(rest.join("/"));
  for (const part of query.split("&")) {
    if (!part) continue;
    const i = part.indexOf("=");
    const k = i < 0 ? part : part.slice(0, i);
    const raw = i < 0 ? "" : part.slice(i + 1);
    if (k === "q") state.q = dec(raw);
    else if (k === "ordina") state.sort = dec(raw);
    else if (k === "vista") state.layout = dec(raw);
    else if (k === "soglia") state.threshold = Number(raw) || null;
    else if (FACET_BY_PARAM[k]) state.filters[FACET_BY_PARAM[k][0]] = raw.split(",").filter(Boolean).map(dec);
  }
  return state;
}

export function stateToHash(s) {
  if (s.view === "titolo" || s.view === "percorso") return `#/${s.view}/${encId(s.id || "")}`;
  if (s.view === "valore") return "#/valore" + (s.threshold != null ? `?soglia=${s.threshold}` : "");
  if (["percorsi", "altro", "registi", "attori", "streaming", "suggerimenti", "rassegna", "in-arrivo"].includes(s.view)) return `#/${s.view}`;
  const parts = [];
  if (s.q) parts.push("q=" + encodeURIComponent(s.q));
  for (const [key, param] of FACETS) {
    const vs = (s.filters || {})[key];
    if (vs && vs.length) parts.push(param + "=" + vs.map(encodeURIComponent).join(","));
  }
  if (s.sort) parts.push("ordina=" + encodeURIComponent(s.sort));
  if (s.layout) parts.push("vista=" + encodeURIComponent(s.layout));
  return "#/catalogo" + (parts.length ? "?" + parts.join("&") : "");
}

// ---------- ordinamenti ----------
const coll = new Intl.Collator("it", { sensitivity: "base", numeric: true });
const byTitle = (a, b) => coll.compare(a.title, b.title);
const nullsLast = (x, fallback) => (x == null ? fallback : x);
export const SORTS = {
  titolo: byTitle,
  voto: (a, b) => nullsLast(b.score, -1) - nullsLast(a.score, -1) || byTitle(a, b),
  anno: (a, b) => nullsLast(b.year, 0) - nullsLast(a.year, 0) || byTitle(a, b),
  importanza: (a, b) => b.importance - a.importance || nullsLast(b.score, -1) - nullsLast(a.score, -1) || byTitle(a, b),
  durata: (a, b) => nullsLast(a.runtime, 1e9) - nullsLast(b.runtime, 1e9) || byTitle(a, b),
  aggiunti: (a, b) => (b.added || "").localeCompare(a.added || "") || byTitle(a, b),
};

// ---------- applicazione ----------
const app = { data: null, all: [], titles: [], byId: new Map(), index: null, state: parseState(""), disks: null, scope: "", rassegna: null };
const SCOPE_KEY = "cineteca.disco";
const COLLEGATI = "@collegati";
const inScope = (t) => !app.disks || t.locations.some((l) => app.disks.includes(l.disk));

async function connectedDisks() {
  try {
    const res = await fetch("dischi", { method: "POST", headers: { "Content-Type": "application/json", "X-Cineteca": "1" }, body: "{}" });
    if (!res.ok) throw new Error(String(res.status));
    return (await res.json()).connected || [];
  } catch {
    return null; // fuori dall'app del Mac non si sa quali dischi sono collegati: si mostrano tutti
  }
}

async function applyScope(choice, { rerender = true } = {}) {
  app.scope = choice || "";
  try { localStorage.setItem(SCOPE_KEY, app.scope); } catch { /* navigazione privata */ }
  app.disks = !app.scope ? null : app.scope === COLLEGATI ? await connectedDisks() : [app.scope];
  app.titles = scopeTitles(app.all, app.disks);
  app.index = buildIndex(app.titles);
  const sel = document.getElementById("scope");
  if (sel) sel.value = app.scope;
  document.body.classList.toggle("scoped", !!app.disks);
  document.getElementById("stamp").textContent = V.stamp(app.data, app.titles, app.disks);
  if (rerender) render();
}

function setupScope() {
  const sel = document.getElementById("scope");
  if (!sel || !app.data.personal) return;
  const disks = [...new Set(app.all.flatMap((t) => t.locations.map((l) => l.disk)))].sort();
  sel.innerHTML = `<option value="">Tutti i dischi</option><option value="${COLLEGATI}">Solo quelli collegati ora</option>`
    + disks.map((d) => `<option value="${V.esc(d)}">Solo ${V.esc(V.diskName(d))}</option>`).join("");
  sel.addEventListener("change", () => applyScope(sel.value));
  // Tornando all'app dopo aver collegato o staccato un disco, l'elenco si aggiorna da solo.
  window.addEventListener("focus", () => { if (app.scope === COLLEGATI) applyScope(COLLEGATI); });
}

export function limitedValue(t, threshold) {
  return t.score != null && t.score < threshold && t.importance === 0 && !t.cult && !t.autore;
}

function currentResults() {
  const { state } = app;
  let list = applyFilters(app.titles, state.filters);
  const reasons = new Map();
  if (state.q.trim()) {
    const allowed = new Set(list.map((t) => t.id));
    const hits = search(app.index, state.q, 500).filter((h) => allowed.has(h.id));
    hits.forEach((h) => reasons.set(h.id, h.reason));
    list = hits.map((h) => app.byId.get(h.id));
    if (state.sort && SORTS[state.sort]) list.sort(SORTS[state.sort]);
  } else {
    list.sort(SORTS[state.sort] || byTitle);
  }
  return { list, reasons };
}

function go(state, replace = false) {
  const h = stateToHash(state);
  if (replace) { history.replaceState(null, "", h); render(); }
  else if (location.hash !== h) location.hash = h;
  else render();
}

function render() {
  app.state = parseState(location.hash);
  const { state, data } = app;
  if (state.view !== "catalogo") document.body.classList.remove("facets-open");
  const root = document.getElementById("app");
  const ctx = { data, state, byId: app.byId, titles: app.titles, hash: stateToHash, facets: FACETS, inScope, scoped: !!app.disks,
    streaming: state.view === "catalogo" ? streamingFor(data.streaming, state.filters) : null,
    rassegna: app.rassegna, rassegnaIds: new Set((app.rassegna || []).filter((x) => !x.seen).map((x) => x.id)) };
  document.querySelectorAll("[data-nav]").forEach((a) => {
    // Cult e D'autore stanno nei filtri a sinistra: con quei filtri resta acceso «Catalogo»
    const on = a.dataset.nav === state.view || (a.dataset.nav === "percorsi" && state.view === "percorso");
    a.toggleAttribute("aria-current", on);
  });
  const q = document.getElementById("q");
  if (document.activeElement !== q) q.value = state.q;
  let html, title = "Cineteca";
  if (state.view === "titolo") {
    const t = app.byId.get(state.id);
    html = t ? V.titleView(t, ctx) : V.notFound();
    if (t) title = `${t.title} · Cineteca`;
  } else if (state.view === "percorsi") html = V.pathsView(ctx);
  else if (state.view === "percorso") html = V.pathView(data.paths.find((p) => p.id === state.id), ctx);
  else if (state.view === "valore" && data.personal) html = V.limitedView(ctx, limitedValue);
  else if (state.view === "registi") html = V.peopleView("registi", rankPeople(app.titles, "directors", 2), ctx);
  else if (state.view === "attori") html = V.peopleView("attori", rankPeople(app.titles, "cast", 3), ctx);
  else if (state.view === "in-arrivo" && data.streaming?.upcoming) { html = V.upcomingView(data.streaming, ctx, { mine: app.upMine }); title = "In arrivo · Cineteca"; }
  else if (state.view === "rassegna" && app.rassegna) { html = V.rassegnaView(app.rassegna, ctx); title = "La mia rassegna · Cineteca"; }
  else if (state.view === "suggerimenti" && data.streaming?.suggestions) html = V.suggestionsView(data.streaming, app.byId, ctx.rassegnaIds);
  else if (state.view === "streaming" && data.streaming) html = V.streamingView(data.streaming, ON_TV ? tvApps() : null);
  else if (state.view === "altro" && data.personal) html = V.otherView(data.titles.filter((t) => (t.kind === "extra" || t.kind === "altro") && inScope(t)));
  else {
    const { list, reasons } = currentResults();
    html = V.catalogView(list, reasons, facetCounts(app.titles, state.filters), ctx);
  }
  const keep = ON_TV ? focusSelector(document.activeElement, root) : null;
  root.innerHTML = html;
  document.title = title;
  if (app.stay) { /* la pagina resta dov'è: si è solo cambiata la rassegna o un interruttore */ }
  else if (state.view === "catalogo" && app.keepScroll) window.scrollTo(0, keptScroll(scrollY, resultsTop()));
  else window.scrollTo(0, 0);
  if (ON_TV) tvFocus(keep, state);
  app.keepScroll = app.stay = false;
}

// Sul TV la selezione non deve perdersi quando la pagina si ridisegna (per esempio dopo un filtro).
function focusSelector(el, root) {
  if (!el || !root.contains(el)) return null;
  const attrs = ["act", "key", "value", "id", "i", "ep"].filter((k) => el.dataset[k] !== undefined)
    .map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join("");
  if (attrs) return attrs;
  const href = el.getAttribute("href");
  return href ? `a[href="${CSS.escape(href)}"]` : null;
}

// Dopo un filtro o un ordinamento: se si era già scesi dentro i risultati, si riparte dal loro inizio;
// se si era più in alto, non si sposta nulla.
export function keptScroll(y, top) {
  return y > top ? top : y;
}

// Dove cominciano i risultati, tenendo conto della testata che sul Mac resta fissa in alto.
function resultsTop() {
  const el = document.querySelector("#app .results");
  if (!el) return 0;
  const header = document.querySelector("header.top");
  const fixed = header && getComputedStyle(header).position === "sticky" ? header.getBoundingClientRect().height : 0;
  return Math.max(0, Math.round(el.getBoundingClientRect().top + scrollY - fixed - 12));
}

function tvFocus(keep, state) {
  const root = document.getElementById("app");
  const kept = keep && root.querySelector(keep);
  if (kept) { kept.focus({ preventScroll: true }); return; }
  const inHeader = document.querySelector("header.top").contains(document.activeElement);
  if (inHeader && state.view === "catalogo") return; // sta scrivendo una ricerca o scegliendo dal menu
  // Nella scheda si parte da Guarda, che sta in cima accanto al titolo: la pagina resta inquadrata dall'alto.
  const play = state.view === "titolo" && root.querySelector('.tp-go [data-act="play"]');
  if (play) play.focus({ preventScroll: true }); else focusFirst();
}

function toggleFilter(key, value) {
  const s = app.state;
  const vs = new Set(s.filters[key] || []);
  vs.has(value) ? vs.delete(value) : vs.add(value);
  s.filters = { ...s.filters, [key]: [...vs] };
  if (!vs.size) delete s.filters[key];
  app.keepScroll = true;
  go({ ...s, view: "catalogo" });
}

function surprise() {
  const pool = app.state.view === "catalogo" ? currentResults().list : app.titles;
  if (!pool.length) return;
  const t = pool[Math.floor(Math.random() * pool.length)];
  go({ ...app.state, view: "titolo", id: t.id });
}

function bind() {
  const q = document.getElementById("q");
  q.addEventListener("input", () => {
    const s = app.state;
    go({ ...s, view: "catalogo", q: q.value, id: null }, s.view === "catalogo");
  });
  document.getElementById("search").addEventListener("submit", (e) => e.preventDefault());
  document.getElementById("surprise").addEventListener("click", surprise);
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== q && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
      e.preventDefault(); q.focus(); q.select();
    }
    if (e.key === "Escape") document.body.classList.remove("facets-open");
  });
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const { act, key, value } = el.dataset;
    if (act === "filter") toggleFilter(key, value);
    else if (act === "clear") go({ ...app.state, filters: {}, q: "" });
    else if (act === "layout") { app.keepScroll = true; go({ ...app.state, layout: value === "griglia" ? "" : value }); }
    else if (act === "more") el.closest(".facet").classList.toggle("all");
    else if (act === "facets") document.body.classList.toggle("facets-open");
    else if (act === "back") { history.length > 1 ? history.back() : go(parseState("")); }
    else if (act === "guarda" || act === "tv" || act === "finder") findOnDisk(el);
    else if (act === "play") playOnTv(el);
    else if (act === "app" && ON_TV) { e.preventDefault(); openTvApp(el); }
    else if (act === "trailer") playTrailer(el);
    else if (act === "mine") { app.upMine = !app.upMine; app.stay = true; render(); }
    else if (act.startsWith("r-") && app.rassegna) {
      const id = el.dataset.id, r = app.rassegna, it = r.find((x) => x.id === id);
      if (act === "r-toggle" || act === "r-togli") saveRassegna(act === "r-togli" ? r.filter((x) => x.id !== id) : rassegnaToggle(r, id));
      else if (act === "r-su" || act === "r-giu") saveRassegna(rassegnaMove(r, id, act === "r-su" ? -1 : 1));
      else if (act === "r-visto" && it) saveRassegna(rassegnaSeen(r, id, !it.seen));
    }
    else if (act === "copy") navigator.clipboard?.writeText(location.href).then(() => { el.textContent = "Link copiato"; });
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "sort") { app.keepScroll = true; go({ ...app.state, sort: e.target.value }); }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "threshold") {
      history.replaceState(null, "", stateToHash({ ...app.state, threshold: Number(e.target.value) }));
      app.state = parseState(location.hash);
      V.updateLimited(app, limitedValue);
    }
  });
  window.addEventListener("hashchange", render);
}

// Dove un pulsante «Guarda» scrive l'esito: nella sua riga, nel riquadro in cima alla scheda o in «Prossimo».
export function messageFor(btn) {
  return btn.closest("li, .tp-go, .next")?.querySelector(".find-msg") || null;
}

// «Guarda» (VLC) e «Mostra nel Finder»: li esegue l'app Cineteca sul Mac, che sa dove sono i dischi.
async function findOnDisk(btn) {
  const msg = messageFor(btn);
  const show = (text, ok) => { if (msg) { msg.textContent = text; msg.classList.toggle("warn", !ok); } };
  btn.disabled = true;
  if (btn.dataset.act === "tv") show("Cerco il TV sulla rete…", true);
  try {
    const res = await fetch("azione", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Cineteca": "1" },
      body: JSON.stringify({ act: btn.dataset.act, id: btn.dataset.id, i: Number(btn.dataset.i) }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const r = await res.json();
    show(r.message, r.ok);
  } catch {
    show("Questo pulsante funziona solo nell'app Cineteca sul Mac.", false);
  } finally {
    btn.disabled = false;
  }
}

// Sul TV: il Mac controlla che il disco sia collegato, poi l'app apre il lettore sul televisore.
async function playOnTv(btn) {
  const ep = btn.dataset.ep == null ? null : Number(btn.dataset.ep);
  const msg = messageFor(btn);
  const show = (text, ok) => { if (msg) { msg.textContent = text; msg.classList.toggle("warn", !ok); } };
  btn.disabled = true;
  try {
    const res = await fetch("azione", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Cineteca": "1" },
      body: JSON.stringify({ act: "controlla", id: btn.dataset.id, i: Number(btn.dataset.i), ...(ep == null ? {} : { ep }) }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const r = await res.json();
    if (r.ok && ep != null && typeof globalThis.CinetecaTV.playEpisode !== "function") {
      show("Per guardare gli episodi serve la nuova versione dell'app sul TV.", false);
      return;
    }
    show(r.message, r.ok);
    if (r.ok && ep != null) globalThis.CinetecaTV.playEpisode(btn.dataset.id, Number(btn.dataset.i), ep, btn.dataset.title || "");
    else if (r.ok) globalThis.CinetecaTV.play(btn.dataset.id, Number(btn.dataset.i), btn.dataset.title || "");
  } catch {
    show("Il Mac non risponde: controlla che sia acceso e che l'app Cineteca sia aperta.", false);
  } finally {
    btn.disabled = false;
    btn.focus();
  }
}

// Trailer: sul Mac in una finestra sopra la pagina, sul TV a tutto schermo nel lettore dell'app Cineteca.
function playTrailer(el) {
  const key = el.dataset.key || "";
  if (!/^[A-Za-z0-9_-]{11}$/.test(key)) return;
  if (ON_TV) {
    const say = (text) => { const msg = el.closest("li, .next")?.querySelector(".find-msg"); if (msg) { msg.textContent = text; msg.classList.add("warn"); } };
    if (typeof globalThis.CinetecaTV.trailer !== "function") return say("Per i trailer serve la nuova versione dell'app Cineteca sul TV.");
    if (!globalThis.CinetecaTV.trailer(key)) say("Questo trailer non si apre.");
    return;
  }
  const dlg = document.getElementById("trailer");
  dlg.querySelector("h2").textContent = el.dataset.title || "Trailer";
  dlg.querySelector(".frame").innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${key}?autoplay=1&rel=0&hl=it" title="Trailer"
    allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  dlg.showModal();
}

function bindTrailer() {
  const dlg = document.getElementById("trailer");
  if (!dlg) return;
  dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
  dlg.addEventListener("close", () => { dlg.querySelector(".frame").innerHTML = ""; }); // chiudendo, il video si ferma
}

function rassegnaCount() {
  const a = document.querySelector('[data-nav="rassegna"]');
  if (!a) return;
  a.toggleAttribute("hidden", !app.rassegna);
  const n = (app.rassegna || []).filter((x) => !x.seen).length;
  a.querySelector(".count").textContent = n ? String(n) : "";
}

async function loadRassegna() {
  if (!app.data.personal) return;
  try {
    const res = await fetch("rassegna", { cache: "no-store" });
    if (res.ok) app.rassegna = (await res.json()).items || [];
  } catch { /* fuori dall'app del Mac la rassegna non c'è */ }
  rassegnaCount();
}

// La pagina cambia subito; il Mac salva e rimanda la lista com'è davvero.
async function saveRassegna(items) {
  app.rassegna = items;
  rassegnaCount();
  app.stay = true; // si resta dove si era: la lista cambia sotto gli occhi, la pagina non salta in cima
  render();
  try {
    const res = await fetch("rassegna", { method: "POST", headers: { "Content-Type": "application/json", "X-Cineteca": "1" },
      body: JSON.stringify({ items }) });
    if (!res.ok) throw new Error(String(res.status));
    const saved = (await res.json()).items;
    if (JSON.stringify(saved) !== JSON.stringify(app.rassegna)) { app.rassegna = saved; rassegnaCount(); app.stay = true; render(); }
  } catch {
    document.getElementById("stamp").textContent = "La rassegna non è stata salvata: controlla che l'app Cineteca sul Mac sia aperta.";
  }
}

// Le app installate sul TV (Prime Video, HBO Max…): le elenca l'app Cineteca del televisore.
function tvApps() {
  try { return typeof globalThis.CinetecaTV.apps === "function" ? JSON.parse(globalThis.CinetecaTV.apps()) : []; } catch { return []; }
}

function openTvApp(el) {
  const st = app.data.streaming;
  const names = (el.dataset.apps || el.dataset.app || "").split("|");
  const installed = V.installedServices(st, tvApps());
  const service = installed.find((s) => names.includes(s.name));
  const say = (text) => { const msg = el.closest("li, .apps")?.querySelector(".find-msg"); if (msg) { msg.textContent = text; msg.classList.add("warn"); } };
  if (typeof globalThis.CinetecaTV.openApp !== "function") return say("Per aprire le app serve la nuova versione dell'app Cineteca sul TV.");
  if (!service) return say(`${names.join(" o ")}: app non trovata su questo TV.`);
  if (!globalThis.CinetecaTV.openApp(JSON.stringify(service.apps))) say(`Non riesco ad aprire ${service.name}.`);
}

async function init() {
  const root = document.getElementById("app");
  try {
    const res = await fetch("data.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`data.json: ${res.status}`);
    app.data = await res.json();
  } catch (e) {
    root.innerHTML = V.loadError(e.message);
    return;
  }
  V.setDiskLabels(app.data.disks);
  app.all = app.data.titles.filter((t) => t.kind === "film" || t.kind === "series");
  app.data.titles.forEach((t) => app.byId.set(t.id, t));
  document.body.classList.toggle("personal", !!app.data.personal);
  document.body.classList.toggle("tv", ON_TV);
  document.querySelector('[data-nav="streaming"]')?.toggleAttribute("hidden", !app.data.streaming);
  document.querySelector('[data-nav="suggerimenti"]')?.toggleAttribute("hidden", !app.data.streaming?.suggestions);
  document.querySelector('[data-nav="in-arrivo"]')?.toggleAttribute("hidden", !app.data.streaming?.upcoming?.films?.length);
  if (ON_TV) setupTvNav();
  let saved = "";
  if (app.data.personal) { try { saved = localStorage.getItem(SCOPE_KEY) || ""; } catch { /* niente */ } }
  setupScope();
  await applyScope(saved, { rerender: false });
  await loadRassegna();
  bind();
  bindTrailer();
  render();
}

if (document.getElementById("app")) init();
