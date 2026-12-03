export const CONFIG = {
  MIN_ROWS: 8,
  MAX_ROWS: 40,          // ← más filas posibles
  MIN_COLS: 8,
  MAX_COLS: 40,          // ← más columnas posibles
  DEFAULT_ROWS: 13,
  DEFAULT_COLS: 13,

  MAX_ATTEMPTS: 600,
  MAX_FILL_LOOPS: 300,   // ← más relleno
  MIN_WORD_LEN: 2,

  SCORE: {
    PER_FILLED: 100,
    PER_EMPTY: -10,
    PER_PLACEMENT: 5,
    PER_REMAINING_SLOT: -2,
  },
};  