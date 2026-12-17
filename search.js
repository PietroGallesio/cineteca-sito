// Ricerca elastica nel catalogo: tutto nel browser, nessuna libreria.
// Tollera accenti, articoli iniziali, numeri romani, parole parziali, errori di battitura
// e ordine diverso delle parole; cerca in titoli, crediti e parole chiave.

const ARTICLES = new Set(["il", "lo", "la", "i", "gli", "le", "l", "un", "uno", "una",
  "the", "a", "an", "les", "el", "los", "las", "der", "die", "das"]);
const ROMAN = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10" };

// Stesse regole di normalize_title (Python) + numeri romani II–X → arabi.
export function normalize(s, roman = true) {
  let t = String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  t = t.replace(/&/g, " e ").replace(/[^a-z0-9]+/g, " ").trim();
  let words = t ? t.split(" ") : [];
  if (words.length > 1 && ARTICLES.has(words[0])) words = words.slice(1);
  return roman ? words.map((w) => ROMAN[w] || w).join(" ") : words.join(" ");
}

// [campo, peso, etichetta del motivo (null = "titolo")]
const FIELDS = [
  ["title", 10, null], ["original_title", 10, "titolo originale"], ["alt_titles", 10, "titolo alternativo"],
  ["directors", 6, "regia"], ["creators", 6, "creata da"], ["cast", 4, "con"],
  ["writers", 3, "sceneggiatura"], ["photography", 3, "fotografia"], ["music", 3, "musiche"],
  ["year", 2, "anno"], ["genres", 1, "genere"], ["keywords", 1, "tema"],
];

function trigrams(w) {
  const s = `  ${w} `;
  const out = new Set();
  for (let i = 0; i < s.length - 2; i++) out.add(s.slice(i, i + 3));
  return out;
}

function tokenInfo(w) { return { w, tri: w.length >= 3 && !/\d/.test(w) ? trigrams(w) : null }; }

export function buildIndex(titles) {
  const entries = titles.map((t) => {
    const seen = new Set();
    const values = [];
    for (const [field, weight, label] of FIELDS) {
      let raw = t[field];
      if (raw == null) continue;
      if (!Array.isArray(raw)) raw = [raw];
      for (const text of raw) {
        const norm = normalize(text);
        if (!norm) continue;
        if (weight === 10 && seen.has(norm)) continue; // titolo originale uguale all'italiano
        if (weight === 10) seen.add(norm);
        values.push({ weight, label, text: String(text), norm, isTitle: weight === 10,
          toks: norm.split(" ").map(tokenInfo) });
      }
    }
    return { id: t.id, rank: t.score || 0, sortTitle: normalize(t.title), values };
  });
  return { entries };
}

// Distanza di modifica con trasposizioni; si ferma appena supera max.
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}

function dice(a, b) {
  let common = 0;
  for (const g of a) if (b.has(g)) common++;
  return (2 * common) / (a.size + b.size);
}

// Qualità della corrispondenza di un token della ricerca con un token dell'indice:
// 1 esatta, 0.8 prefisso, fino a 0.6 somiglianza (errori di battitura).
function quality(q, t, allowPrefix) {
  if (q.w === t.w) return 1;
  if (allowPrefix && t.w.startsWith(q.w)) return 0.8;
  // "vi" mentre si scrive può essere l'inizio di "vita", non solo il numero romano 6
  if (allowPrefix && q.typed && t.w.startsWith(q.typed)) return 0.8;
  if (!q.tri || !t.tri || Math.abs(q.w.length - t.w.length) > 2) return 0;
  const max = q.w.length <= 5 ? 1 : 2;
  if (editDistance(q.w, t.w, max) <= max) return 0.6;
  const sim = dice(q.tri, t.tri);
  return sim >= 0.45 ? 0.6 * sim : 0;
}

function reasonOf(v) { return v.label ? `${v.label}: ${v.text}` : "titolo"; }

export function search(index, query, limit = 50) {
  const phrase = normalize(query);
  if (!phrase) return [];
  const qs = phrase.split(" ").map(tokenInfo);
  const typed = normalize(query, false).split(" ").pop();
  const last = qs[qs.length - 1];
  if (typed && typed !== last.w) last.typed = typed;
  const results = [];
  for (const e of index.entries) {
    let total = 0;
    let bestVal = null, bestValScore = 0;
    let missed = false;
    const perValue = new Map();
    for (let i = 0; i < qs.length && !missed; i++) {
      const q = qs[i];
      // Prefisso: parole di almeno 2 lettere, o l'ultima parola che si sta ancora scrivendo.
      const allowPrefix = q.w.length >= 2 || i === qs.length - 1;
      let best = 0, bestV = null;
      for (const v of e.values) {
        let qual = 0;
        for (const t of v.toks) {
          const x = quality(q, t, allowPrefix);
          if (x > qual) qual = x;
          if (qual === 1) break;
        }
        if (!qual) continue;
        perValue.set(v, (perValue.get(v) || 0) + qual * v.weight);
        if (qual * v.weight > best) { best = qual * v.weight; bestV = v; }
      }
      if (!bestV) missed = true;
      total += best;
    }
    if (missed) continue;
    for (const [v, s] of perValue) if (s > bestValScore) { bestValScore = s; bestVal = v; }
    let score = total / qs.length;
    for (const v of e.values) {
      if (!v.isTitle) continue;
      if (v.norm === phrase) { score += 8; break; }
      if (v.norm.startsWith(phrase)) score += 4;
    }
    results.push({ id: e.id, score, reason: reasonOf(bestVal), rank: e.rank, sortTitle: e.sortTitle });
  }
  results.sort((a, b) => b.score - a.score || b.rank - a.rank || a.sortTitle.localeCompare(b.sortTitle));
  return results.slice(0, limit).map(({ id, score, reason }) => ({ id, score: Math.round(score * 10) / 10, reason }));
}
