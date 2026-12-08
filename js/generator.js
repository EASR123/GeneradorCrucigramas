import { Board, Placement } from './board.js';
import { walk, canCross, collectOpenRuns } from './geometry.js';

/* ============================================================
   Utilidades internas
============================================================ */

function placeWord(board, placements, used, wordData, row, col, dir) {
  for (const { row: r, col: c, ch } of walk(wordData.palabra, row, col, dir)) {
    board.set(r, c, ch);
  }
  const p = new Placement(wordData.palabra, row, col, dir, wordData.pista);
  p.imageId = wordData.imageId || null;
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

/* Empieza una palabra justo a la derecha o debajo de su imagen */
function findImageCandidates(board, isBlock, wordData) {
  const { palabra, image } = wordData;
  if (!image) return [];

  const anchors = [];
  for (let r = image.row; r < image.row + image.hCells; r++) {
    anchors.push({ row: r, col: image.col + image.wCells, dir: 0 });
  }
  for (let c = image.col; c < image.col + image.wCells; c++) {
    anchors.push({ row: image.row + image.hCells, col: c, dir: 1 });
  }

  const out = [];
  const seen = new Set();
  for (const a of anchors) {
    const key = `${a.row},${a.col},${a.dir}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const crossings = canCross(board, isBlock, palabra, a.row, a.col, a.dir);
    if (crossings >= 0) out.push({ ...a, crossings });
  }
  out.sort((a, b) => b.crossings - a.crossings);
  return out;
}

function findCandidates(board, isBlock, placements, wordData) {
  const candidates = [];
  const seen = new Set();

  if (wordData.imageId) {
    for (const a of findImageCandidates(board, isBlock, wordData)) {
      const key = `${a.row},${a.col},${a.dir}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(a);
    }
    // Si no cabe junto a la imagen, se permite en cualquier otro lugar
    // (la palabra sigue siendo única en el crucigrama).
    if (candidates.length) return candidates;
  }

  const { palabra } = wordData;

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
   Puntuación: primero cobertura (tablero completo), luego palabras
============================================================ */
function scoreState(board, placements, priority, compact) {
  const n = placements.length;
  if (!n) return -Infinity;
  let crossings = 0;
  for (const p of placements) crossings += (p.crossings || 1);
  const bb = boundingBox(placements);
  const area = bb.h * bb.w;
  const filled = board ? board.countFilled() : 0;
  return filled * 100_000 + n * 1_000 + n * priority * 10 + crossings * 10 - area * compact;
}

/* ============================================================
   Backtracking con poda por tiempo
============================================================ */
function findFreeStart(isBlock, rows, cols, len, dir) {
  if (dir === 0) {
    if (len > cols) return null;
    const cInicio = Math.floor((cols - len) / 2);
    for (let f = 0; f < rows; f++) {
      let libre = true;
      for (let i = 0; i < len; i++) if (isBlock(f, cInicio + i)) { libre = false; break; }
      if (libre) return { row: f, col: cInicio };
    }
  } else {
    if (len > rows) return null;
    const fInicio = Math.floor((rows - len) / 2);
    for (let c = 0; c < cols; c++) {
      let libre = true;
      for (let i = 0; i < len; i++) if (isBlock(fInicio + i, c)) { libre = false; break; }
      if (libre) return { row: fInicio, col: c };
    }
  }
  return null;
}

function backtrack(board, isBlock, words, rows, cols, opts) {
  const { priority, compact, maxNodes, deadline } = opts;
  const used = new Set(opts.initialUsed || []);
  const placements = (opts.initialPlacements || []).map(p => p.clone());
  let best = { placements: [], used: new Set(), score: -Infinity };
  let nodes = 0;

  if (!placements.length) {
    // Semilla: primero intenta una palabra de imagen junto a su imagen
    let seeded = false;
    for (const w of words) {
      if (!w.imageId) continue;
      const anchors = findImageCandidates(board, isBlock, w);
      if (anchors.length) {
        placeWord(board, placements, used, w, anchors[0].row, anchors[0].col, anchors[0].dir);
        seeded = true;
        break;
      }
    }

    if (!seeded) {
      let seed = words.find(w => !w.imageId && w.palabra.length <= cols);
      let dir = 0;
      if (!seed) {
        seed = words.find(w => !w.imageId && w.palabra.length <= rows);
        dir = 1;
      }
      if (!seed) return best;
      const start = findFreeStart(isBlock, rows, cols, seed.palabra.length, dir);
      if (!start) return best;
      placeWord(board, placements, used, seed, start.row, start.col, dir);
    }
  }

  const remaining = words.filter(w => !used.has(w.palabra));

  function dfs(index) {
    if (++nodes > maxNodes) return;
    if ((nodes & 63) === 0 && performance.now() > deadline) return;

    const s = scoreState(board, placements, priority, compact);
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
   Llenado por backtracking: busca combinaciones para completar
   todos los huecos usando SOLO palabras del banco
============================================================ */

function fillScore(board, isBlock, placements) {
  let filled = 0;
  let holes = 0;
  for (let f = 0; f < board.rows; f++) {
    for (let c = 0; c < board.cols; c++) {
      if (isBlock(f, c)) continue;
      if (board.get(f, c)) { filled++; continue; }
      const h = board.get(f, c - 1) && board.get(f, c + 1);
      const v = board.get(f - 1, c) && board.get(f + 1, c);
      if (h || v) holes++;
    }
  }
  return filled * 10 - holes * 25 + placements.length * 20;
}

function optionsForRun(board, isBlock, used, words, run) {
  const opts = [];
  for (const w of words) {
    if (w.imageId) continue; // las palabras de imagen solo van junto a su imagen
    const L = w.palabra.length;
    if (used.has(w.palabra) || L > run.len) continue;

    for (let off = 0; off <= run.len - L; off++) {
      const r0 = run.dir === 0 ? run.row : run.row + off;
      const c0 = run.dir === 0 ? run.col + off : run.col;

      let ok = true;
      let nuevas = 0;
      for (let i = 0; i < L; i++) {
        const r = run.dir === 0 ? r0 : r0 + i;
        const c = run.dir === 0 ? c0 + i : c0;
        if (!board.inBounds(r, c) || isBlock(r, c)) { ok = false; break; }
        const cur = board.get(r, c);
        if (cur) {
          if (cur !== w.palabra[i]) { ok = false; break; }
        } else {
          nuevas++;
          if (run.dir === 0) {
            if (board.get(r - 1, c) || board.get(r + 1, c)) { ok = false; break; }
          } else {
            if (board.get(r, c - 1) || board.get(r, c + 1)) { ok = false; break; }
          }
        }
      }
      if (!ok || nuevas === 0) continue;

      if (run.dir === 0) {
        if (board.get(r0, c0 - 1)) continue;
        if (board.get(r0, c0 + L)) continue;
      } else {
        if (board.get(r0 - 1, c0)) continue;
        if (board.get(r0 + L, c0)) continue;
      }

      opts.push({ w, row: r0, col: c0, dir: run.dir, nuevas });
    }
  }

  opts.sort((a, b) => b.nuevas - a.nuevas || b.w.palabra.length - a.w.palabra.length);
  return opts.slice(0, 24);
}

export function fillSlots(board, isBlock, placements, used, words, opts = {}) {
  const maxNodes = opts.maxNodes ?? 6000;
  const deadline = opts.deadline ?? Infinity;

  let nodes = 0;
  let bestScore = fillScore(board, isBlock, placements);
  let best = null;

  function snapshot() {
    return {
      letters: board.letters.map(r => [...r]),
      placements: placements.map(p => p.clone()),
      used: new Set(used),
    };
  }
  function restore(s) {
    board.letters = s.letters.map(r => [...r]);
    placements.length = 0;
    placements.push(...s.placements);
    used.clear();
    for (const w of s.used) used.add(w);
  }

  function dfs() {
    nodes++;
    if (nodes > maxNodes) return false;
    if ((nodes & 31) === 0 && performance.now() > deadline) return false;

    const s = fillScore(board, isBlock, placements);
    if (s > bestScore) {
      bestScore = s;
      best = snapshot();
    }

    // Runs ordenados por los más restringidos (menos huecos)
    const runs = collectOpenRuns(board, isBlock)
      .sort((a, b) => a.empties - b.empties);
    if (!runs.length) return true; // no quedan huecos

    let chosenOpts = null;
    let skipped = 0;
    for (let i = 0; i < runs.length && i < 8 + skipped; i++) {
      const o = optionsForRun(board, isBlock, used, words, runs[i]);
      if (o.length === 0) { skipped++; continue; } // se deja como bloque negro
      if (!chosenOpts || o.length < chosenOpts.length) chosenOpts = o;
      if (chosenOpts.length === 1) break;
    }
    if (!chosenOpts) return false;

    for (const opt of chosenOpts) {
      placeWord(board, placements, used, opt.w, opt.row, opt.col, opt.dir);
      dfs();
      unplaceLast(board, placements, used);
      if (nodes > maxNodes) return false;
      if ((nodes & 31) === 0 && performance.now() > deadline) return false;
    }
    return false;
  }

  dfs();
  if (best) restore(best);
  return bestScore;
}

/* Barrido voraz: coloca las palabras del banco que aún quepan cruzando
   en cualquier posición libre, sin repetir. */
function greedyPlaceRemaining(board, isBlock, placements, used, words, rows, cols) {
  let added = 0;
  const order = words.filter(w => !w.imageId);
  for (let k = order.length - 1; k > 0; k--) {
    const j = Math.floor(Math.random() * (k + 1));
    [order[k], order[j]] = [order[j], order[k]];
  }
  for (const w of order) {
    if (used.has(w.palabra)) continue;
    let placed = false;
    for (let f = 0; f < rows && !placed; f++) {
      for (let c = 0; c < cols && !placed; c++) {
        for (const dir of [0, 1]) {
          const crossings = canCross(board, isBlock, w.palabra, f, c, dir);
          // al menos un cruce y al menos una letra nueva (evita solapar la palabra entera)
          if (crossings > 0 && crossings < w.palabra.length) {
            const p = placeWord(board, placements, used, w, f, c, dir);
            p.crossings = crossings;
            placed = true;
            added++;
            break;
          }
        }
      }
    }
  }
  return added;
}

/* Relleno denso: coloca palabras del baúl en cualquier posición que cruce,
   puntuando que las pilas de letras que se forman sean palabras (o prefijos)
   del baúl. Se usa cuando no alcanza con el llenado estricto. */
function fillLoose(board, isBlock, placements, used, words, rows, cols) {
  const bankAll = words.filter(w => !w.imageId);
  const bankSet = new Set(bankAll.map(w => w.palabra));
  const isPrefix = s => bankAll.some(w => w.palabra.startsWith(s));

  function runAt(f, c, df, dc) {
    let r = f, cc = c;
    while (board.get(r - df, cc - dc)) { r -= df; cc -= dc; }
    let s = '';
    while (board.get(r, cc)) { s += board.get(r, cc); r += df; cc += dc; }
    const completo = !(r >= 0 && r < rows && cc >= 0 && cc < cols && !board.get(r, cc));
    return { s, completo };
  }

  function evaluate(wordData, row, col, dir) {
    const word = wordData.palabra;
    const cells = walk(word, row, col, dir);
    for (const { row: r, col: c } of cells) {
      if (r < 0 || r >= rows || c < 0 || c >= cols || isBlock(r, c)) return null;
    }
    let cruces = 0, nuevas = 0;
    const temp = [];
    for (const { row: r, col: c, ch } of cells) {
      const cur = board.get(r, c);
      if (cur) { if (cur !== ch) return null; cruces++; }
      else { nuevas++; temp.push({ r, c, ch }); }
    }
    if (nuevas === 0 || cruces === 0) return null;

    for (const { r, c, ch } of temp) board.set(r, c, ch);
    let malas = 0, buenas = 0;
    for (const { r, c } of temp) {
      const [df, dc] = dir === 0 ? [1, 0] : [0, 1];
      const { s, completo } = runAt(r, c, df, dc);
      if (s.length <= 1) continue;
      if (completo) { if (bankSet.has(s)) buenas++; else malas += 2; }
      else { if (isPrefix(s)) buenas++; else malas++; }
    }
    for (const { r, c } of temp) board.set(r, c, '');

    return { cruces, nuevas, score: buenas * 6 - malas * 8 + cruces * 4 + nuevas * 3 };
  }

  let placed = 0;
  while (true) {
    let best = null;
    for (const w of bankAll) {
      if (used.has(w.palabra)) continue;
      for (let f = 0; f < rows; f++) {
        for (let c = 0; c < cols; c++) {
          for (const dir of [0, 1]) {
            const ev = evaluate(w, f, c, dir);
            if (!ev) continue;
            if (!best || ev.score > best.score) {
              best = { w, f, c, dir, score: ev.score, cruces: ev.cruces };
            }
          }
        }
      }
    }
    if (!best) break;
    const p = placeWord(board, placements, used, best.w, best.f, best.c, best.dir);
    p.crossings = best.cruces;
    placed++;
  }

  // Segunda pasada: cualquier palabra restante que quepa, sin puntuar
  let progress = true;
  while (progress) {
    progress = false;
    for (const w of bankAll) {
      if (used.has(w.palabra)) continue;
      let done = false;
      for (let f = 0; f < rows && !done; f++) {
        for (let c = 0; c < cols && !done; c++) {
          for (const dir of [0, 1]) {
            const ev = evaluate(w, f, c, dir);
            if (!ev) continue;
            const p = placeWord(board, placements, used, w, f, c, dir);
            p.crossings = ev.cruces;
            placed++;
            progress = true;
            done = true;
            break;
          }
        }
      }
    }
  }

  return placed;
}

/* Empaqueta el tablero desde cero (varios reinicios): coloca las palabras
   fijadas/ancladas y luego crece con las demás palabras del baúl. */
function packBest(allWords, imgBase, isBlock, rows, cols, deadline, restarts = 8) {
  let best = null;
  const pool = allWords.filter(w => !w.imageId);

  for (let t = 0; t < restarts; t++) {
    if (t > 0 && performance.now() > deadline) break;

    const board = new Board(rows, cols);
    const placements = [];
    const used = new Set();

    // Alterna el orden: a veces la imagen primero, a veces una semilla normal
    const imagenPrimero = t % 2 === 0;

    const colocarImagenes = () => {
      for (const iw of imgBase) {
        if (used.has(iw.palabra)) continue;
        const anchors = findImageCandidates(board, isBlock, iw);
        if (anchors.length) {
          const a = anchors[Math.min(t % Math.max(1, anchors.length), anchors.length - 1)];
          placeWord(board, placements, used, iw, a.row, a.col, a.dir);
        }
      }
    };

    if (imagenPrimero) {
      // 1) palabras fijadas manualmente
      for (const iw of imgBase) {
        if (!iw.forced) continue;
        const { row, col, dir } = iw.forced;
        if (canCross(board, isBlock, iw.palabra, row, col, dir) < 0) continue;
        placeWord(board, placements, used, iw, row, col, dir);
      }
      // 2) palabras de imagen ancladas junto a su imagen si hay espacio
      colocarImagenes();
    }

    // 3) semilla si el tablero sigue vacío
    if (!placements.length && pool.length) {
      for (let k = 0; k < 16; k++) {
        const w = pool[Math.floor(Math.random() * pool.length)];
        const dir = Math.random() < 0.5 ? 0 : 1;
        const maxR = dir === 0 ? rows - 1 : rows - w.palabra.length;
        const maxC = dir === 0 ? cols - w.palabra.length : cols - 1;
        if (maxR < 0 || maxC < 0) continue;
        const r = Math.floor(Math.random() * (maxR + 1));
        const c = Math.floor(Math.random() * (maxC + 1));
        let ok = true;
        for (let i = 0; i < w.palabra.length; i++) {
          const rr = dir === 0 ? r : r + i;
          const cc = dir === 0 ? c + i : c;
          if (isBlock(rr, cc)) { ok = false; break; }
        }
        if (ok) { placeWord(board, placements, used, w, r, c, dir); break; }
      }
    }

    if (!imagenPrimero) {
      for (const iw of imgBase) {
        if (!iw.forced) continue;
        const { row, col, dir } = iw.forced;
        if (used.has(iw.palabra)) continue;
        if (canCross(board, isBlock, iw.palabra, row, col, dir) < 0) continue;
        placeWord(board, placements, used, iw, row, col, dir);
      }
      colocarImagenes();
    }

    // 4) crecer con el resto del baúl
    fillLoose(board, isBlock, placements, used, allWords, rows, cols);

    const filled = board.countFilled();
    const imgPlaced = placements.filter(p => p.imageId).length;
    const total = filled * 10
      + (imgBase.length ? (imgPlaced === imgBase.length ? 1e9 : imgPlaced * 1e8) : 0);

    if (!best || total > best.total) {
      best = { board, placements, used: new Set(used), filled, total };
    }
  }
  return best;
}
/* ============================================================
   API pública: generate
   SIN letras aleatorias. Solo palabras reales del banco.
============================================================ */
export function generate(words, opts) {
  const {
    rows, cols, isBlock,
    maxAttempts = 400,
    maxFillLoops = 500,
    priority = 8,
    compact = 2,
    onProgress,
    timeBudgetMs = 20000,
    imageWords = [],
    denseFill = true,
  } = opts;

  // Palabras de imagen: únicas por palabra
  const seenImg = new Set();
  const imgWords = [];
  for (const iw of imageWords) {
    if (!iw || !iw.palabra || seenImg.has(iw.palabra)) continue;
    seenImg.add(iw.palabra);
    imgWords.push(iw);
  }

  const pool = words.filter(w => !seenImg.has(w.palabra));
  if (!pool.length && !imgWords.length) return null;

  const imgBase = imgWords.map(iw => ({
    palabra: iw.palabra,
    pista: iw.pista || 'Imagen',
    imageId: iw.imageId,
    image: iw.image,
    forced: iw.forced || null,
  }));
  const allBase = [...imgBase, ...pool];
  const totalImgs = imgBase.length;

  const deadline = performance.now() + timeBudgetMs * (denseFill ? 0.55 : 1);
  const maxNodes = 5000;
  const fillNodes = Math.min(3000, Math.max(800, maxFillLoops * 3));

  let best = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (performance.now() > deadline && best) break;

    let order = [...pool];
    if (attempt > 0 && pool.length) {
      const shift = attempt % pool.length;
      order = order.slice(shift).concat(order.slice(0, shift));
      order.sort(() => Math.random() - 0.5);
      order.sort((a, b) => b.palabra.length - a.palabra.length);
      const seedWord = pool[shift % pool.length];
      order = order.filter(w => w.palabra !== seedWord.palabra);
      order.unshift(seedWord);
    }
    order = [...imgBase, ...order];

    const board = new Board(rows, cols);

    // Palabras fijadas manualmente por el usuario: se respetan al inicio
    const forcedPlacements = [];
    const forcedUsed = new Set();
    for (const iw of imgBase) {
      if (!iw.forced) continue;
      const { row, col, dir } = iw.forced;
      if (canCross(board, isBlock, iw.palabra, row, col, dir) < 0) continue;
      const p = placeWord(board, forcedPlacements, forcedUsed, iw, row, col, dir);
      p.crossings = 1;
    }

    const res = backtrack(board, isBlock, order, rows, cols, {
      priority, compact, maxNodes, deadline,
      initialPlacements: forcedPlacements,
      initialUsed: forcedUsed,
    });

    if (res.placements.length) {
      const boardFill = new Board(rows, cols);
      const usedFill = new Set();
      const placementsFill = [];
      for (const p of res.placements) {
        const wd = { palabra: p.word, pista: p.clue, imageId: p.imageId };
        const np = placeWord(boardFill, placementsFill, usedFill, wd, p.row, p.col, p.dir);
        np.crossings = p.crossings;
      }

      // Llenado con backtracking usando TODAS las palabras disponibles
      fillSlots(boardFill, isBlock, placementsFill, usedFill, order, {
        maxNodes: fillNodes,
        deadline,
      });

      const s = scoreState(boardFill, placementsFill, priority, compact);
      const imgPlaced = placementsFill.filter(p => p.imageId).length;
      const total = s + (totalImgs
        ? (imgPlaced === totalImgs ? 1e9 : imgPlaced * 1e8)
        : 0);

      if (!best || total > best.total) {
        best = {
          board: boardFill.clone(),
          placements: placementsFill.map(p => p.clone()),
          noColocadas: [
            ...imgBase.filter(iw => !usedFill.has(iw.palabra)).map(iw => `${iw.palabra} (imagen)`),
            ...words.filter(w => !usedFill.has(w.palabra) && !seenImg.has(w.palabra)).map(w => w.palabra),
          ],
          score: s,
          total,
        };
      }
    }

    if (onProgress) {
      const elapsed = performance.now();
      const pct = Math.min(1, (elapsed - (deadline - timeBudgetMs)) / timeBudgetMs);
      onProgress(Math.max(0.05, Math.min(0.95, pct)));
    }
  }

  // Refinamiento final: varias pasadas de llenado sobre el mejor tablero.
  // Cada pasada usa un orden distinto de palabras y termina con un barrido
  // voraz, para aprovechar todas las palabras del baúl que quepan.
  if (best) {
    const passes = 4;
    const endTime = performance.now() + (denseFill ? 1500 : Math.min(6000, timeBudgetMs / 3));
    let refined = null;

    for (let t = 0; t < passes && performance.now() < endTime; t++) {
      const boardFill = new Board(rows, cols);
      const usedFill = new Set();
      const placementsFill = [];
      for (const p of best.placements) {
        const wd = { palabra: p.word, pista: p.clue, imageId: p.imageId };
        const np = placeWord(boardFill, placementsFill, usedFill, wd, p.row, p.col, p.dir);
        np.crossings = p.crossings;
      }

      let wordOrder = allBase;
      if (t > 0) {
        wordOrder = [...allBase];
        for (let k = wordOrder.length - 1; k > 0; k--) {
          const j = Math.floor(Math.random() * (k + 1));
          [wordOrder[k], wordOrder[j]] = [wordOrder[j], wordOrder[k]];
        }
      }

      fillSlots(boardFill, isBlock, placementsFill, usedFill, wordOrder, {
        maxNodes: 15000,
        deadline: endTime,
      });
      greedyPlaceRemaining(boardFill, isBlock, placementsFill, usedFill, allBase, rows, cols);

      const s = scoreState(boardFill, placementsFill, priority, compact);
      if (!refined || s > refined.score) {
        refined = {
          board: boardFill.clone(),
          placements: placementsFill.map(p => p.clone()),
          used: new Set(usedFill),
          score: s,
        };
      }
    }

    if (refined && refined.score > best.score) {
      best = {
        board: refined.board,
        placements: refined.placements,
        noColocadas: [
          ...imgBase.filter(iw => !refined.used.has(iw.palabra)).map(iw => `${iw.palabra} (imagen)`),
          ...words.filter(w => !refined.used.has(w.palabra) && !seenImg.has(w.palabra)).map(w => w.palabra),
        ],
        score: refined.score,
        total: best.total,
      };
    }
  }

  // Relleno denso opcional: empaqueta el resto del tablero con palabras
  // del baúl que aún no se usaron (sin repetirlas).
  if (best && denseFill) {
    const boardFill = new Board(rows, cols);
    const usedFill = new Set();
    const placementsFill = [];
    for (const p of best.placements) {
      const wd = { palabra: p.word, pista: p.clue, imageId: p.imageId };
      const np = placeWord(boardFill, placementsFill, usedFill, wd, p.row, p.col, p.dir);
      np.crossings = p.crossings;
    }
    const added = fillLoose(boardFill, isBlock, placementsFill, usedFill, allBase, rows, cols);
    if (added > 0) {
      best = {
        board: boardFill.clone(),
        placements: placementsFill.map(p => p.clone()),
        noColocadas: [
          ...imgBase.filter(iw => !usedFill.has(iw.palabra)).map(iw => `${iw.palabra} (imagen)`),
          ...words.filter(w => !usedFill.has(w.palabra) && !seenImg.has(w.palabra)).map(w => w.palabra),
        ],
        score: scoreState(boardFill, placementsFill, priority, compact),
        total: best.total,
      };
    }
  }

  // Empaquetado denso: construye el tablero desde cero maximizando el llenado
  // con varios reinicios (respeta imágenes y palabras fijadas).
  if (denseFill) {
    const packed = packBest(
      allBase, imgBase, isBlock, rows, cols,
      performance.now() + Math.min(6000, timeBudgetMs / 3),
      16
    );
    if (packed) {
      const s = scoreState(packed.board, packed.placements, priority, compact);
      const imgPlaced = packed.placements.filter(p => p.imageId).length;
      const total = s + (totalImgs
        ? (imgPlaced === totalImgs ? 1e9 : imgPlaced * 1e8)
        : 0);
      if (!best || total > best.total) {
        best = {
          board: packed.board,
          placements: packed.placements,
          noColocadas: [
            ...imgBase.filter(iw => !packed.used.has(iw.palabra)).map(iw => `${iw.palabra} (imagen)`),
            ...words.filter(w => !packed.used.has(w.palabra) && !seenImg.has(w.palabra)).map(w => w.palabra),
          ],
          score: s,
          total,
        };
      }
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
