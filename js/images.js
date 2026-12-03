import { state } from './state.js';
import { $ } from './utils.js';

export function addImageFromFile(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = e => {
      const id = 'img_' + state.nextImageId++;
      const img = {
        id,
        name: file.name || 'imagen',
        url: e.target.result,
        row: 0,
        col: 0,
        wCells: 3,
        hCells: 2,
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
  if (tablero) renderImageLayer(tablero);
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
  }
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

function measureCell() {
  const tablero = $('tablero');
  if (!tablero) return 32;
  const cs = getComputedStyle(tablero);
  const colWidth = parseFloat(cs.getPropertyValue('--celda')) ||
    tablero.getBoundingClientRect().width / Math.max(1, state.cols);
  return colWidth + 1;
}

function updateImagePosition(id) {
  const el = document.querySelector(`.imagen-item[data-id="${id}"]`);
  const img = state.images.find(i => i.id === id);
  if (!el || !img) return;
  el.style.left = `calc(${img.col} * (var(--celda) + 1px))`;
  el.style.top  = `calc(${img.row} * (var(--celda) + 1px))`;
  el.style.width  = `calc(${img.wCells} * (var(--celda) + 1px) - 1px)`;
  el.style.height = `calc(${img.hCells} * (var(--celda) + 1px) - 1px)`;
  renderImageList();
}

export function renderImageList() {
  const ul = $('listaImagenes');
  if (!ul) return;
  ul.innerHTML = '';

  state.images.forEach(img => {
    const li = document.createElement('li');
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