import { state } from './state.js';
import { downloadBlob } from './utils.js';

function buildCleanExportNode() {
  const wrapper = document.createElement('div');
  wrapper.style.cssText = `
    position: fixed;
    left: -10000px;
    top: 0;
    background: #ffffff;
    color: #111111;
    padding: 24px;
    font-family: "Segoe UI", system-ui, sans-serif;
    width: 900px;
    box-sizing: border-box;
  `;

  const h1 = document.createElement('h1');
  h1.textContent = 'Crucigrama';
  h1.style.cssText = 'margin:0 0 14px;font-size:22px;text-align:center;';
  wrapper.appendChild(h1);

  if (state.resultado && state.resultado.board) {
    wrapper.appendChild(buildCleanBoard());
  }

  wrapper.appendChild(buildCleanClues());

  return wrapper;
}

function buildCleanBoard() {
  const { board, placements } = state.resultado;
  const rows = board.rows;
  const cols = board.cols;

  const boardEl = document.createElement('div');
  boardEl.style.cssText = `
    display: grid;
    grid-template-columns: repeat(${cols}, 28px);
    grid-template-rows: repeat(${rows}, 28px);
    gap: 1px;
    background: #111;
    border: 2px solid #111;
    width: max-content;
    margin: 0 auto 20px;
    position: relative;
  `;

  for (let f = 0; f < rows; f++) {
    for (let c = 0; c < cols; c++) {
      const ch = board.get(f, c);
      const cell = document.createElement('div');
      cell.style.cssText = `
        position: relative;
        width: 28px;
        height: 28px;
        background: ${ch ? '#ffffff' : '#111111'};
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        font-size: 15px;
        color: #111;
      `;
      cell.style.gridRow = String(f + 1);
      cell.style.gridColumn = String(c + 1);

      if (ch) {
        cell.textContent = ch;

        const inicios = placements.filter(p => p.row === f && p.col === c);
        if (inicios.length) {
          const num = document.createElement('span');
          num.textContent = inicios[0].number;
          num.style.cssText = `
            position:absolute;top:0;left:1px;
            font-size:8px;line-height:1;font-weight:700;color:#555;
          `;
          cell.appendChild(num);
        }
      }
      boardEl.appendChild(cell);
    }
  }

  state.images.forEach(img => {
    const imgEl = document.createElement('div');
    imgEl.style.cssText = `
      position: absolute;
      left: calc(${img.col} * 29px);
      top: calc(${img.row} * 29px);
      width: calc(${img.wCells} * 29px - 1px);
      height: calc(${img.hCells} * 29px - 1px);
      border: 1px solid #111;
      background: #fff;
      overflow: hidden;
    `;
    const img2 = document.createElement('img');
    img2.src = img.url;
    img2.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;';
    imgEl.appendChild(img2);
    boardEl.appendChild(imgEl);
  });

  return boardEl;
}

function buildCleanClues() {
  const wrap = document.createElement('div');
  wrap.style.cssText = `
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 20px;
    font-size: 12px;
    line-height: 1.45;
  `;

  const hCol = document.createElement('div');
  const vCol = document.createElement('div');

  const hTitle = document.createElement('h3');
  hTitle.textContent = 'Horizontales →';
  hTitle.style.cssText = 'margin:0 0 6px;font-size:13px;color:#c8102e;';
  hCol.appendChild(hTitle);

  const vTitle = document.createElement('h3');
  vTitle.textContent = 'Verticales ↓';
  vTitle.style.cssText = 'margin:0 0 6px;font-size:13px;color:#c8102e;';
  vCol.appendChild(vTitle);

  const hList = document.createElement('ol');
  hList.style.cssText = 'margin:0;padding-left:0;list-style:none;';
  const vList = document.createElement('ol');
  vList.style.cssText = 'margin:0;padding-left:0;list-style:none;';

  if (state.resultado) {
    const seen = new Set();
    [...state.resultado.placements]
      .sort((a, b) => a.number - b.number)
      .forEach(p => {
        const key = p.word + p.row + p.col + p.dir;
        if (seen.has(key)) return;
        seen.add(key);

        const li = document.createElement('li');
        li.style.marginBottom = '4px';
        const b = document.createElement('b');
        b.textContent = `${p.number}.`;
        b.style.cssText = 'display:inline-block;min-width:1.6em;color:#c8102e;';
        li.appendChild(b);
        li.append(` ${p.clue || 'Palabra'} (${p.word.length})`);

        (p.dir === 0 ? hList : vList).appendChild(li);
      });
  }

  hCol.appendChild(hList);
  vCol.appendChild(vList);
  wrap.appendChild(hCol);
  wrap.appendChild(vCol);
  return wrap;
}

export async function exportPNG() {
  if (!state.resultado) {
    alert('Genera un crucigrama primero.');
    return;
  }
  if (typeof html2canvas === 'undefined') {
    alert('html2canvas no disponible. Usa "Imprimir" como alternativa.');
    return;
  }

  const node = buildCleanExportNode();
  document.body.appendChild(node);
  try {
    const canvas = await html2canvas(node, {
      backgroundColor: '#ffffff',
      scale: 2,
    });
    canvas.toBlob(blob => downloadBlob(blob, 'crucigrama.png'), 'image/png');
  } catch (err) {
    console.error(err);
    alert('Error al exportar PNG.');
  } finally {
    node.remove();
  }
}

export function exportPDF() {
  if (!state.resultado) {
    alert('Genera un crucigrama primero.');
    return;
  }

  const node = buildCleanExportNode();
  const win = window.open('', '_blank');
  if (!win) {
    alert('Permite las ventanas emergentes para exportar PDF.');
    return;
  }
  win.document.write(`
    <!DOCTYPE html>
    <html><head><meta charset="utf-8"><title>Crucigrama</title>
    <style>
      body { margin: 20px; font-family: "Segoe UI", system-ui, sans-serif; color:#111; }
      @page { size: auto; margin: 10mm; }
    </style></head><body></body></html>
  `);
  win.document.body.appendChild(node);
  node.style.position = 'static';
  node.style.left = '0';
  node.style.width = 'auto';
  win.document.close();
  win.focus();
  setTimeout(() => { win.print(); }, 300);
}

export function printClean() {
  window.print();
}