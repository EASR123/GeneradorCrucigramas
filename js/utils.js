export const $ = id => document.getElementById(id);

export function on(id, ev, fn) {
  const el = $(id);
  if (el) el.addEventListener(ev, fn);
  else console.warn(`[crucigrama] Falta el elemento #${id}`);
}

export const clamp = (v, min, max, def) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export function normalizar(texto) {
  return texto
    .toUpperCase()
    .replace(/Ñ/g, '#')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/#/g, 'Ñ')
    .replace(/[^A-ZÑ]/g, '');
}

export function parseWords(raw, minLen, maxLen) {
  const seen = new Set();
  const out = [];
  let duplicadas = 0;
  let invalidas = 0;

  raw.split('\n').forEach(linea => {
    const idx = linea.indexOf(':');
    const p = idx >= 0 ? linea.slice(0, idx).trim() : linea.trim();
    const pista = idx >= 0 ? linea.slice(idx + 1).trim() : '';
    if (!p) return;
    const palabra = normalizar(p);
    if (!palabra) return;
    if (palabra.length < minLen || palabra.length > maxLen) { invalidas++; return; }
    if (seen.has(palabra)) { duplicadas++; return; }
    seen.add(palabra);
    out.push({ palabra, pista: pista || 'Palabra' });
  });

  out.sort((a, b) => b.palabra.length - a.palabra.length);
  return { words: out, stats: { total: out.length, duplicadas, invalidas } };
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ============================================================
   Perfil recomendado del banco

   Para llenar un tablero de rows×cols se necesitan aproximadamente:
   - 80% de las celdas abiertas como letras
   - ~0.42 palabras por celda abierta, repartidas por longitud
   Devuelve la comparación contra el banco actual.
============================================================ */
const LENGTH_WEIGHTS = new Map([
  [2, 0.02], [3, 0.22], [4, 0.22], [5, 0.18],
  [6, 0.12], [7, 0.09], [8, 0.06], [9, 0.04], [10, 0.02],
]);
const LONG_WEIGHT = 0.03; // 11+ letras

export function bankProfile(words, rows, cols, imageCells = 0) {
  const maxLen = Math.max(rows, cols);
  const open = Math.max(0, rows * cols - imageCells);
  const targetLetters = Math.round(open * 0.8);
  const targetWords = Math.round(open * 0.42);

  const have = new Map();
  for (const w of words) {
    have.set(w.palabra.length, (have.get(w.palabra.length) || 0) + 1);
  }

  const longCount = Math.max(0, maxLen - 10);
  let totalW = 0;
  for (const [len, w] of LENGTH_WEIGHTS) if (len <= maxLen) totalW += w;
  if (longCount > 0) totalW += LONG_WEIGHT;

  const byLength = [];
  for (let len = 2; len <= maxLen; len++) {
    let share = LENGTH_WEIGHTS.get(len) || 0;
    if (len >= 11 && longCount > 0) share = LONG_WEIGHT / longCount;
    if (!share || !totalW) continue;
    const need = Math.round((share / totalW) * targetWords);
    if (!need) continue;
    byLength.push({ len, need, have: have.get(len) || 0 });
  }

  return { open, targetLetters, targetWords, byLength, totalHave: words.length };
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}