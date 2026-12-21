// Navigazione con le frecce del telecomando (solo nell'app Cineteca sul TV).
// Le frecce spostano sempre la selezione (anche dai menu a tendina, che si aprono con OK);
// solo nella casella di ricerca destra e sinistra muovono il cursore nel testo.

const AXES = {
  right: { lead: (r) => r.left, back: (r) => r.right, cross: ["top", "bottom"] },
  left: { lead: (r) => -r.right, back: (r) => -r.left, cross: ["top", "bottom"] },
  down: { lead: (r) => r.top, back: (r) => r.bottom, cross: ["left", "right"] },
  up: { lead: (r) => -r.bottom, back: (r) => -r.top, cross: ["left", "right"] },
};

// Il rettangolo più vicino a `from` nella direzione `dir`: { i, aligned }, con i = -1 se non c'è.
// Prima gli elementi allineati (che si sovrappongono di lato), il più vicino; solo se non ce ne sono,
// quelli in diagonale, contando tre volte lo scarto di lato.
export function pickBest(from, rects, dir) {
  const a = AXES[dir];
  const [lo, hi] = a.cross;
  let best = -1, bestScore = Infinity;
  rects.forEach((r, i) => {
    if (r === from) return;
    const gap = a.lead(r) - a.back(from);
    if (gap < -1 || a.lead(r) <= a.lead(from)) return; // non sta da quella parte
    const side = Math.max(0, r[lo] - from[hi], from[lo] - r[hi]);
    const score = (side > 0 ? 1e6 : 0) + Math.max(0, gap) + side * 3;
    if (score < bestScore) { best = i; bestScore = score; }
  });
  return { i: best, aligned: best >= 0 && bestScore < 1e6 };
}

export function pickNext(from, rects, dir) {
  return pickBest(from, rects, dir).i;
}

// I vicini di `at` nell'ordine della pagina: quasi sempre il prossimo elemento sta lì,
// e misurare un centinaio di pulsanti invece di tremila rende ogni tasto immediato.
export function nearby(list, at, span) {
  return list.slice(Math.max(0, at - span), at + span + 1);
}

// Va fatta scorrere la pagina? Solo se l'elemento esce dalla zona comoda della parte visibile
// (lo schermo, o la colonna dei filtri, o la fila del menu): spostarsi lungo una fila già in vista non muove nulla.
export function needsScroll(r, clip) {
  const pad = Math.min(60, (clip.bottom - clip.top) * 0.1);
  return r.top < clip.top + pad || r.bottom > clip.bottom - pad || r.left < clip.left || r.right > clip.right;
}

const FOCUSABLE = 'a[href]:not(.brand), button:not([disabled]), input:not([tabindex="-1"]), select, [tabindex="0"]';
const KEYS = { ArrowRight: "right", ArrowLeft: "left", ArrowDown: "down", ArrowUp: "up" };
const SPAN = 40;

function visible(el) {
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) return false;
  return el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true })
    : getComputedStyle(el).visibility !== "hidden";
}

// L'elenco dei punti selezionabili si rifà solo quando la pagina cambia, non a ogni tasto.
let cached = null;
function focusables() {
  // i filtri nascosti sotto «Mostra tutti» sono migliaia: si tolgono subito, senza misurarli
  if (!cached) cached = [...document.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest(".facet:not(.all) li.extra"));
  return cached;
}

function pageRect(el) {
  const r = el.getBoundingClientRect();
  return { left: r.left + scrollX, right: r.right + scrollX, top: r.top + scrollY, bottom: r.bottom + scrollY };
}

// La parte davvero visibile attorno a un elemento: lo schermo, ristretto da ogni contenitore che scorre.
function clipOf(el) {
  const clip = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (!/(auto|scroll|hidden)/.test(cs.overflowX + cs.overflowY)) continue;
    const r = p.getBoundingClientRect();
    clip.top = Math.max(clip.top, r.top); clip.bottom = Math.min(clip.bottom, r.bottom);
    clip.left = Math.max(clip.left, r.left); clip.right = Math.min(clip.right, r.right);
  }
  return clip;
}

function choose(cur, dir) {
  const all = focusables();
  const at = all.indexOf(cur);
  const from = pageRect(cur);
  const tryAmong = (els) => {
    const shown = els.filter((el) => el === cur || visible(el));
    const rects = shown.map((el) => (el === cur ? from : pageRect(el)));
    const best = pickBest(from, rects, dir);
    return { el: best.i >= 0 ? shown[best.i] : null, aligned: best.aligned };
  };
  let pick = at >= 0 ? tryAmong(nearby(all, at, SPAN)) : { el: null, aligned: false };
  if (!pick.aligned) {
    const wide = tryAmong(all); // al confine fra due zone (dai filtri ai titoli, dal menu alla pagina): si guarda tutto
    if (wide.el) pick = wide;
  }
  let el = pick.el;
  // Entrando nel menu in alto da sotto si torna alla sezione in cui si è, non alla prima voce.
  const nav = el?.closest("nav");
  if (nav && !nav.contains(cur)) {
    const here = nav.querySelector("[aria-current]");
    if (here && visible(here)) el = here;
  }
  return el;
}

let lastKey = 0;
function reveal(el) {
  const now = performance.now();
  const quick = now - lastKey < 300; // tasto tenuto premuto: niente animazione, si segue subito
  lastKey = now;
  if (!needsScroll(el.getBoundingClientRect(), clipOf(el))) return;
  el.scrollIntoView({ block: "center", inline: "nearest", behavior: quick ? "auto" : "smooth" });
}

export function focusFirst(root = document) {
  const main = root.querySelector("#app");
  const first = [...(main || root).querySelectorAll(FOCUSABLE)].find(visible);
  first?.focus({ preventScroll: true }); // la pagina resta inquadrata dall'alto
  return first;
}

// Sul TV la casella di ricerca non si seleziona con le frecce: ogni volta che una casella di testo prende
// o perde la selezione Android prepara la tastiera, e il televisore si ferma per un attimo.
// Sopra c'è un segnaposto leggero che si attraversa liberamente; con OK si passa alla casella vera
// e si apre la tastiera. Uscendo, la casella torna in sola lettura.
export function armSearch(input) {
  input.readOnly = true;
  input.tabIndex = -1;
  const wrap = document.createElement("span");
  wrap.className = "q-wrap";
  input.replaceWith(wrap);
  wrap.append(input);
  const proxy = document.createElement("div");
  proxy.className = "q-proxy";
  proxy.tabIndex = 0;
  proxy.setAttribute("role", "button");
  proxy.setAttribute("aria-label", "Cerca: premi OK per scrivere");
  wrap.append(proxy);
  proxy.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    input.readOnly = false;
    input.focus(); // da modificabile: Android mostra la tastiera
  });
  input.addEventListener("blur", () => { input.readOnly = true; });
  return proxy;
}

export function setupTvNav() {
  const q = document.getElementById("q");
  if (q) armSearch(q);
  // Sul TV la ricerca e il disco stanno sulla seconda riga: la prima è solo il menu, che si percorre con destra e sinistra.
  const scope = document.querySelector(".top .scope");
  if (scope) document.getElementById("search")?.append(scope);
  new MutationObserver(() => { cached = null; }).observe(document.body,
    { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "disabled", "class", "tabindex"] });
  document.addEventListener("keydown", (e) => {
    const dir = KEYS[e.key];
    if (!dir) return;
    const cur = document.activeElement;
    if (cur?.tagName === "INPUT" && !cur.readOnly && (dir === "left" || dir === "right")) return; // il cursore nel testo
    e.preventDefault();
    if (!cur || cur === document.body || cur === document.getElementById("app")) { focusFirst(); return; }
    const next = choose(cur, dir);
    if (!next) return;
    next.focus({ preventScroll: true });
    reveal(next);
  });
}
