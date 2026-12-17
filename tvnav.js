// Navigazione con le frecce del telecomando (solo nell'app Cineteca sul TV).
// Le frecce spostano sempre la selezione (anche dai menu a tendina, che si aprono con OK);
// solo nella casella di ricerca destra e sinistra muovono il cursore nel testo.

const AXES = {
  right: { lead: (r) => r.left, back: (r) => r.right, cross: ["top", "bottom"] },
  left: { lead: (r) => -r.right, back: (r) => -r.left, cross: ["top", "bottom"] },
  down: { lead: (r) => r.top, back: (r) => r.bottom, cross: ["left", "right"] },
  up: { lead: (r) => -r.bottom, back: (r) => -r.top, cross: ["left", "right"] },
};

// Indice del rettangolo più vicino a `from` nella direzione `dir`, oppure -1.
// Prima gli elementi allineati (che si sovrappongono di lato), il più vicino; solo se non ce ne sono,
// quelli in diagonale, contando tre volte lo scarto di lato.
export function pickNext(from, rects, dir) {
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
  return best;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, [tabindex="0"]';
const KEYS = { ArrowRight: "right", ArrowLeft: "left", ArrowDown: "down", ArrowUp: "up" };

function visible(el) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

export function focusFirst(root = document) {
  const main = root.querySelector("#app");
  const first = [...(main || root).querySelectorAll(FOCUSABLE)].find(visible);
  first?.focus();
  return first;
}

export function setupTvNav() {
  document.addEventListener("keydown", (e) => {
    const dir = KEYS[e.key];
    if (!dir) return;
    const cur = document.activeElement;
    if (cur?.tagName === "INPUT" && (dir === "left" || dir === "right")) return; // il cursore nel testo
    e.preventDefault();
    if (!cur || cur === document.body) { focusFirst(); return; }
    const els = [...document.querySelectorAll(FOCUSABLE)].filter(visible);
    // rettangoli in coordinate di pagina, così conta anche ciò che è fuori dallo schermo
    const rects = els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left + scrollX, right: r.right + scrollX, top: r.top + scrollY, bottom: r.bottom + scrollY };
    });
    const i = pickNext(rects[els.indexOf(cur)] || rects[0], rects, dir);
    if (i < 0) return;
    els[i].focus({ preventScroll: true });
    els[i].scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
  });
}
