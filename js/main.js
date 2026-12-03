import { CONFIG } from './config.js';
import { $, on, parseWords, clamp, downloadBlob } from './utils.js';
import { generate, numberPlacements } from './generator.js';
import { renderBoard, renderClues } from './render.js';
import { state } from './state.js';
import {
  addImageFromFile, clearImages, renderImageLayer,
  renderImageList, buildImageBlockFn,
} from './images.js';
import { exportPNG, exportPDF } from './export.js';

/* ============================================================
   Configuración
============================================================ */
function readSizeConfig() {
  return {
    rows: clamp($('cfgRows')?.value, CONFIG.MIN_ROWS, CONFIG.MAX_ROWS, CONFIG.DEFAULT_ROWS),
    cols: clamp($('cfgCols')?.value, CONFIG.MIN_COLS, CONFIG.MAX_COLS, CONFIG.DEFAULT_COLS),
  };
}

function readGenerationConfig() {
  return {
    attempts: clamp($('cfgAttempts')?.value, 50, 3000, CONFIG.MAX_ATTEMPTS),
    compact: clamp($('cfgCompact')?.value, 0, 10, 6),
    priority: clamp($('cfgPriority')?.value, 0, 10, 8),
  };
}

/* ============================================================
   Redibujo
============================================================ */
function redraw() {
  const { rows, cols } = state;
  const isBlock = buildImageBlockFn();

  renderBoard({
    resultado: state.resultado,
    verSolucion: state.verSolucion,
    rows, cols,
    zoom: state.zoom,
    isBlock,
  });

  const tablero = $('tablero');
  if (tablero) renderImageLayer(tablero);
  renderImageList();

  renderClues(state.resultado);
  renderResultado();
}

/* ============================================================
   Redimensionar matriz
============================================================ */
async function onResize() {
  const { rows, cols } = readSizeConfig();
  if (rows === state.rows && cols === state.cols) {
    redraw();
    return;
  }

  const prev = state.resultado;
  state.rows = rows;
  state.cols = cols;

  state.images.forEach(img => {
    img.row = Math.min(img.row, Math.max(0, rows - 1));
    img.col = Math.min(img.col, Math.max(0, cols - 1));
    img.hCells = Math.min(img.hCells, rows);
    img.wCells = Math.min(img.wCells, cols);
  });

  if (prev) {
    const fits = prev.placements.every(p =>
      p.cells().every(c =>
        c.row >= 0 && c.row < rows && c.col >= 0 && c.col < cols
      )
    );

    if (!fits) {
      state.resultado = null;
      state.noColocadas = [];
      setText('resumen', 'Tamaño de matriz cambiado: pulsa "Generar" para recalcular.');
    } else {
      const { Board, Placement } = await import('./board.js');
      const b = new Board(rows, cols);
      const placements = prev.placements.map(p => {
        const pl = new Placement(p.word, p.row, p.col, p.dir, p.clue);
        pl.number = p.number;
        pl.crossings = p.crossings;
        for (const { row, col, ch } of pl.cells()) b.set(row, col, ch);
        return pl;
      });
      state.resultado = { board: b, placements };
    }
  }

  redraw();
}

/* ============================================================
   Generación
============================================================ */
function onGenerate() {
  const raw = $('palabras').value;
  if (!raw.trim()) { alert('Pega palabras primero.'); return; }

  const { rows, cols } = readSizeConfig();
  state.rows = rows;
  state.cols = cols;

  const maxLen = Math.max(rows, cols);
  const { words, stats } = parseWords(raw, CONFIG.MIN_WORD_LEN, maxLen);
  updateStats(stats);

  if (!words.length) { alert('No hay palabras válidas.'); return; }

  const isBlock = buildImageBlockFn();

  const progressEl = $('progress');
  const fillEl = $('progressFill');
  const textEl = $('progressText');
  if (progressEl) progressEl.classList.remove('hidden');
  if (textEl) textEl.textContent = 'Generando…';
  if (fillEl) fillEl.style.width = '0%';

  setTimeout(() => {
    const genCfg = readGenerationConfig();
    const t0 = performance.now();
    let best = null;
    try {
      best = generate(words, {
        rows, cols, isBlock,
        maxAttempts: genCfg.attempts,
        maxFillLoops: 500,
        priority: genCfg.priority,
        compact: Math.min(3, genCfg.compact),
        timeBudgetMs: 20000,
        onProgress: p => {
          if (fillEl) fillEl.style.width = `${Math.round(p * 100)}%`;
        },
      });
    } catch (err) {
      console.error('[generator] Error:', err);
      if (progressEl) progressEl.classList.add('hidden');
      alert('Error al generar. Revisa la consola.');
      return;
    }
    const dt = performance.now() - t0;

    if (progressEl) progressEl.classList.add('hidden');

    if (!best) { alert('No se pudo generar ningún tablero.'); return; }

    state.resultado = numberPlacements(best, cols);
    state.noColocadas = best.noColocadas || [];
    state.verSolucion = false;
    setText('btnSolucion', 'Mostrar solución');

    redraw();

    const resumen = $('resultadoResumen');
    if (resumen) {
      const llenas = state.resultado.board.countFilled();
      const total = rows * cols;
      resumen.innerHTML = `
        <strong>${state.resultado.placements.length}</strong> palabras colocadas ·
        <strong>${llenas}/${total}</strong> celdas llenas ·
        <strong>${state.noColocadas.length}</strong> sin colocar ·
        <strong>${Math.round(dt)} ms</strong>
      `;
    }
    setText('resumen',
      `Colocadas ${state.resultado.placements.length} palabras · ${state.noColocadas.length} sin colocar.`);
  }, 30);
}

/* ============================================================
   Resumen / estado
============================================================ */
function renderResultado() {
  const ul = $('noColocadas');
  if (!ul) return;
  ul.innerHTML = '';
  if (!state.noColocadas.length) {
    const li = document.createElement('li');
    li.textContent = '¡Todas las palabras fueron colocadas!';
    li.style.color = 'var(--gris-texto)';
    ul.appendChild(li);
  } else {
    state.noColocadas.forEach(w => {
      const li = document.createElement('li');
      li.textContent = w;
      ul.appendChild(li);
    });
  }
}

function updateStats(stats) {
  if ($('statPalabras')) $('statPalabras').textContent = stats.total;
  if ($('statDuplicadas')) $('statDuplicadas').textContent = stats.duplicadas;
  if ($('statInvalidas')) $('statInvalidas').textContent = stats.invalidas;
}

/* ============================================================
   Imágenes
============================================================ */
async function onAddImages(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    await addImageFromFile(f);
  }
  redraw();
  event.target.value = '';
}

function onClearImages() {
  if (!state.images.length) return;
  if (!confirm('¿Eliminar todas las imágenes?')) return;
  clearImages();
  redraw();
}

/* ============================================================
   Ejemplo
============================================================ */
function onLoadExample() {
  $('palabras').value = `BIBLIOTECARIO: Persona que trabaja en una biblioteca
FERROCARRILES: Vías para trenes
UNIVERSITARIO: Relacionado con la universidad
ADMINISTRADOR: Persona que dirige
INVESTIGACION: Búsqueda de información
MEDIOAMBIENTE: Entorno natural
BIODIVERSIDAD: Variedad de seres vivos
TRANSFORMADOR: Aparato eléctrico
INDEPENDIENTE: Que no depende
PARTICIPACION: Tomar parte
DESARROLLADOR: Crea programas
CONTEMPORANEO: Misma época
EXTRAORDINARIO: Fuera de lo común
PENSAMIENTO: Facultad de pensar
CASA: Lugar
GATO: Animal
MESA: Mueble
ROSA: Flor
LUNA: Satélite
AGUA: Líquido
PATO: Ave
PINO: Árbol
NUBE: Cielo
FLOR: Planta
VIDA: Existencia
AMOR: Afecto
ROJO: Color
AZUL: Color
RICO: Adinerado
DADO: Cubo
PASO: Movimiento
SOL: Astro
MAR: Océano
LUZ: Claridad
PAN: Alimento
SAL: Condimento
FIN: Final
PIE: Extremidad
REY: Monarca
TAL: Semejante
COL: Vegetal
AVE: Volador`;
  const maxLen = Math.max(state.rows, state.cols);
  const { stats } = parseWords($('palabras').value, CONFIG.MIN_WORD_LEN, maxLen);
  updateStats(stats);
}

/* ============================================================
   Acciones del editor
============================================================ */
function onToggleSolution() {
  if (!state.resultado) return;
  state.verSolucion = !state.verSolucion;
  redraw();
  setText('btnSolucion', state.verSolucion ? 'Ocultar solución' : 'Mostrar solución');
}

function onVerify() {
  if (!state.resultado) return;
  $('tablero').querySelectorAll('.celda input').forEach(input => {
    const celda = input.parentElement;
    celda.classList.remove('ok', 'mal');
    if (!input.value) return;
    const correct = state.resultado.board.get(Number(input.dataset.f), Number(input.dataset.c));
    celda.classList.add(input.value === correct ? 'ok' : 'mal');
  });
}

function onClear() {
  $('tablero').querySelectorAll('.celda input').forEach(input => {
    if (!input.readOnly) input.value = '';
    input.parentElement.classList.remove('ok', 'mal');
  });
}

/* ============================================================
   Zoom
============================================================ */
function onZoom(v) {
  state.zoom = parseFloat(v);
  if ($('zoomVal')) $('zoomVal').textContent = `${Math.round(state.zoom * 100)}%`;
  const tablero = $('tablero');
  if (tablero) tablero.style.transform = `scale(${state.zoom})`;
}

/* ============================================================
   Guardar / Cargar
============================================================ */
function onSaveProject() {
  const data = {
    version: 2,
    palabras: $('palabras').value,
    rows: state.rows,
    cols: state.cols,
    config: readGenerationConfig(),
    images: state.images.map(i => ({
      id: i.id, name: i.name, url: i.url,
      row: i.row, col: i.col, wCells: i.wCells, hCells: i.hCells,
    })),
    resultado: state.resultado ? {
      placements: state.resultado.placements.map(p => ({
        word: p.word, row: p.row, col: p.col, dir: p.dir,
        clue: p.clue, number: p.number, crossings: p.crossings,
      })),
      noColocadas: state.noColocadas,
    } : null,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(blob, 'crucigrama-proyecto.json');
}

function onLoadProject(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async e => {
    try {
      const data = JSON.parse(e.target.result);
      if (data.palabras) $('palabras').value = data.palabras;
      if (data.rows) { state.rows = data.rows; $('cfgRows').value = data.rows; }
      if (data.cols) { state.cols = data.cols; $('cfgCols').value = data.cols; }
      if (data.config) {
        $('cfgAttempts').value = data.config.attempts;
        $('cfgCompact').value = data.config.compact;
        $('cfgPriority').value = data.config.priority;
      }
      if (data.images) {
        state.images = data.images.map(i => ({ ...i, selected: false }));
        let maxId = 0;
        state.images.forEach(i => {
          const n = parseInt(String(i.id).replace(/\D/g, ''), 10);
          if (Number.isFinite(n) && n > maxId) maxId = n;
        });
        state.nextImageId = maxId + 1;
      }

      if (data.resultado) {
        const { Board, Placement } = await import('./board.js');
        const b = new Board(state.rows, state.cols);
        const placements = data.resultado.placements.map(p => {
          const pl = new Placement(p.word, p.row, p.col, p.dir, p.clue);
          pl.number = p.number;
          pl.crossings = p.crossings || 1;
          for (const { row, col, ch } of pl.cells()) b.set(row, col, ch);
          return pl;
        });
        state.resultado = { board: b, placements };
        state.noColocadas = data.resultado.noColocadas || [];
      } else {
        state.resultado = null;
        state.noColocadas = [];
      }

      redraw();
      if (state.resultado) {
        const resumen = $('resultadoResumen');
        if (resumen) {
          const llenas = state.resultado.board.countFilled();
          resumen.innerHTML = `
            <strong>${state.resultado.placements.length}</strong> palabras colocadas ·
            <strong>${llenas}/${state.rows * state.cols}</strong> celdas ·
            <strong>${state.noColocadas.length}</strong> sin colocar
          `;
        }
      }
    } catch (err) {
      alert('Archivo de proyecto inválido.');
      console.error(err);
    }
  };
  reader.readAsText(file);
}

/* ============================================================
   Helpers
============================================================ */
function setText(id, text) {
  const el = $(id);
  if (el) el.textContent = text;
}

/* ============================================================
   Wiring
============================================================ */
function wireEvents() {
  on('btnResize', 'click', onResize);
  on('cfgRows', 'change', onResize);
  on('cfgCols', 'change', onResize);

  on('btnGenerar', 'click', onGenerate);
  on('btnRegenerar', 'click', onGenerate);
  on('btnEjemplo', 'click', onLoadExample);

  on('btnAddImg', 'click', () => $('inputImagen')?.click());
  on('inputImagen', 'change', onAddImages);
  on('btnClearImg', 'click', onClearImages);

  on('btnSolucion', 'click', onToggleSolution);
  on('btnVerificar', 'click', onVerify);
  on('btnLimpiar', 'click', onClear);
  on('btnResetZoom', 'click', () => { $('zoom').value = 1; onZoom(1); });
  on('zoom', 'input', e => onZoom(e.target.value));

  on('btnExportarPNG', 'click', exportPNG);
  on('btnExportarPDF', 'click', exportPDF);
  on('btnImprimir', 'click', () => window.print());

  on('btnGuardar', 'click', onSaveProject);
  on('btnCargar', 'click', () => $('fileCargar')?.click());
  on('fileCargar', 'change', onLoadProject);

  on('tableroWrap', 'click', e => {
    if (e.target.id === 'tableroWrap' || e.target.id === 'tablero') {
      state.selectedImageId = null;
      state.images.forEach(i => { i.selected = false; });
      renderImageList();
      $('tablero')?.querySelectorAll('.imagen-item.selected')
        .forEach(el => el.classList.remove('selected'));
    }
  });
}

/* ============================================================
   Init
============================================================ */
function init() {
  if (!$('tablero')) { console.error('[crucigrama] No existe #tablero.'); return; }
  if (!$('palabras')) { console.error('[crucigrama] No existe #palabras.'); return; }

  const { rows, cols } = readSizeConfig();
  state.rows = rows;
  state.cols = cols;

  wireEvents();
  redraw();
  console.log('[crucigrama] Inicializado. Filas:', rows, 'Columnas:', cols);
}

init();