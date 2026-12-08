export function walk(word, row, col, dir) {
  return [...word].map((ch, i) => ({
    row: dir === 0 ? row : row + i,
    col: dir === 0 ? col + i : col,
    ch,
  }));
}

export function canCross(board, isBlock, word, row, col, dir) {
  const cells = walk(word, row, col, dir);

  for (const { row: r, col: c } of cells) {
    if (!board.inBounds(r, c) || isBlock(r, c)) return -1;
  }

  let crossings = 0;
  for (const { row: r, col: c, ch } of cells) {
    const current = board.get(r, c);
    if (current) {
      if (current !== ch) return -1;
      crossings++;
    } else {
      if (dir === 0) {
        if (board.get(r - 1, c) || board.get(r + 1, c)) return -1;
      } else {
        if (board.get(r, c - 1) || board.get(r, c + 1)) return -1;
      }
    }
  }

  const first = cells[0];
  const last = cells[cells.length - 1];
  if (dir === 0) {
    if (board.get(first.row, first.col - 1)) return -1;
    if (board.get(last.row, last.col + 1)) return -1;
  } else {
    if (board.get(first.row - 1, first.col)) return -1;
    if (board.get(last.row + 1, last.col)) return -1;
  }

  return crossings;
}

export function collectSlots(board, isBlock, rows, cols) {
  const slots = [];

  for (let f = 0; f < rows; f++) {
    let c = 0;
    while (c < cols) {
      if (isBlock(f, c) || board.get(f, c)) { c++; continue; }
      const ini = c;
      while (c < cols && !isBlock(f, c) && !board.get(f, c)) c++;
      const len = c - ini;
      if (len >= 2) slots.push({ row: f, col: ini, len, dir: 0 });
    }
  }
  for (let c = 0; c < cols; c++) {
    let f = 0;
    while (f < rows) {
      if (isBlock(f, c) || board.get(f, c)) { f++; continue; }
      const ini = f;
      while (f < rows && !isBlock(f, c) && !board.get(f, c)) f++;
      const len = f - ini;
      if (len >= 2) slots.push({ row: ini, col: c, len, dir: 1 });
    }
  }
  return slots;
}

/* Tramos abiertos (sin bloque) con al menos una celda vacía.
   A diferencia de collectSlots, incluye tramos parcialmente llenos,
   que son justamente los que hay que completar. */
export function collectOpenRuns(board, isBlock) {
  const runs = [];

  for (let f = 0; f < board.rows; f++) {
    let c = 0;
    while (c < board.cols) {
      if (isBlock(f, c)) { c++; continue; }
      const ini = c;
      let empties = 0;
      while (c < board.cols && !isBlock(f, c)) {
        if (!board.get(f, c)) empties++;
        c++;
      }
      if (c - ini >= 2 && empties > 0) {
        runs.push({ row: f, col: ini, len: c - ini, dir: 0, empties });
      }
    }
  }

  for (let c = 0; c < board.cols; c++) {
    let f = 0;
    while (f < board.rows) {
      if (isBlock(f, c)) { f++; continue; }
      const ini = f;
      let empties = 0;
      while (f < board.rows && !isBlock(f, c)) {
        if (!board.get(f, c)) empties++;
        f++;
      }
      if (f - ini >= 2 && empties > 0) {
        runs.push({ row: ini, col: c, len: f - ini, dir: 1, empties });
      }
    }
  }

  return runs;
}

export function freeLettersInSlot(board, slot) {
  let free = 0;
  for (let i = 0; i < slot.len; i++) {
    const r = slot.dir === 0 ? slot.row : slot.row + i;
    const c = slot.dir === 0 ? slot.col + i : slot.col;
    if (!board.get(r, c)) free++;
  }
  return free;
}