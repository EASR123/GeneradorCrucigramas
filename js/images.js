import { state } from './state.js';
import { $, normalizar } from './utils.js';

export function addImageFromFile(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = e => {
      const id = 'img_' + state.nextImageId++;
      const baseName = (file.name || 'imagen').replace(/\.[^.]+$/, '');
      const img = {
        id,
        name: file.name || 'imagen',
        url: e.target.result,
        row: 0,
        col: 0,
        wCells: 3,
        hCells: 2,
        palabra: normalizar(baseName),
        wordRow: null,
        wordCol: null,
        wordDir: 0,
        selected: false,
      };
      state.images.push(img);
      selectImage(id);
      resolve(img);
    };
    reader.readAsDataURL(file);
  });
}

export function removeImage(id) {
  state.images = state.images.filter(i => i.id !== id);
  if (state.selectedImageId === id) state.selectedImageId = null;
}

export function clearImages() {
  state.images = [];
  state.selectedImageId = null;
}

export function selectImage(id) {
  state.selectedImageId = id;
  state.images.forEach(i => { i.selected = (i.id === id); });
}

export function moveImage(id, row, col) {
  const img = state.images.find(i => i.id === id);
  if (!img) return;
  img.row = Math.max(0, Math.min(state.rows - 1, row));
  img.col = Math.max(0, Math.min(state.cols - 1, col));
}

export function resizeImage(id, wCells, hCells) {
  const img = state.images.find(i => i.id === id);
  if (!img) return;
  img.wCells = Math.max(1, Math.min(state.cols, wCells));
  img.hCells = Math.max(1, Math.min(state.rows, hCells));
}

export function setImageWord(id, palabra) {
  const img = state.images.find(i => i.id === id);
  if (!img) return;
  img.palabra = normalizar(palabra);
}

export function setImageWordPos(id, row, col, dir) {
  const img = state.images.find(i => i.id === id);
  if (!img || !img.palabra) return;
  const L = img.palabra.length;
  row = Math.max(0, Math.min(state.rows - 1, row));
  col = Math.max(0, Math.min(state.cols - 1, col));
  if (dir === 0) col = Math.min(col, Math.max(0, state.cols - L));
  else row = Math.min(row, Math.max(0, state.rows - L));
  img.wordRow = row;
  img.wordCol = col;
  img.wordDir = dir;
}

export function clearImageWordPos(id) {
  const img = state.images.find(i => i.id === id);
  if (!img) return;
  img.wordRow = null;
  img.wordCol = null;
}

export function focusImageWord(id) {
  const input = document.querySelector(`#listaImagenes li[data-id="${id}"] .img-word`);
  if (input) {
    input.scrollIntoView({ block: 'nearest' });
    input.focus();
    input.select();
  }
}

export function renderImageLayer(container) {
  container.querySelectorAll('.imagen-overlay').forEach(el => el.remove());

  const overlay = document.createElement('div');
  overlay.className = 'imagen-overlay';

  for (const img of state.images) {
    overlay.appendChild(makeImageItem(img));
  }

  container.appendChild(overlay);
}

function makeImageItem(img) {
  const el = document.createElement('div');
  el.className = 'imagen-item' + (img.selected ? ' selected' : '');
  el.dataset.id = img.id;

  el.style.left = `calc(${img.col} * (var(--celda) + 1px))`;
  el.style.top  = `calc(${img.row} * (var(--celda) + 1px))`;
  el.style.width  = `calc(${img.wCells} * (var(--celda) + 1px) - 1px)`;
  el.style.height = `calc(${img.hCells} * (var(--celda) + 1px) - 1px)`;

  const inner = document.createElement('img');
  inner.src = img.url;
  inner.alt = img.name;
  el.appendChild(inner);

  const del = document.createElement('button');
  del.className = 'btn-del';
  del.type = 'button';
  del.textContent = '×';
  del.title = 'Eliminar imagen';
  del.addEventListener('click', e => {
    e.stopPropagation();
    removeImage(img.id);
    redrawImages();
  });
  el.appendChild(del);

  const handle = document.createElement('div');
  handle.className = 'resize-handle';
  handle.title = 'Redimensionar';
  el.appendChild(handle);

  el.addEventListener('mousedown', e => {
    if (e.target === del || e.target === handle) return;
    selectImage(img.id);
    redrawImages();
    startDrag(e, img.id);
  });

  handle.addEventListener('mousedown', e => {
    e.stopPropagation();
    e.preventDefault();
    startResize(e, img.id);
  });

  return el;
}

function redrawImages() {
  const tablero = $('tablero');
  if (tablero) {
    renderImageLayer(tablero);
    renderArrowLayer(tablero);
    renderWordPreview(tablero);
  }
  renderImageList();
}

function startDrag(e, id) {
  e.preventDefault();
  const img = state.images.find(i => i.id === id);
  if (!img) return;

  const startX = e.clientX;
  const startY = e.clientY;
  const startCol = img.col;
  const startRow = img.row;

  const celda = measureCell();

  function move(ev) {
    const dc = Math.round((ev.clientX - startX) / celda);
    const dr = Math.round((ev.clientY - startY) / celda);
    moveImage(id, startRow + dr, startCol + dc);
    updateImagePosition(id);
  }
  function up() {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    notifyImagesChanged();
  }
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

function startResize(e, id) {
  const img = state.images.find(i => i.id === id);
  if (!img) return;

  const startX = e.clientX;
  const startY = e.clientY;
  const startW = img.wCells;
  const startH = img.hCells;

  const celda = measureCell();

  function move(ev) {
    const dw = Math.round((ev.clientX - startX) / celda);
    const dh = Math.round((ev.clientY - startY) / celda);
    resizeImage(id, startW + dw, startH + dh);
    updateImagePosition(id);
  }
  function up() {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    notifyImagesChanged();
  }
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

function measureCell() {
  return measurePitch($('tablero'));
}

function measurePitch(container) {
  if (!container) return 32;
  const celda = container.querySelector('.celda');
  if (celda && celda.offsetWidth) return celda.offsetWidth + 1;
  return 32;
}

function updateImagePosition(id) {
  const el = document.querySelector(`.imagen-item[data-id="${id}"]`);
  const img = state.images.find(i => i.id === id);
  if (!el || !img) return;
  el.style.left = `calc(${img.col} * (var(--celda) + 1px))`;
  el.style.top  = `calc(${img.row} * (var(--celda) + 1px))`;
  el.style.width  = `calc(${img.wCells} * (var(--celda) + 1px) - 1px)`;
  el.style.height = `calc(${img.hCells} * (var(--celda) + 1px) - 1px)`;
  renderArrowLayer($('tablero'));
  renderImageList();
}

function notifyImagesChanged() {
  window.dispatchEvent(new Event('crucigrama:images-changed'));
}

export function renderImageList() {
  const ul = $('listaImagenes');
  if (!ul) return;
  ul.innerHTML = '';

  state.images.forEach(img => {
    const li = document.createElement('li');
    li.dataset.id = img.id;
    if (img.selected) li.classList.add('selected');

    const thumb = document.createElement('img');
    thumb.src = img.url;
    thumb.alt = img.name;
    li.appendChild(thumb);

    const meta = document.createElement('div');
    meta.className = 'li-meta';
    const name = document.createElement('strong');
    name.textContent = img.name;
    name.title = img.name;
    const pos = document.createElement('span');
    pos.textContent = `fila ${img.row + 1}, col ${img.col + 1} · ${img.wCells}×${img.hCells}`;
    meta.appendChild(name);
    meta.appendChild(pos);

    const wordInput = document.createElement('input');
    wordInput.type = 'text';
    wordInput.className = 'img-word';
    wordInput.placeholder = 'Palabra de la imagen';
    wordInput.value = img.palabra || '';
    wordInput.title = 'Palabra única del crucigrama asociada a esta imagen';
    wordInput.addEventListener('click', e => e.stopPropagation());
    wordInput.addEventListener('change', () => {
      setImageWord(img.id, wordInput.value);
      wordInput.value = img.palabra || '';
      renderArrowLayer($('tablero'));
      renderWordPreview($('tablero'));
    });
    meta.appendChild(wordInput);

    // Fila: dirección + ubicar + quitar
    const wordRow = document.createElement('div');
    wordRow.className = 'li-word-row';

    const dirSel = document.createElement('select');
    dirSel.className = 'dir-select';
    dirSel.title = 'Dirección de la palabra';
    const optH = document.createElement('option');
    optH.value = '0';
    optH.textContent = '→';
    const optV = document.createElement('option');
    optV.value = '1';
    optV.textContent = '↓';
    dirSel.append(optH, optV);
    dirSel.value = String(img.wordDir ?? 0);
    dirSel.addEventListener('click', e => e.stopPropagation());
    dirSel.addEventListener('change', () => {
      if (img.wordRow != null) {
        setImageWordPos(img.id, img.wordRow, img.wordCol, Number(dirSel.value));
        redrawImages();
      }
    });
    wordRow.appendChild(dirSel);

    const btnPlace = document.createElement('button');
    btnPlace.type = 'button';
    btnPlace.className = 'sec';
    btnPlace.textContent = img.wordRow != null ? 'Mover' : 'Ubicar';
    btnPlace.title = 'Haz clic en la casilla inicial de la palabra en el tablero';
    btnPlace.addEventListener('click', e => {
      e.stopPropagation();
      if (!img.palabra) { wordInput.focus(); return; }
      state.placementMode = { imageId: img.id, dir: Number(dirSel.value) };
      $('tableroWrap')?.classList.add('ubicando');
      const resumen = $('resumen');
      if (resumen) resumen.textContent = `Haz clic en la casilla inicial de "${img.palabra}" (${Number(dirSel.value) === 0 ? 'horizontal →' : 'vertical ↓'}).`;
    });
    wordRow.appendChild(btnPlace);

    if (img.wordRow != null) {
      const btnClearPos = document.createElement('button');
      btnClearPos.type = 'button';
      btnClearPos.className = 'sec';
      btnClearPos.textContent = '×';
      btnClearPos.title = 'Quitar posición fija (volver a automático)';
      btnClearPos.addEventListener('click', e => {
        e.stopPropagation();
        clearImageWordPos(img.id);
        redrawImages();
      });
      wordRow.appendChild(btnClearPos);
    }

    meta.appendChild(wordRow);
    li.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'li-actions';

    const btnSel = document.createElement('button');
    btnSel.className = 'sec';
    btnSel.textContent = 'Elegir';
    btnSel.addEventListener('click', () => {
      selectImage(img.id);
      redrawImages();
    });
    actions.appendChild(btnSel);

    const btnDel = document.createElement('button');
    btnDel.className = 'sec';
    btnDel.textContent = '×';
    btnDel.title = 'Eliminar';
    btnDel.addEventListener('click', () => {
      removeImage(img.id);
      redrawImages();
    });
    actions.appendChild(btnDel);

    li.appendChild(actions);
    li.addEventListener('click', e => {
      if (e.target.tagName === 'BUTTON') return;
      selectImage(img.id);
      redrawImages();
    });

    ul.appendChild(li);
  });
}

export function buildImageBlockFn() {
  return (f, c) => {
    for (const img of state.images) {
      if (
        f >= img.row && f < img.row + img.hCells &&
        c >= img.col && c < img.col + img.wCells
      ) return true;
    }
    return false;
  };
}

/* ============================================================
   Vista previa de palabras fijadas manualmente
============================================================ */
export function renderWordPreview(container) {
  if (!container) return;
  container.querySelectorAll('.preview-capa').forEach(el => el.remove());

  const positioned = state.images.filter(i => i.palabra && i.wordRow != null);
  if (!positioned.length) return;

  const capa = document.createElement('div');
  capa.className = 'preview-capa';

  for (const img of positioned) {
    const dir = img.wordDir ?? 0;
    for (let i = 0; i < img.palabra.length; i++) {
      const r = dir === 1 ? img.wordRow + i : img.wordRow;
      const c = dir === 0 ? img.wordCol + i : img.wordCol;
      const cell = document.createElement('div');
      cell.className = 'preview-celda';
      cell.style.left = `calc(${c} * (var(--celda) + 1px))`;
      cell.style.top = `calc(${r} * (var(--celda) + 1px))`;
      cell.style.width = 'var(--celda)';
      cell.style.height = 'var(--celda)';
      cell.textContent = img.palabra[i];
      capa.appendChild(cell);
    }
  }

  container.appendChild(capa);
}

/* ============================================================
   Flechas: de cada imagen a la casilla inicial de su palabra
============================================================ */
const SVG_NS = 'http://www.w3.org/2000/svg';

export function renderArrowLayer(container) {
  if (!container) return;
  container.querySelectorAll('.flechas-overlay').forEach(el => el.remove());

  const resultado = state.resultado;
  if (!resultado || !resultado.placements) return;

  const imagePlacements = resultado.placements.filter(p => p.imageId);
  if (!imagePlacements.length) return;

  const pitch = measurePitch(container);
  const w = state.cols * pitch;
  const h = state.rows * pitch;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'flechas-overlay');
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

  const defs = document.createElementNS(SVG_NS, 'defs');
  const marker = document.createElementNS(SVG_NS, 'marker');
  marker.setAttribute('id', 'flecha-cabeza');
  marker.setAttribute('markerWidth', '7');
  marker.setAttribute('markerHeight', '7');
  marker.setAttribute('refX', '5');
  marker.setAttribute('refY', '3');
  marker.setAttribute('orient', 'auto');
  const head = document.createElementNS(SVG_NS, 'path');
  head.setAttribute('d', 'M0,0 L6,3 L0,6 Z');
  head.setAttribute('fill', '#c8102e');
  marker.appendChild(head);
  defs.appendChild(marker);
  svg.appendChild(defs);

  for (const p of imagePlacements) {
    const img = state.images.find(i => i.id === p.imageId);
    if (!img) continue;

    const cx = (p.col + 0.5) * pitch;
    const cy = (p.row + 0.5) * pitch;

    const adjacent = p.dir === 0
      ? (p.col === img.col + img.wCells && p.row >= img.row && p.row < img.row + img.hCells)
      : (p.row === img.row + img.hCells && p.col >= img.col && p.col < img.col + img.wCells);

    let x1, y1, x2, y2;
    if (adjacent) {
      if (p.dir === 0) {
        x1 = (img.col + img.wCells) * pitch;
        y1 = cy;
        x2 = cx;
        y2 = cy;
      } else {
        x1 = cx;
        y1 = (img.row + img.hCells) * pitch;
        x2 = cx;
        y2 = cy;
      }
    } else {
      // palabra colocada en otra zona: flecha desde el centro de la imagen
      x1 = (img.col + img.wCells / 2) * pitch;
      y1 = (img.row + img.hCells / 2) * pitch;
      x2 = cx;
      y2 = cy;
    }

    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', String(x1));
    line.setAttribute('y1', String(y1));
    line.setAttribute('x2', String(x2));
    line.setAttribute('y2', String(y2));
    line.setAttribute('stroke', '#c8102e');
    line.setAttribute('stroke-width', '2');
    if (!adjacent) line.setAttribute('stroke-dasharray', '4 3');
    line.setAttribute('marker-end', 'url(#flecha-cabeza)');
    svg.appendChild(line);
  }

  container.appendChild(svg);
}