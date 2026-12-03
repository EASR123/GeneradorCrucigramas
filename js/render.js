import { $ } from './utils.js';

export function renderBoard(ctx) {
  const { resultado, verSolucion, rows, cols, zoom, isBlock } = ctx;
  const tablero = $('tablero');
  tablero.innerHTML = '';
  tablero.style.gridTemplateColumns = `repeat(${cols}, var(--celda))`;
  tablero.style.gridTemplateRows = `repeat(${rows}, var(--celda))`;
  tablero.style.transform = `scale(${zoom || 1})`;

  for (let f = 0; f < rows; f++) {
    for (let c = 0; c < cols; c++) {
      if (isBlock && isBlock(f, c)) {
        tablero.appendChild(makeBlockedCell(f, c));
        continue;
      }
      tablero.appendChild(makeCell(f, c, resultado, verSolucion));
    }
  }
}

function makeBlockedCell(f, c) {
  const celda = document.createElement('div');
  celda.className = 'celda bloqueada';
  celda.style.gridRow = String(f + 1);
  celda.style.gridColumn = String(c + 1);
  return celda;
}

function makeCell(f, c, resultado, verSolucion) {
  const celda = document.createElement('div');
  celda.className = 'celda';
  celda.style.gridRow = String(f + 1);
  celda.style.gridColumn = String(c + 1);

  const letra = resultado ? resultado.board.get(f, c) : '';

  if (!letra) {
    celda.classList.add('vacia');
    return celda;
  }

  const inicios = resultado.placements.filter(p => p.row === f && p.col === c);
  if (inicios.some(p => p.dir === 0)) celda.classList.add('inicio-h');
  if (inicios.some(p => p.dir === 1)) celda.classList.add('inicio-v');

  if (inicios.length) {
    const num = document.createElement('span');
    num.className = 'num';
    inicios.forEach((p, i) => {
      if (i > 0) num.appendChild(document.createTextNode(' '));
      num.appendChild(document.createTextNode(p.number));
      const flecha = document.createElement('span');
      flecha.className = 'flecha';
      flecha.textContent = p.dir === 0 ? '→' : '↓';
      num.appendChild(flecha);
    });
    celda.appendChild(num);
  }

  const input = document.createElement('input');
  input.maxLength = 1;
  input.autocomplete = 'off';
  input.dataset.f = f;
  input.dataset.c = c;
  input.value = verSolucion ? letra : '';
  input.readOnly = verSolucion;
  input.addEventListener('input', () => {
    input.value = input.value.toUpperCase().replace(/[^A-ZÑ]/g, '').slice(0, 1);
    celda.classList.remove('ok', 'mal');
  });
  celda.appendChild(input);

  return celda;
}

export function renderClues(resultado) {
  const h = $('pistasH');
  const v = $('pistasV');
  if (!h || !v) return;
  h.innerHTML = '';
  v.innerHTML = '';

  if (!resultado) return;

  const seen = new Set();
  [...resultado.placements]
    .sort((a, b) => a.number - b.number)
    .forEach(p => {
      const key = p.word + p.row + p.col + p.dir;
      if (seen.has(key)) return;
      seen.add(key);

      const li = document.createElement('li');
      const num = document.createElement('b');
      num.textContent = `${p.number}.`;
      li.appendChild(num);
      li.append(` ${p.clue || 'Palabra'} (${p.word.length})`);
      const dir = document.createElement('span');
      dir.className = 'dir';
      dir.textContent = p.dir === 0 ? '→' : '↓';
      li.appendChild(dir);

      (p.dir === 0 ? h : v).appendChild(li);
    });
}