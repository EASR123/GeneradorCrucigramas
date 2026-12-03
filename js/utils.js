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

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}