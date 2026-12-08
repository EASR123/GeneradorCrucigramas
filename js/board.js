export class Board {
  constructor(rows, cols) {
    this.rows = rows;
    this.cols = cols;
    this.letters = Array.from({ length: rows }, () => Array(cols).fill(''));
  }

  get(f, c) {
    return (f >= 0 && f < this.rows && c >= 0 && c < this.cols) ? this.letters[f][c] : '';
  }

  set(f, c, ch) { this.letters[f][c] = ch; }

  isEmpty(f, c) { return !this.letters[f][c]; }

  inBounds(f, c) { return f >= 0 && f < this.rows && c >= 0 && c < this.cols; }

  countFilled() {
    let n = 0;
    for (const row of this.letters) for (const ch of row) if (ch) n++;
    return n;
  }

  clone() {
    const b = new Board(this.rows, this.cols);
    b.letters = this.letters.map(r => [...r]);
    return b;
  }
}

export class Placement {
  constructor(word, row, col, dir, clue) {
    this.word = word;
    this.row = row;
    this.col = col;
    this.dir = dir;
    this.clue = clue;
    this.number = null;
    this.crossings = 1;
    this.imageId = null;
  }

  cells() {
    return [...this.word].map((ch, i) => ({
      row: this.dir === 0 ? this.row : this.row + i,
      col: this.dir === 0 ? this.col + i : this.col,
      ch,
    }));
  }

  clone() {
    const p = new Placement(this.word, this.row, this.col, this.dir, this.clue);
    p.number = this.number;
    p.crossings = this.crossings;
    p.imageId = this.imageId;
    return p;
  }
}