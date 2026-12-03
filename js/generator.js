import { Board, Placement } from './board.js';
import { walk, canCross, collectSlots, freeLettersInSlot } from './geometry.js';

/* ============================================================
   Utilidades internas
============================================================ */

function placeWord(board, placements, used, wordData, row, col, dir) {
  for (const { row: r, col: c, ch } of walk(wordData.palabra, row, col, dir)) {
    board.set(r, c, ch);
  }
  const p = new Placement(wordData.palabra, row, col, dir, wordData.pista);
  placements.push(p);
  used.add(wordData.palabra);
  return p;
}

function unplaceLast(board, placements, used) {
  const p = placements.pop();
  if (!p) return;
  used.delete(p.word);
  for (const { row, col } of p.cells()) {
    const still = placements.some(q =>
      q.cells().some(c => c.row === row && c.col === col)
    );
    if (!still) board.set(row, col, '');
  }
}

function findCandidates(board, isBlock, placements, wordData) {
  const { palabra } = wordData;
  const candidates = [];
  const seen = new Set();

  for (const placed of placements) {
    for (let j = 0; j < palabra.length; j++) {
      for (let k = 0; k < placed.word.length; k++) {
        if (palabra[j] !== placed.word[k]) continue;

        const newDir = placed.dir === 0 ? 1 : 0;
        const crossRow = placed.dir === 0 ? placed.row : placed.row + k;
        const crossCol = placed.dir === 0 ? placed.col + k : placed.col;
        const newRow = newDir === 0 ? crossRow : crossRow - j;
        const newCol = newDir === 1 ? crossCol : crossCol - j;

        const key = `${newRow},${newCol},${newDir}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const crossings = canCross(board, isBlock, palabra, newRow, newCol, newDir);
        if (crossings > 0) {
          candidates.push({ row: newRow, col: newCol, dir: newDir, crossings });
        }
      }
    }
  }

  candidates.sort((a, b) => b.crossings - a.crossings);
  return candidates;
}

function findFreeCandidates(board, isBlock, rows, cols, wordData) {
  const { palabra } = wordData;
  const L = palabra.length;
  const candidates = [];

  for (let f = 0; f < rows; f++) {
    for (let c = 0; c <= cols - L; c++) {
      if (canCross(board, isBlock, palabra, f, c, 0) === 0) {
        candidates.push({ row: f, col: c, dir: 0, crossings: 0 });
      }
    }
  }
  for (let c = 0; c < cols; c++) {
    for (let f = 0; f <= rows - L; f++) {
      if (canCross(board, isBlock, palabra, f, c, 1) === 0) {
        candidates.push({ row: f, col: c, dir: 1, crossings: 0 });
      }
    }
  }

  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;
  candidates.sort((a, b) => {
    const da = Math.hypot(a.row - cy, a.col - cx);
    const db = Math.hypot(b.row - cy, b.col - cx);
    return da - db;
  });
  return candidates;
}

function boundingBox(placements) {
  if (!placements.length) return { h: 0, w: 0 };
  let minF = Infinity, maxF = -Infinity, minC = Infinity, maxC = -Infinity;
  for (const p of placements) {
    for (const { row, col } of p.cells()) {
      if (row < minF) minF = row;
      if (row > maxF) maxF = row;
      if (col < minC) minC = col;
      if (col > maxC) maxC = col;
    }
  }
  return { minF, maxF, minC, maxC, h: maxF - minF + 1, w: maxC - minC + 1 };
}

/* ============================================================
   Puntuación: cantidad de palabras manda, luego compacidad
============================================================ */
function scoreState(placements, priority, compact) {
  const n = placements.length;
  if (!n) return -Infinity;
  let crossings = 0;
  for (const p of placements) crossings += (p.crossings || 1);
  const bb = boundingBox(placements);
  const area = bb.h * bb.w;
  return n * 1_000_000 + n * priority * 100 + crossings * 100 - area * compact;
}

/* ============================================================
   Backtracking con poda por tiempo
============================================================ */
function backtrack(board, isBlock, words, rows, cols, opts) {
  const { priority, compact, maxNodes, deadline } = opts;
  const used = new Set();
  const placements = [];
  let best = { placements: [], used: new Set(), score: -Infinity };
  let nodes = 0;

  const maxLen = Math.max(rows, cols);
  const seed = words.find(w => w.palabra.length <= maxLen);
  if (!seed) return best;

  const cInicio = Math.floor((cols - seed.palabra.length) / 2);
  let fIni = 0;
  for (let f = 0; f < rows; f++) {
    let libre = true;
    for (let i = 0; i < seed.palabra.length; i++) {
      if (isBlock(f, cInicio + i)) { libre = false; break; }
    }
    if (libre) { fIni = f; break; }
  }
  placeWord(board, placements, used, seed, fIni, cInicio, 0);

  const remaining = words.filter(w => w.palabra !== seed.palabra);

  function dfs(index) {
    if (++nodes > maxNodes) return;
    if ((nodes & 63) === 0 && performance.now() > deadline) return;

    const s = scoreState(placements, priority, compact);
    if (s > best.score) {
      best = {
        placements: placements.map(p => p.clone()),
        used: new Set(used),
        score: s,
      };
    }

    if (index >= remaining.length) return;

    const wordData = remaining[index];
    if (used.has(wordData.palabra)) { dfs(index + 1); return; }

    let candidates = findCandidates(board, isBlock, placements, wordData);
    if (candidates.length === 0) {
      candidates = findFreeCandidates(board, isBlock, rows, cols, wordData).slice(0, 8);
    }
    if (candidates.length === 0) { dfs(index + 1); return; }

    for (const cand of candidates) {
      const p = placeWord(board, placements, used, wordData, cand.row, cand.col, cand.dir);
      p.crossings = cand.crossings;
      dfs(index + 1);
      unplaceLast(board, placements, used);
      if (nodes > maxNodes) return;
      if ((nodes & 63) === 0 && performance.now() > deadline) return;
    }
  }

  dfs(0);
  return best;
}

/* ============================================================
   fillSlots: rellena huecos con palabras reales
============================================================ */
function tryPlaceInSlot(board, isBlock, placements, used, slot, words) {
  for (const w of words) {
    if (used.has(w.palabra)) continue;
    if (w.palabra.length > slot.len) continue;

    for (let off = 0; off <= slot.len - w.palabra.length; off++) {
      const r0 = slot.dir === 0 ? slot.row : slot.row + off;
      const c0 = slot.dir === 0 ? slot.col + off : slot.col;

      let ok = true;
      let nuevas = 0;
      for (let i = 0; i < w.palabra.length; i++) {
        const r = slot.dir === 0 ? r0 : r0 + i;
        const c = slot.dir === 0 ? c0 + i : c0;
        if (!board.inBounds(r, c) || isBlock(r, c)) { ok = false; break; }
        const cur = board.get(r, c);
        if (cur) {
          if (cur !== w.palabra[i]) { ok = false; break; }
        } else {
          nuevas++;
        }
      }
      if (!ok || nuevas === 0) continue;

      if (slot.dir === 0) {
        if (board.get(r0, c0 - 1)) continue;
        if (board.get(r0, c0 + w.palabra.length)) continue;
      } else {
        if (board.get(r0 - 1, c0)) continue;
        if (board.get(r0 + w.palabra.length, c0)) continue;
      }

      placeWord(board, placements, used, w, r0, c0, slot.dir);
      return true;
    }
  }
  return false;
}

function fillSlots(board, isBlock, placements, used, words, rows, cols, maxLoops) {
  let progress = true;
  let guard = 0;
  while (progress && guard < maxLoops) {
    progress = false;
    guard++;
    const slots = collectSlots(board, isBlock, rows, cols);
    // Prioriza los slots más pequeños (más fáciles de llenar)
    slots.sort((a, b) => freeLettersInSlot(board, a) - freeLettersInSlot(board, b));
    for (const slot of slots) {
      if (tryPlaceInSlot(board, isBlock, placements, used, slot, words)) {
        progress = true;
        break;
      }
    }
  }
}

/* ============================================================
   API pública: generate
   SIN letras aleatorias. Solo palabras reales.
============================================================ */
export function generate(words, opts) {
  const {
    rows, cols, isBlock,
    maxAttempts = 400,
    maxFillLoops = 500,
    priority = 8,
    compact = 2,        // ← baja compacidad para meter más palabras
    onProgress,
    timeBudgetMs = 20000,
  } = opts;

  if (!words.length) return null;

  const deadline = performance.now() + timeBudgetMs;
  const maxNodes = 5000;

  let best = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (performance.now() > deadline && best) break;

    let order = [...words];
    if (attempt > 0) {
      const shift = attempt % order.length;
      order = order.slice(shift).concat(order.slice(0, shift));
      order.sort(() => Math.random() - 0.5);
      order.sort((a, b) => b.palabra.length - a.palabra.length);
      const seedWord = words[shift % words.length];
      order = order.filter(w => w.palabra !== seedWord.palabra);
      order.unshift(seedWord);
    }

    const board = new Board(rows, cols);
    const res = backtrack(board, isBlock, order, rows, cols, {
      priority, compact, maxNodes, deadline,
    });

    if (res.placements.length) {
      const boardFill = new Board(rows, cols);
      const usedFill = new Set();
      const placementsFill = [];
      for (const p of res.placements) {
        const np = placeWord(boardFill, placementsFill, usedFill,
          { palabra: p.word, pista: p.clue }, p.row, p.col, p.dir);
        np.crossings = p.crossings;
      }

      // Relleno con TODAS las palabras que quedaron
      fillSlots(boardFill, isBlock, placementsFill, usedFill, order, rows, cols, maxFillLoops);

      const s = scoreState(placementsFill, priority, compact);
      if (!best || s > best.score) {
        best = {
          board: boardFill.clone(),
          placements: placementsFill.map(p => p.clone()),
          noColocadas: words
            .filter(w => !usedFill.has(w.palabra))
            .map(w => w.palabra),
          score: s,
        };
      }
    }

    if (onProgress) {
      const elapsed = performance.now();
      const pct = Math.min(1, (elapsed - (deadline - timeBudgetMs)) / timeBudgetMs);
      onProgress(Math.max(0.05, Math.min(0.95, pct)));
    }
  }

  // Refinamiento final
  if (best) {
    const boardFill = new Board(rows, cols);
    const usedFill = new Set();
    const placementsFill = [];
    for (const p of best.placements) {
      const np = placeWord(boardFill, placementsFill, usedFill,
        { palabra: p.word, pista: p.clue }, p.row, p.col, p.dir);
      np.crossings = p.crossings;
    }
    fillSlots(boardFill, isBlock, placementsFill, usedFill, words, rows, cols, maxFillLoops * 2);

    const s = scoreState(placementsFill, priority, compact);
    if (s > best.score) {
      best = {
        board: boardFill.clone(),
        placements: placementsFill.map(p => p.clone()),
        noColocadas: words
          .filter(w => !usedFill.has(w.palabra))
          .map(w => w.palabra),
        score: s,
      };
    }
  }

  if (onProgress) onProgress(1);
  return best;
}

export function numberPlacements(result, cols) {
  if (!result) return result;
  const starts = [...new Set(result.placements.map(p => p.row * cols + p.col))]
    .sort((a, b) => a - b);
  const numbers = new Map(starts.map((k, i) => [k, i + 1]));
  result.placements.forEach(p => { p.number = numbers.get(p.row * cols + p.col); });
  return result;
}