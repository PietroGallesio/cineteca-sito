// Viste del sito: funzioni che restituiscono HTML. Tutto il testo dei dati passa da esc().

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const IMG = "https://image.tmdb.org/t/p/";

let regionNames, languageNames;
try {
  regionNames = new Intl.DisplayNames(["it"], { type: "region" });
  languageNames = new Intl.DisplayNames(["it"], { type: "language" });
} catch { /* browser vecchio: si mostrano i codici */ }
const country = (c) => { try { return regionNames?.of(c) || c; } catch { return c; } };
const language = (c) => { try { return languageNames?.of(c) || c; } catch { return c; } };

export const FACET_LABELS = {
  kind: "Tipo", raccolta: "Raccolta", section: "Sezione", genre: "Genere", mood: "Mood", impegno: "Impegno", decade: "Decennio",
  country: "Paese", language: "Lingua originale", director: "Regia", actor: "Interpreti", score: "Voto", importance: "Importanza",
  runtime: "Durata", disk: "Disco", sub_ita: "Sottotitoli",
};
const IMPORTANCE = { 3: "Pietra miliare", 2: "Importante", 1: "Notevole" };
// Stesso ordine di SECTIONS in cineteca/curation.py.
const SECTIONS = ["Dramma e sentimenti", "Commedia", "Thriller, crimine e mistero", "Horror",
  "Fantascienza e fantasy", "Avventura e azione", "Storia, guerra e western", "Animazione", "Documentari"];
const SCORE_BANDS = ["90+", "80-89", "70-79", "60-69", "<60", "nd"];
const SCORE_LABELS = { "90+": "90 e oltre", "80-89": "80–89", "70-79": "70–79", "60-69": "60–69", "<60": "Sotto 60", nd: "Senza voto" };
const RUNTIME_BANDS = ["<90", "90-120", ">120"];
const RUNTIME_LABELS = { "<90": "Sotto i 90 minuti", "90-120": "Da 90 a 120 minuti", ">120": "Oltre i 120 minuti" };
const PATH_TYPES = { autore: "Autore", movimento: "Movimento", mood: "Mood", tema: "Tema", inizio: "Per cominciare" };

// Nomi dei dischi scelti dall'utente (data/curation/disks.json), es. «Film 2TB» → «Black».
let DISK_LABELS = {};
export function setDiskLabels(m) { DISK_LABELS = m || {}; }
export const diskName = (d) => DISK_LABELS[d] || d;

export function valueLabel(key, v) {
  switch (key) {
    case "kind": return { film: "Film", series: "Serie" }[v] || v;
    case "disk": return diskName(v);
    case "decade": return Number(v) < 2000 ? `Anni '${v.slice(2)}` : `Anni ${v}`;
    case "country": return country(v);
    case "language": return language(v);
    case "score": return SCORE_LABELS[v] || v;
    case "importance": return IMPORTANCE[v] || v;
    case "runtime": return RUNTIME_LABELS[v] || v;
    case "sub_ita": return "Con sottotitoli italiani";
    case "raccolta": return { cult: "Cult", autore: "Film d'autore" }[v] || v;
    default: return v;
  }
}

function orderValues(key, counts, selected) {
  const vals = Object.keys(counts);
  for (const s of selected) if (!vals.includes(s)) vals.push(s);
  if (key === "decade") return vals.sort();
  if (key === "score") return SCORE_BANDS.filter((b) => vals.includes(b));
  if (key === "runtime") return RUNTIME_BANDS.filter((b) => vals.includes(b));
  if (key === "importance") return vals.sort().reverse();
  if (key === "raccolta") return ["cult", "autore"].filter((x) => vals.includes(x));
  if (key === "section") return SECTIONS.filter((x) => vals.includes(x));
  return vals.sort((a, b) => (counts[b] || 0) - (counts[a] || 0) || a.localeCompare(b, "it"));
}

export const runtimeText = (m) => (!m ? "" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`);
export const gb = (bytes) => `${(bytes / 1e9).toLocaleString("it", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} GB`;
const num = (n) => Number(n).toLocaleString("it");

// ---------- locandine ----------
const SWATCHES = ["#6d3b47", "#2f5551", "#46507a", "#7a5a2e", "#33566e", "#5e6136", "#5b3a66", "#3f6650", "#7b4433", "#38465c"];
function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; }

export function poster(t, size = "w342") {
  const sw = SWATCHES[hash(t.id) % SWATCHES.length];
  const len = (t.title || "").length;
  const fit = len > 40 ? "xs" : len > 24 ? "s" : len > 12 ? "m" : "l";
  const img = t.poster
    ? `<img src="${IMG}${size}${esc(t.poster)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
    : "";
  return `<div class="art" style="--sw:${sw}"><div class="ph ph-${fit}" aria-hidden="true"><span>${esc(t.title)}</span><em>${esc(t.year ?? "")}</em></div>${img}</div>`;
}

const director = (t) => arr(t.directors).concat(arr(t.creators)).slice(0, 2).join(", ");
const scoreBadge = (t) => (t.score == null ? "" : `<span class="score" title="Voto Cineteca">${t.score}</span>`);

// Il titolo originale sotto quello italiano, tra parentesi: solo se dice qualcosa in più
// (non se è già dentro il titolo, come «A Scanner Darkly - Un oscuro scrutare», o se cambiano solo gli accenti).
const fold = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function originalNote(t) {
  if (!t.original_title || t.original_title === t.title) return "";
  if (/[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(t.original_title)) return `(${t.original_title})`; // giapponese, cirillico…
  const o = fold(t.original_title);
  return o && !fold(t.title).includes(o) ? `(${t.original_title})` : "";
}

function card(t, reason, marked) {
  const orig = originalNote(t);
  return `<a class="card" href="#/titolo/${encodeURIComponent(t.id).replace(/%3A/g, ":")}">
    ${poster(t)}${marked ? `<span class="mark" title="In rassegna" aria-label="In rassegna"></span>` : ""}
    <span class="cap"><span class="ct">${esc(t.title)}</span>${orig ? `<span class="co">${esc(orig)}</span>` : ""}
      <span class="cm"><span>${esc(t.year ?? "")}${t.kind === "series" ? " serie" : ""}</span>${scoreBadge(t)}</span>
      ${reason && reason !== "titolo" ? `<span class="why">${esc(reason)}</span>` : ""}</span>
  </a>`;
}
const titleHref = (t) => `#/titolo/${encodeURIComponent(t.id).replace(/%3A/g, ":")}`;

// ---------- catalogo ----------
function facetsPanel(counts, ctx) {
  const { state } = ctx;
  let html = "";
  for (const [key] of ctx.facets) {
    const selected = state.filters[key] || [];
    const c = counts[key] || {};
    const values = orderValues(key, c, selected);
    if (values.length < 2 && !selected.length) continue;
    const collapse = !["decade", "score", "runtime", "importance"].includes(key) && values.length > 10;
    const items = values.map((v, i) => {
      const on = selected.includes(v);
      const n = c[v] || 0;
      if (!n && !on) return "";
      return `<li${collapse && i >= 8 && !on ? ' class="extra"' : ""}><button data-act="filter" data-key="${key}" data-value="${esc(v)}" aria-pressed="${on}">
        <span>${esc(valueLabel(key, v))}</span><span class="n">${n}</span></button></li>`;
    }).join("");
    const more = collapse ? `<button class="more" data-act="more">Mostra tutti (${values.length})</button>` : "";
    html += `<section class="facet"><h3>${FACET_LABELS[key]}</h3><ul>${items}</ul>${more}</section>`;
  }
  return html || `<p class="quiet">Nessun filtro disponibile.</p>`;
}

function chips(state) {
  const out = [];
  for (const [key, vs] of Object.entries(state.filters)) {
    for (const v of vs) out.push(`<button class="chip" data-act="filter" data-key="${key}" data-value="${esc(v)}" aria-label="Togli il filtro ${esc(valueLabel(key, v))}">${esc(valueLabel(key, v))}<span aria-hidden="true">×</span></button>`);
  }
  if (out.length > 1 || (out.length && state.q)) out.push(`<button class="chip clear" data-act="clear">Azzera tutto</button>`);
  return out.join("");
}

function listTable(list, reasons) {
  const rows = list.map((t) => `<tr>
    <td class="lt"><a href="${titleHref(t)}">${esc(t.title)}</a>${originalNote(t) ? `<small>${esc(originalNote(t))}</small>` : ""}
      ${reasons.get(t.id) && reasons.get(t.id) !== "titolo" ? `<small class="why">${esc(reasons.get(t.id))}</small>` : ""}</td>
    <td class="num">${esc(t.year ?? "")}</td>
    <td class="ld">${esc(director(t))}</td>
    <td class="lm">${esc(arr(t.moods).join(", "))}</td>
    <td class="num lr">${esc(runtimeText(t.runtime))}</td>
    <td class="num">${t.score ?? "<span class='quiet'>–</span>"}</td></tr>`).join("");
  return `<table class="list"><thead><tr><th>Titolo</th><th class="num">Anno</th><th class="ld">Regia</th><th class="lm">Mood</th><th class="num lr">Durata</th><th class="num">Voto</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function catalogView(list, reasons, counts, ctx) {
  const { state } = ctx;
  const nf = Object.values(state.filters).reduce((n, v) => n + v.length, 0);
  const sorts = [["", state.q ? "Pertinenza" : "Titolo"], ["voto", "Voto"], ["anno", "Anno"], ["importanza", "Importanza"],
    ["durata", "Durata"], ["aggiunti", "Aggiunti di recente"]];
  if (state.q) sorts.push(["titolo", "Titolo"]);
  const sortSel = `<label class="sort">Ordina per <select id="sort">${sorts.map(([v, l]) => `<option value="${v}"${state.sort === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>`;
  const layout = state.layout === "elenco" ? "elenco" : "griglia";
  const toggle = `<div class="seg" role="group" aria-label="Vista">${["griglia", "elenco"].map((v) =>
    `<button data-act="layout" data-value="${v}" aria-pressed="${layout === v}">${v === "griglia" ? "Locandine" : "Elenco"}</button>`).join("")}</div>`;
  const count = state.q
    ? `<strong>${list.length}</strong> ${list.length === 1 ? "risultato" : "risultati"} per «${esc(state.q)}»`
    : `<strong>${list.length}</strong> ${list.length === 1 ? "titolo" : "titoli"}`;
  const body = !list.length
    ? `<div class="empty"><p>Nessun titolo corrisponde a questa selezione.</p><p>Togli un filtro o cambia le parole della ricerca.</p>
        <button class="btn" data-act="clear">Azzera ricerca e filtri</button></div>`
    : layout === "elenco" ? listTable(list, reasons) : `<div class="grid">${list.map((t) => card(t, reasons.get(t.id), ctx.rassegnaIds?.has(t.id))).join("")}</div>`;
  return `<div class="catalog">
    <aside class="facets" aria-label="Filtri"><div class="facets-head"><h2>Filtri</h2>
      <button class="btn ghost close" data-act="facets">Mostra ${list.length} titoli</button></div>${facetsPanel(counts, ctx)}</aside>
    <section class="results">
      <div class="toolbar">
        <p class="count">${count}</p>
        <div class="tools"><button class="btn ghost facets-btn" data-act="facets">Filtri${nf ? ` (${nf})` : ""}</button>${sortSel}${toggle}</div>
      </div>
      <div class="chips">${chips(state)}</div>
      ${body}
      ${ctx.streaming ? streamingRow(ctx.streaming, ctx.data.streaming) : ""}
    </section></div>`;
}

// ---------- registi e attori ----------
const PEOPLE = {
  registi: { h1: "Registi", param: "regista", lede: "Chi firma più titoli della collezione (per le serie, chi le ha ideate). Scegli un nome per vederne i film." },
  attori: { h1: "Attori e attrici", param: "attore", lede: "Gli interpreti che ritornano più spesso, con almeno tre titoli. Scegli un nome per vederne i film." },
};

const streamCount = (ctx, kind, name) => {
  const n = kind === "registi" ? (ctx?.data?.streaming?.directors?.[name] || []).length : 0;
  return n ? ` · ${n} in streaming` : "";
};

export function peopleView(kind, people, ctx) {
  const k = PEOPLE[kind];
  if (!people.length) return `<div class="page"><h1>${k.h1}</h1><div class="empty"><p>Nessun nome compare abbastanza spesso${ctx && ctx.scoped ? " sul disco scelto" : ""}.</p></div></div>`;
  const items = people.map((p) => `<li><a class="person" href="#/catalogo?${k.param}=${encodeURIComponent(p.name)}&ordina=anno">
      <div class="strip">${p.titles.slice(0, 4).map((t) => poster(t, "w185")).join("")}</div>
      <h2>${esc(p.name)}</h2><p class="quiet">${p.titles.length} titoli${streamCount(ctx, kind, p.name)}</p></a></li>`).join("");
  return `<div class="page"><h1>${k.h1}</h1><p class="lede">${k.lede}</p><ul class="people">${items}</ul></div>`;
}

// ---------- streaming (solo versione personale) ----------
const TMDB_WATCH = (id) => `https://www.themoviedb.org/${id.split(":")[0]}/${id.split(":")[1]}/watch?locale=IT`;

export function installedServices(st, labels) {
  const have = new Set((labels || []).map((l) => String(l).toLowerCase()));
  return (st?.services || []).filter((s) => s.apps.some((a) => have.has(a.toLowerCase())));
}

function streamCard(f) {
  const vote = f.vote ? `<span class="score" title="Voto medio su TMDB">${Math.round(f.vote * 10)}</span>` : "";
  return `<li class="sc"><a href="${TMDB_WATCH(f.id)}" target="_blank" rel="noopener" data-act="app" data-apps="${esc(f.services.join("|"))}">
    ${poster(f, "w185")}
    <span class="cap"><span class="ct">${esc(f.title)}</span><span class="cm"><span>${esc(f.year ?? "")}</span>${vote}</span>
    <span class="svc">${f.services.map(esc).join(" · ")}</span></span></a><p class="find-msg" role="status"></p></li>`;
}

export function streamingRow(block, st) {
  return `<section class="streaming"><h2>${esc(block.title)}</h2>
    <p class="quiet">Non sono sui tuoi dischi. Disponibilità aggiornata al ${esc(new Date(st.updated || Date.now()).toLocaleDateString("it"))}.</p>
    <ul class="streams">${block.films.map(streamCard).join("")}</ul></section>`;
}

export function streamingView(st, installed) {
  const apps = installed ? installedServices(st, installed) : [];
  const buttons = installed ? `<div class="apps">${apps.length
    ? apps.map((s) => `<button class="btn" data-act="app" data-app="${esc(s.name)}">${esc(s.name)}</button>`).join("")
    : `<p class="quiet">Nessuna delle tue app di streaming risulta installata su questo TV.</p>`}<p class="find-msg" role="status"></p></div>` : "";
  const rows = Object.entries(st.sections || {}).map(([sec, refs]) =>
    streamingRow({ title: sec, films: refs.map((id) => ({ id, ...st.films[id] })).filter((f) => f.title).slice(0, 12) }, st)).join("");
  return `<div class="page"><h1>Streaming</h1>
    <p class="lede">I film più apprezzati sui tuoi abbonamenti (${esc(st.services.map((s) => s.name).join(", "))}), esclusi quelli che hai già sui dischi.</p>
    ${buttons}${rows}</div>`;
}

// ---------- suggerimenti (solo versione personale) ----------
function tastes(p, byId = new Map()) {
  const line = (label, items, fmt = (x) => x) => (items || []).length
    ? `<div class="taste"><h3>${label}</h3><p>${items.slice(0, 8).map(([k, n]) => `<span>${esc(fmt(k))} <b>${n}</b></span>`).join("")}</p></div>` : "";
  const watched = arr(p.watched).filter(([id]) => byId.has(id)).map(([id, n]) => [byId.get(id).title, n === 1 ? "1 volta" : `${n} volte`]);
  const plays = p.plays || 0;
  return `<section class="tastes"><h2>I tuoi gusti, da ${num(p.size)} titoli${plays ? `, ${plays} guardati con la Cineteca` : ""}</h2>
    <p class="quiet">${plays
      ? "Quanto ritornano nella collezione, pesati su quello che guardi: un film lanciato conta tre volte, uno riguardato cinque."
      : "Quante volte ritornano nella collezione: da qui nascono i suggerimenti. I film che lanci dalla Cineteca conteranno di più."}</p>
    ${plays ? line("Guardati di più", watched) : ""}${line("Generi", p.genres)}${line("Registi", p.directors)}${line("Interpreti", p.cast)}${line("Paesi", p.countries, country)}</section>`;
}

function suggestionItem(s, st, byId, rIds) {
  const f = { id: s.id, ...st.films[s.id] };
  if (!f.title) return "";
  const sim = (s.similar || []).map((id) => byId.get(id)).filter(Boolean);
  const vote = f.vote ? `<span class="score" title="Voto medio su TMDB">${Math.round(f.vote * 10)}</span>` : "";
  return `<li class="sg"><a class="sg-art" href="${TMDB_WATCH(f.id)}" target="_blank" rel="noopener" data-act="app" data-apps="${esc(f.services.join("|"))}">${poster(f, "w185")}</a>
    <div class="sg-body"><h3><a href="${TMDB_WATCH(f.id)}" target="_blank" rel="noopener" data-act="app" data-apps="${esc(f.services.join("|"))}">${esc(f.title)}</a>
      <span class="quiet">${esc(f.year ?? "")}</span> ${vote}</h3>
      <p class="svc">${f.services.map(esc).join(" · ")}</p>
      <ul class="reasons">${(s.reasons || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      ${sim.length ? `<p class="like">Simile a ${sim.map((t) => `<a href="${titleHref(t)}">${esc(t.title)}</a>`).join(", ")}</p>` : ""}
      ${rIds ? `<p class="sg-act">${rassegnaButton(f.id, rIds.has(f.id) ? [{ id: f.id, seen: false }] : [])}</p>` : ""}
      <p class="find-msg" role="status"></p></div></li>`;
}

export function suggestionsView(st, byId, rIds = null) {
  const sg = st.suggestions;
  const list = (items) => `<ol class="suggestions">${items.map((s) => suggestionItem(s, st, byId, rIds)).join("")}</ol>`;
  return `<div class="page"><h1>Suggerimenti</h1>
    <p class="lede">Film e serie dei tuoi abbonamenti che si avvicinano di più a ciò che hai già: stessi registi e interpreti,
      generi e temi che ritornano spesso nella collezione, e un occhio alla qualità. Prima i più affini.</p>
    ${tastes(sg.profile, byId)}
    <section><h2>Film</h2>${list(sg.films)}</section>
    <section><h2>Serie</h2>${list(sg.series)}</section></div>`;
}

// ---------- in arrivo: le uscite italiane dei prossimi mesi (solo versione personale) ----------
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const WEEKDAYS = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const TMDB_PAGE = (id) => `https://www.themoviedb.org/${id.split(":")[0]}/${id.split(":")[1]}?language=it`;
const day = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const shift = (d, n) => isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
export const todayIso = () => isoDay(new Date());

// Le settimane vanno da lunedì a domenica; oltre la prossima settimana si raggruppa per mese.
export function releasePeriods(films, today) {
  const t = day(today);
  const monday = (t.getDay() + 6) % 7;
  const endWeek = shift(t, 6 - monday), endNext = shift(t, 13 - monday), recent = shift(t, -14);
  const groups = new Map();
  for (const f of [...films].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    let label;
    if (f.date < today) {
      if (f.date < recent) continue;
      label = "Appena usciti";
    } else if (f.date <= endWeek) label = "Questa settimana";
    else if (f.date <= endNext) label = "La prossima settimana";
    else if (f.date.slice(0, 7) === today.slice(0, 7)) label = `Entro fine ${MONTHS[t.getMonth()]}`;
    else {
      const d = day(f.date);
      const m = MONTHS[d.getMonth()];
      label = m[0].toUpperCase() + m.slice(1) + (d.getFullYear() !== t.getFullYear() ? ` ${d.getFullYear()}` : "");
    }
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(f);
  }
  return [...groups].map(([label, list]) => ({ label, films: list }));
}

export function trailerButton(f) {
  if (!f.trailer?.key) return "";
  const lang = f.trailer.lang === "it" ? "" : f.trailer.lang === "en" ? " <small>in inglese</small>" : " <small>in originale</small>";
  return `<button class="btn lamp" data-act="trailer" data-key="${esc(f.trailer.key)}" data-title="${esc(f.title)}">Guarda il trailer${lang}</button>`;
}

function releaseText(f) {
  const d = day(f.date);
  return `${f.kind === "streaming" ? "In streaming" : "Al cinema"} dal ${d.getDate()} ${MONTHS[d.getMonth()]}${f.note ? ` (${f.note})` : ""}`;
}

function upcomingItem(f, ctx) {
  const d = day(f.date);
  const kind = f.kind === "streaming" ? "In streaming" : "Al cinema";
  return `<li class="up${f.for_you ? " for-you" : ""}">
    <time class="up-date" datetime="${esc(f.date)}"><span class="wd">${WEEKDAYS[d.getDay()]}</span><span class="dd">${d.getDate()}</span><span class="mm">${MONTHS[d.getMonth()].slice(0, 3)}</span></time>
    <span class="up-art" aria-hidden="true">${poster(f, "w185")}</span>
    <div class="up-body">
      <h3>${esc(f.title)}</h3>
      ${f.original_title && f.original_title !== f.title ? `<p class="orig">${esc(f.original_title)}</p>` : ""}
      <p class="up-meta"><span class="up-kind ${f.kind === "streaming" ? "st" : "cin"}">${kind}${f.note ? ` · ${esc(f.note)}` : ""}</span>
        ${arr(f.directors).length ? `<span>regia di ${arr(f.directors).slice(0, 2).map(esc).join(", ")}</span>` : ""}
        ${f.runtime ? `<span>${esc(runtimeText(f.runtime))}</span>` : ""}
        ${arr(f.genres).length ? `<span>${arr(f.genres).slice(0, 3).map(esc).join(", ")}</span>` : ""}</p>
      ${arr(f.cast).length ? `<p class="up-cast">Con ${arr(f.cast).slice(0, 4).map(esc).join(", ")}</p>` : ""}
      ${f.overview ? `<p class="up-plot">${esc(f.overview)}</p>` : ""}
      ${f.for_you ? `<p class="up-why"><span class="badge">Per te</span>${arr(f.reasons).length ? ` ${arr(f.reasons).map(esc).join(" · ")}` : " Vicino ai generi e ai temi della tua collezione"}</p>` : ""}
      <p class="up-act">${trailerButton(f)}${rassegnaButton(f.id, ctx.rassegna)}
        <a class="btn ghost only-mac" href="${TMDB_PAGE(f.id)}" target="_blank" rel="noopener">Scheda su TMDB</a></p>
      <p class="find-msg" role="status" aria-live="polite"></p>
    </div></li>`;
}

export function upcomingView(st, ctx = {}, { today = todayIso(), mine = false } = {}) {
  const up = st?.upcoming || {};
  const every = arr(up.films);
  const periods = releasePeriods(mine ? every.filter((f) => f.for_you) : every, today);
  const n = releasePeriods(every.filter((f) => f.for_you), today).reduce((k, p) => k + p.films.length, 0);
  const updated = up.updated ? `, aggiornate al ${day(up.updated).getDate()} ${MONTHS[day(up.updated).getMonth()]}` : "";
  const head = `<header class="up-head"><div><h1>In arrivo</h1>
      <p class="lede">Le uscite italiane dei prossimi mesi, al cinema e in streaming${updated}.</p></div>
      <button class="btn ${mine ? "lamp on" : "ghost"}" data-act="mine" aria-pressed="${mine}">Solo per te · ${n}</button></header>`;
  if (!periods.length) {
    return `<div class="page upcoming">${head}<div class="empty"><p>Nessuna uscita ${mine ? "vicina ai tuoi gusti " : ""}nei prossimi mesi.</p>
      <p>L'elenco si aggiorna da solo una volta alla settimana, con l'app Cineteca aperta sul Mac.</p></div></div>`;
  }
  return `<div class="page upcoming">${head}${periods.map((p) => `<section class="up-period"><h2>${esc(p.label)}</h2>
    <ol class="up-list">${p.films.map((f) => upcomingItem(f, ctx)).join("")}</ol></section>`).join("")}</div>`;
}

// ---------- rassegna (solo versione personale, salvata sul Mac) ----------
export function rassegnaButton(id, items) {
  if (!Array.isArray(items)) return "";
  const on = items.some((x) => x.id === id && !x.seen);
  return `<button class="btn ${on ? "lamp on" : "ghost"} r-btn" data-act="r-toggle" data-id="${esc(id)}" aria-pressed="${on}">${on ? "In rassegna · togli" : "Aggiungi alla rassegna"}</button>`;
}

function rassegnaEntry(it, ctx) {
  const t = ctx.byId.get(it.id);
  if (t) return { own: true, t };
  const f = ctx.data.streaming?.films?.[it.id];
  if (f) return { own: false, t: { id: it.id, ...f } };
  const u = arr(ctx.data.streaming?.upcoming?.films).find((x) => x.id === it.id);
  return u ? { own: false, up: true, t: u } : null;
}

// Dove porta il titolo: la scheda in Cineteca, la pagina TMDB del film in arrivo, o dove guardarlo in streaming.
const entryHref = (e) => (e.own ? titleHref(e.t) : e.up ? TMDB_PAGE(e.t.id) : TMDB_WATCH(e.t.id));
const entryTarget = (e) => (e.own ? "" : ' target="_blank" rel="noopener"');

function rassegnaWatch(e) {
  const { t } = e;
  if (e.up) return trailerButton(t);
  if (!e.own) {
    return `<a class="btn lamp" href="${TMDB_WATCH(t.id)}" target="_blank" rel="noopener" data-act="app" data-apps="${esc(t.services.join("|"))}">Su ${esc(t.services[0])}</a>`;
  }
  const i = t.locations.findIndex((l) => l.relpath);
  if (i < 0) return "";
  if (t.kind === "series" || arr(t.locations[i].files).length) return `<a class="btn lamp" href="${titleHref(t)}">Scegli l'episodio</a>`;
  const disk = esc(diskName(t.locations[i].disk));
  return `<button class="btn lamp only-tv" data-act="play" data-id="${esc(t.id)}" data-i="${i}" data-title="${esc(t.title)}">Guarda · disco ${disk}</button>
    <button class="btn lamp only-mac" data-act="guarda" data-id="${esc(t.id)}" data-i="${i}">Guarda · disco ${disk}</button>`;
}

function rassegnaMeta(e) {
  const { t } = e;
  if (e.up) return [releaseText(t), director(t)].filter(Boolean).map((b) => `<span>${esc(b)}</span>`).join("");
  const bits = [t.year, e.own ? director(t) : t.services.join(", "), e.own ? runtimeText(t.runtime) : (t.kind === "series" ? "serie" : "")];
  return bits.filter(Boolean).map((b) => `<span>${esc(b)}</span>`).join("");
}

const rControls = (id, first, last) => `<span class="r-ctl">
  ${first ? "" : `<button class="btn ghost" data-act="r-su" data-id="${esc(id)}" aria-label="Sposta prima">Prima</button>`}
  ${last ? "" : `<button class="btn ghost" data-act="r-giu" data-id="${esc(id)}" aria-label="Sposta dopo">Dopo</button>`}
  <button class="btn ghost" data-act="r-visto" data-id="${esc(id)}">Visto</button>
  <button class="btn ghost" data-act="r-togli" data-id="${esc(id)}">Togli</button></span>`;

export function rassegnaView(items, ctx) {
  const todo = items.filter((x) => !x.seen).map((x) => ({ it: x, e: rassegnaEntry(x, ctx) })).filter((x) => x.e);
  const done = items.filter((x) => x.seen).map((x) => ({ it: x, e: rassegnaEntry(x, ctx) })).filter((x) => x.e);
  if (!todo.length && !done.length) {
    return `<div class="page rassegna"><h1>La mia rassegna</h1>
      <div class="empty"><p>La tua rassegna è vuota.</p>
      <p>Nella scheda di un film, o tra i Suggerimenti, premi «Aggiungi alla rassegna»: i titoli si mettono in fila qui, nell'ordine che preferisci.</p>
      <a class="btn" href="#/catalogo">Vai al catalogo</a></div></div>`;
  }
  const minutes = todo.reduce((m, x) => m + (x.e.own ? x.e.t.runtime || 0 : 0), 0);
  const unknown = todo.some((x) => !x.e.own || !x.e.t.runtime);
  const sum = todo.length
    ? `${todo.length} ${todo.length === 1 ? "titolo" : "titoli"} in programma${minutes ? `, ${unknown ? "almeno " : ""}${runtimeText(minutes)} di visione` : ""}.`
    : "Hai visto tutto quello che avevi in programma.";
  const [head, ...rest] = todo;
  const next = head ? (() => {
    const { t } = head.e;
    const plot = t.synopsis || t.overview || "";
    return `<section class="next" aria-label="Il prossimo">
      <span class="r-num" aria-hidden="true">1</span>
      <a class="next-art" href="${entryHref(head.e)}"${entryTarget(head.e)}>${poster(t, "w342")}</a>
      <div class="next-body"><p class="r-kicker">Il prossimo</p>
        <h2>${esc(t.title)}</h2><p class="r-meta">${rassegnaMeta(head.e)}</p>
        ${plot ? `<p class="r-plot">${esc(plot.length > 320 ? plot.slice(0, 317).replace(/\s+\S*$/, "") + "…" : plot)}</p>` : ""}
        <p class="r-go">${rassegnaWatch(head.e)}${head.e.own ? `<a class="btn ghost" href="${titleHref(t)}">Scheda</a>` : ""}</p>
        ${rControls(t.id, true, !rest.length)}
        <p class="find-msg" role="status" aria-live="polite"></p></div></section>`;
  })() : "";
  const row = (x, n, last) => {
    const { t } = x.e;
    return `<li class="r-row"><span class="r-num" aria-hidden="true">${n}</span>
      <a class="r-art" href="${entryHref(x.e)}"${entryTarget(x.e)}>${poster(t, "w185")}</a>
      <div class="r-body"><h3>${esc(t.title)}</h3><p class="r-meta">${rassegnaMeta(x.e)}</p>
        <p class="r-go">${rassegnaWatch(x.e)}</p><p class="find-msg" role="status" aria-live="polite"></p></div>
      ${rControls(t.id, false, last)}</li>`;
  };
  const list = rest.length ? `<ol class="r-list" start="2">${rest.map((x, i) => row(x, i + 2, i === rest.length - 1)).join("")}</ol>` : "";
  const seen = done.length ? `<section class="r-seen"><h2>Già visti</h2><ul>${done.map((x) => `<li>
      <a href="${entryHref(x.e)}"${entryTarget(x.e)}>${esc(x.e.t.title)}</a> <span class="quiet">${esc(x.e.t.year ?? "")}</span>
      <span class="r-ctl"><button class="btn ghost" data-act="r-visto" data-id="${esc(x.e.t.id)}">Rimetti in programma</button>
      <button class="btn ghost" data-act="r-togli" data-id="${esc(x.e.t.id)}">Togli</button></span></li>`).join("")}</ul></section>` : "";
  return `<div class="page rassegna"><h1>La mia rassegna</h1><p class="lede">${sum}</p>${next}${list}${seen}</div>`;
}

// ---------- scheda ----------
// Sul TV «Guarda» sta anche in cima, accanto al titolo: si parte da lì senza scendere in fondo alla pagina.
function tvGo(t, personal) {
  if (!personal || t.kind === "series") return "";
  const i = arr(t.locations).findIndex((l) => l.relpath && !arr(l.files).length);
  if (i < 0) return "";
  return `<div class="tp-go only-tv"><button class="btn lamp" data-act="play" data-id="${esc(t.id)}" data-i="${i}" data-title="${esc(t.title)}">Guarda · disco ${esc(diskName(t.locations[i].disk))}</button>
    <p class="find-msg" role="status" aria-live="polite"></p></div>`;
}

function credits(t) {
  const link = (field, name) => field === "directors" || field === "creators"
    ? `<a href="#/catalogo?regista=${encodeURIComponent(name)}">${esc(name)}</a>`
    : field === "cast" ? `<a href="#/catalogo?attore=${encodeURIComponent(name)}">${esc(name)}</a>`
    : `<a href="#/catalogo?q=${encodeURIComponent(name)}">${esc(name)}</a>`;
  const rows = [["directors", "Regia"], ["creators", "Ideata da"], ["writers", "Sceneggiatura"], ["photography", "Fotografia"],
    ["music", "Musiche"], ["editors", "Montaggio"], ["cast", "Interpreti"]]
    .filter(([f]) => arr(t[f]).length)
    .map(([f, l]) => `<dt>${l}</dt><dd>${arr(t[f]).map((n) => link(f, n)).join(", ")}</dd>`).join("");
  return rows ? `<dl class="credits">${rows}</dl>` : "";
}

function ratings(t) {
  const r = t.ratings || {};
  const src = [];
  if (r.metascore != null) src.push(`<li><span>Metacritic</span><b>${r.metascore}</b><small>/100</small></li>`);
  if (r.imdb != null) src.push(`<li><span>IMDb</span><b>${r.imdb.toLocaleString("it")}</b><small>/10${r.imdb_votes ? `, ${num(r.imdb_votes)} voti` : ""}</small></li>`);
  if (r.rt != null) src.push(`<li><span>Rotten Tomatoes</span><b>${r.rt}%</b><small>critici favorevoli</small></li>`);
  const main = t.score == null
    ? `<p class="bigscore none">Senza voto</p>`
    : `<p class="bigscore"><b>${t.score}</b><span>Voto Cineteca</span></p>`;
  return `<div class="ratings">${main}${src.length ? `<ul>${src.join("")}</ul>` : ""}</div>`;
}

// Episodi di una cartella di serie, da far partire uno alla volta sul TV.
const pad = (n) => String(n).padStart(2, "0");
function episodeButtons(t, l, i) {
  const groups = new Map();
  l.files.forEach(([season, episode, relpath], ep) => {
    const head = season == null ? "Altri file" : `Stagione ${season}`;
    const name = season == null ? relpath.split("/").pop().replace(/\.[^.]+$/, "")
      : `${season}×${episode == null ? "?" : pad(episode)}`;
    if (!groups.has(head)) groups.set(head, []);
    groups.get(head).push(`<button class="btn ghost" data-act="play" data-id="${esc(t.id)}" data-i="${i}" data-ep="${ep}" data-title="${esc(`${t.title} ${name}`)}">${esc(name)}</button>`);
  });
  return `<div class="episodes only-tv">${[...groups].map(([head, btns]) =>
    `<p class="season">${esc(head)} · disco ${esc(diskName(l.disk))}</p><div class="eps">${btns.join("")}</div>`).join("")}</div>`;
}

export function locations(t, personal) {
  const items = t.locations.map((l, i) => {
    const trail = l.category ? [diskName(l.disk), l.category] : [diskName(l.disk)];
    if (personal && l.folder) trail.push(l.folder);
    let extra = "";
    if (personal) {
      const eps = arr(l.episodes).length;
      extra = `<small>${l.relpath ? esc(l.relpath) : ""}${l.size ? ` (${gb(l.size)}${eps ? `, ${eps} episodi` : ""})` : ""}</small>`;
      if (l.relpath) {
        const d = { id: esc(t.id), i };
        const epList = arr(l.files).length ? episodeButtons(t, l, i) : "";
        extra += `<span class="find">
          ${epList ? "" : `<button class="btn lamp only-tv" data-act="play" data-id="${d.id}" data-i="${i}" data-title="${esc(t.title)}">Guarda · disco ${esc(diskName(l.disk))}</button>`}
          <button class="btn lamp only-mac" data-act="guarda" data-id="${d.id}" data-i="${i}">Guarda · disco ${esc(diskName(l.disk))}</button>
          <button class="btn ghost only-mac" data-act="tv" data-id="${d.id}" data-i="${i}">Guarda sulla TV</button>
          <button class="btn ghost only-mac" data-act="finder" data-id="${d.id}" data-i="${i}">Mostra nel Finder</button>
        </span>${epList}<p class="find-msg" role="status" aria-live="polite"></p>`;
      }
    }
    return `<li><span class="trail">${trail.map(esc).join(' <span aria-hidden="true">›</span> ')}</span>${extra}</li>`;
  }).join("");
  const dup = personal && t.duplicate ? `<p class="warn">Questo film è presente in ${t.locations.length} copie.</p>` : "";
  return `<ul class="where">${items}</ul>${dup}`;
}

export function similar(t, titles) {
  const dirs = new Set(arr(t.directors).concat(arr(t.creators)));
  const moods = new Set(arr(t.moods));
  const kws = new Set(arr(t.keywords));
  const scored = [];
  for (const o of titles) {
    if (o.id === t.id) continue;
    const sameDir = arr(o.directors).concat(arr(o.creators)).some((d) => dirs.has(d));
    const m = arr(o.moods).filter((x) => moods.has(x)).length;
    const k = arr(o.keywords).filter((x) => kws.has(x)).length;
    if (sameDir || m >= 2 || k >= 2) scored.push([(sameDir ? 3 : 0) + m + k, o]);
  }
  scored.sort((a, b) => b[0] - a[0] || (b[1].score ?? 0) - (a[1].score ?? 0));
  return scored.slice(0, 8).map((x) => x[1]);
}

export function titleView(t, ctx) {
  const { data, titles } = ctx;
  const personal = !!data.personal;
  const facts = [];
  if (t.year) facts.push(t.kind === "series" && t.years_aired ? esc(t.years_aired) : esc(t.year));
  if (t.kind === "series") facts.push(t.seasons ? `${t.seasons} ${t.seasons === 1 ? "stagione" : "stagioni"}` : "Serie");
  if (t.runtime) facts.push(runtimeText(t.runtime));
  if (arr(t.countries).length) facts.push(arr(t.countries).map(country).map(esc).join(", "));
  if (t.language) facts.push(`lingua ${esc(language(t.language))}`);
  const tags = [];
  if (t.importance > 0) tags.push(`<span class="tag imp imp-${t.importance}">${IMPORTANCE[t.importance]}</span>`);
  if (t.cult) tags.push(`<a class="tag" href="#/catalogo?raccolta=cult">Cult</a>`);
  if (t.autore) tags.push(`<a class="tag" href="#/catalogo?raccolta=autore">Film d'autore</a>`);
  if (t.impegno) tags.push(`<span class="tag">Impegno ${esc(t.impegno)}</span>`);
  if (t.sub_ita) tags.push(`<span class="tag">Sottotitoli italiani</span>`);
  arr(t.edition).forEach((e) => tags.push(`<span class="tag">${esc(e)}</span>`));
  const moods = arr(t.moods).map((m) => `<a class="mood" href="#/catalogo?mood=${encodeURIComponent(m)}">${esc(m)}</a>`).join("");
  const genres = arr(t.genres).map((g) => `<a href="#/catalogo?genere=${encodeURIComponent(g)}">${esc(g)}</a>`).join(", ");
  const aw = t.awards || {};
  const awards = [
    arr(aw.won).length ? `<dt>Premi</dt><dd>${arr(aw.won).slice(0, 8).map(esc).join("; ")}</dd>` : "",
    arr(aw.nominated).length ? `<dt>Candidature</dt><dd>${arr(aw.nominated).slice(0, 6).map(esc).join("; ")}</dd>` : "",
    arr(aw.movements).length ? `<dt>Movimento</dt><dd>${arr(aw.movements).map(esc).join(", ")}</dd>` : "",
  ].join("");
  const inPaths = (data.paths || []).filter((p) => p.steps.some((s) => s.ref === t.id));
  const [media, tmdbId] = String(t.id).split(":");
  const links = [];
  if (t.verified && (media === "movie" || media === "tv")) links.push(`<a href="https://www.themoviedb.org/${media}/${esc(tmdbId)}" target="_blank" rel="noopener">Scheda su TMDB</a>`);
  if (t.imdb_id) links.push(`<a href="https://www.imdb.com/title/${esc(t.imdb_id)}/" target="_blank" rel="noopener">Scheda su IMDb</a>`);
  const sim = similar(t, titles);
  return `<article class="title-page">
    <div class="tp-head"><button class="btn ghost" data-act="back">Indietro</button>
      ${rassegnaButton(t.id, ctx.rassegna)}
      <button class="btn ghost" data-act="copy">Copia il link</button></div>
    <div class="tp">
      <div class="tp-poster">${poster(t, "w500")}</div>
      <div class="tp-main">
        <h1>${esc(t.title)}</h1>
        ${t.original_title && t.original_title !== t.title ? `<p class="orig">${esc(t.original_title)}</p>` : ""}
        <p class="facts">${facts.map((f) => `<span>${f}</span>`).join("")}</p>
        ${tags.length ? `<p class="tags">${tags.join("")}</p>` : ""}
        ${tvGo(t, personal)}
        ${t.verified ? "" : `<p class="warn">Titolo non ancora riconosciuto: i dati vengono dal nome del file.</p>`}
        ${t.synopsis ? `<p class="synopsis">${esc(t.synopsis)}</p>` : ""}
        ${moods ? `<p class="moods">${moods}</p>` : ""}
        ${ratings(t)}
        ${credits(t)}
        ${t.section || genres || awards ? `<dl class="credits">${t.section ? `<dt>Sezione</dt><dd><a href="#/catalogo?sezione=${encodeURIComponent(t.section)}">${esc(t.section)}</a></dd>` : ""}${genres ? `<dt>Genere</dt><dd>${genres}</dd>` : ""}${awards}</dl>` : ""}
        <h2>Dove si trova</h2>${locations(t, personal)}
        ${inPaths.length ? `<h2>Nei percorsi</h2><ul class="inpaths">${inPaths.map((p) => `<li><a href="#/percorso/${encodeURIComponent(p.id)}">${esc(p.title)}</a></li>`).join("")}</ul>` : ""}
        ${links.length ? `<p class="links">${links.join("")}</p>` : ""}
      </div>
    </div>
    ${sim.length ? `<section class="similar"><h2>Simili nella collezione</h2><div class="grid small">${sim.map((o) => card(o)).join("")}</div></section>` : ""}
  </article>`;
}

// ---------- percorsi ----------
export function pathsView(ctx) {
  const paths = ctx.data.paths || [];
  if (!paths.length) return `<div class="page"><h1>Percorsi</h1><div class="empty"><p>Non ci sono ancora percorsi di visione.</p></div></div>`;
  const items = paths.map((p) => {
    const strip = p.steps.slice(0, 6).map((s) => ctx.byId.get(s.ref)).filter(Boolean).map((t) => poster(t, "w185")).join("");
    return `<li><a class="path" href="#/percorso/${encodeURIComponent(p.id)}">
      <div class="strip">${strip}</div>
      <div><p class="ptype">${esc(PATH_TYPES[p.type] || p.type)}, ${p.steps.length} titoli${ctx.scoped ? `, ${p.steps.filter((s) => { const t = ctx.byId.get(s.ref); return t && ctx.inScope(t); }).length} sul disco scelto` : ""}</p><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p></div></a></li>`;
  }).join("");
  return `<div class="page"><h1>Percorsi</h1><p class="lede">Sequenze di visione costruite sui titoli della collezione: per autore, per movimento, per stato d'animo.</p><ul class="paths">${items}</ul></div>`;
}

export function pathView(p, ctx) {
  if (!p) return notFound();
  const steps = p.steps.map((s) => {
    const t = ctx.byId.get(s.ref);
    if (!t) return "";
    const here = !ctx.inScope || ctx.inScope(t);
    const elsewhere = here ? "" : `<p class="warn">Sul disco ${esc([...new Set(t.locations.map((l) => diskName(l.disk)))].join(" o "))}</p>`;
    return `<li${here ? "" : ' class="off"'}><a href="${titleHref(t)}" class="step-poster">${poster(t, "w185")}</a>
      <div><h2><a href="${titleHref(t)}">${esc(t.title)}</a> <span class="quiet">${esc(t.year ?? "")}</span></h2>
      <p class="quiet">${esc(director(t))}</p><p>${esc(s.why)}</p>${elsewhere}</div></li>`;
  }).join("");
  return `<div class="page"><p><a href="#/percorsi">Tutti i percorsi</a></p>
    <p class="ptype">${esc(PATH_TYPES[p.type] || p.type)}</p><h1>${esc(p.title)}</h1><p class="lede">${esc(p.description)}</p>
    <ol class="steps">${steps}</ol></div>`;
}

// ---------- valore limitato (solo versione personale) ----------
function limitedBody(titles, thr, limitedValue) {
  const list = titles.filter((t) => limitedValue(t, thr)).sort((a, b) => b.size_total - a.size_total);
  const total = list.reduce((n, t) => n + (t.size_total || 0), 0);
  const rows = list.map((t) => `<tr><td><a href="${titleHref(t)}">${esc(t.title)}</a></td><td class="num">${esc(t.year ?? "")}</td>
    <td class="num">${t.score}</td><td>${esc(t.locations.map((l) => l.category).join(", "))}</td><td class="num">${gb(t.size_total)}</td></tr>`).join("");
  return `<p class="sum"><strong>${list.length}</strong> titoli sotto ${thr}, per <strong>${gb(total)}</strong> liberabili.</p>
    ${list.length ? `<table class="list"><thead><tr><th>Titolo</th><th class="num">Anno</th><th class="num">Voto</th><th>Cartella</th><th class="num">Spazio</th></tr></thead><tbody>${rows}</tbody></table>`
      : `<p class="quiet">Nessun titolo sotto questa soglia.</p>`}`;
}

export function limitedView(ctx, limitedValue) {
  const thr = ctx.state.threshold ?? ctx.data.limited_default ?? 55;
  const dups = ctx.titles.filter((t) => t.duplicate);
  const dupFree = dups.reduce((n, t) => n + t.size_total - Math.max(...t.locations.map((l) => l.size)), 0);
  const dupHtml = dups.map((t) => `<li><a href="${titleHref(t)}">${esc(t.title)}</a> <span class="quiet">${esc(t.year ?? "")}</span>
    <ul>${t.locations.map((l) => `<li>${esc(diskName(l.disk))} › ${esc(l.relpath)} <span class="quiet">${gb(l.size)}</span></li>`).join("")}</ul></li>`).join("");
  return `<div class="page wide"><h1>Valore limitato</h1>
    <p class="lede">Titoli con voto basso, nessuna importanza riconosciuta, né cult né d'autore: i candidati a liberare spazio. Nessun file viene toccato.</p>
    <label class="slider">Soglia di voto <input type="range" id="threshold" min="30" max="80" step="1" value="${thr}"><output id="thr-out">${thr}</output></label>
    <div id="limited-body">${limitedBody(ctx.titles, thr, limitedValue)}</div>
    <h2>Duplicati</h2>
    ${dups.length ? `<p class="sum"><strong>${dups.length}</strong> film in più copie: tenendone una sola si liberano <strong>${gb(dupFree)}</strong>.</p><ul class="dups">${dupHtml}</ul>` : `<p class="quiet">Nessun duplicato.</p>`}
  </div>`;
}

export function updateLimited(app, limitedValue) {
  const thr = app.state.threshold ?? app.data.limited_default ?? 55;
  document.getElementById("thr-out").textContent = thr;
  document.getElementById("limited-body").innerHTML = limitedBody(app.titles, thr, limitedValue);
}

// ---------- altro ----------
export function otherView(items) {
  const groups = new Map();
  for (const t of items) {
    const key = `${t.kind === "extra" ? "Contenuti extra" : "Altro"}: ${t.locations[0]?.category || "radice"}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const html = [...groups].sort().map(([k, ts]) => `<h2>${esc(k)}</h2><ul class="other">${ts.map((t) =>
    `<li>${esc(t.title)} <span class="quiet">${esc(t.locations[0]?.relpath || "")}, ${gb(t.size_total)}</span></li>`).join("")}</ul>`).join("");
  return `<div class="page wide"><h1>Altro</h1><p class="lede">Lezioni, contenuti speciali e file che non sono film né serie.</p>${html || `<p class="quiet">Niente qui.</p>`}</div>`;
}

export const notFound = () => `<div class="page"><h1>Titolo non trovato</h1><p>Il link potrebbe riferirsi a una versione precedente del catalogo.</p><p><a href="#/catalogo">Vai al catalogo</a></p></div>`;
export const loadError = (msg) => `<div class="page"><h1>Il catalogo non si è caricato</h1><p>Il file dei dati non è raggiungibile (${esc(msg)}). Ricarica la pagina; se apri il sito dal computer, avvialo con «python3 cineteca.py anteprima».</p></div>`;

export function stamp(data, titles, disks = null) {
  const d = data.generated ? new Date(data.generated) : null;
  const when = d && !isNaN(d) ? `, aggiornato il ${d.toLocaleDateString("it", { day: "numeric", month: "long", year: "numeric" })}` : "";
  if (disks && !disks.length) return "Nessun disco collegato: collegane uno, o scegli «Tutti i dischi».";
  if (disks) return `${titles.length} titoli sul disco ${disks.map(diskName).join(" e ")}${when}.`;
  return `${titles.length} titoli${when}.`;
}
