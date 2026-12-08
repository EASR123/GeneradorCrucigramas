import { CONFIG } from './config.js';
import { $, on, parseWords, clamp, downloadBlob, bankProfile } from './utils.js';
import { generate, numberPlacements } from './generator.js';
import { renderBoard, renderClues } from './render.js';
import { state } from './state.js';
import {
  addImageFromFile, clearImages, renderImageLayer,
  renderImageList, buildImageBlockFn, renderArrowLayer,
  renderWordPreview, setImageWordPos, focusImageWord,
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
    denseFill: $('cfgDense') ? $('cfgDense').checked : true,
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
  if (tablero) {
    renderImageLayer(tablero);
    renderArrowLayer(tablero);
    renderWordPreview(tablero);
  }
  renderImageList();

  renderClues(state.resultado);
  renderResultado();
  updateBankProfile();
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
    if (img.wordRow != null && img.palabra) {
      const L = img.palabra.length;
      if (img.wordDir === 0) {
        img.wordCol = Math.min(img.wordCol, Math.max(0, cols - L));
        img.wordRow = Math.min(img.wordRow, rows - 1);
      } else {
        img.wordRow = Math.min(img.wordRow, Math.max(0, rows - L));
        img.wordCol = Math.min(img.wordCol, cols - 1);
      }
    }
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

  // Palabras asociadas a imágenes (únicas y obligatorias)
  const imageWords = state.images
    .filter(i => i.palabra)
    .map(i => ({
      palabra: i.palabra,
      pista: `Imagen: ${i.name}`,
      imageId: i.id,
      image: { row: i.row, col: i.col, wCells: i.wCells, hCells: i.hCells },
      forced: i.wordRow != null ? { row: i.wordRow, col: i.wordCol, dir: i.wordDir ?? 0 } : null,
    }));

  if (!words.length && !imageWords.length) { alert('No hay palabras válidas.'); return; }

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
        imageWords,
        denseFill: genCfg.denseFill,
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
      const faltan = new Map();
      for (const w of state.noColocadas) {
        const len = w.replace(' (imagen)', '').length;
        faltan.set(len, (faltan.get(len) || 0) + 1);
      }
      const faltanTxt = [...faltan.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([len, n]) => `${len}: ${n}`)
        .join(' · ');
      resumen.innerHTML = `
        <strong>${state.resultado.placements.length}</strong> palabras colocadas ·
        <strong>${llenas}/${total}</strong> celdas llenas ·
        <strong>${state.noColocadas.length}</strong> sin colocar ·
        <strong>${Math.round(dt)} ms</strong>
        ${faltanTxt ? `<br>Palabras sin colocar por longitud → ${faltanTxt}` : ''}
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
   Perfil del banco: cuántas palabras y de qué tamaños hacen falta
============================================================ */
function updateBankProfile() {
  const el = $('perfilBanco');
  const ta = $('palabras');
  if (!el || !ta) return;

  const { rows, cols } = state;
  const maxLen = Math.max(rows, cols);
  const { words } = parseWords(ta.value, CONFIG.MIN_WORD_LEN, maxLen);
  const imageCells = state.images.reduce((n, i) => n + i.wCells * i.hCells, 0);
  const prof = bankProfile(words, rows, cols, imageCells);

  const head = document.createElement('p');
  head.className = 'perfil-resumen';
  head.innerHTML = `Tablero <strong>${rows}×${cols}</strong> (${prof.open} celdas libres): ` +
    `para llenarlo necesitas unas <strong>${prof.targetWords} palabras</strong> ` +
    `(≈${prof.targetLetters} letras). Tienes ${prof.totalHave}.`;

  const table = document.createElement('table');
  table.className = 'perfil-tabla';
  const thr = document.createElement('tr');
  for (const t of ['Letras', 'Tienes', 'Faltan']) {
    const th = document.createElement('th');
    th.textContent = t;
    thr.appendChild(th);
  }
  table.appendChild(thr);
  for (const { len, need, have } of prof.byLength) {
    const tr = document.createElement('tr');
    if (have < need) tr.className = 'falta';
    const t1 = document.createElement('td'); t1.textContent = len;
    const t2 = document.createElement('td'); t2.textContent = have;
    const t3 = document.createElement('td'); t3.textContent = Math.max(0, need - have) || '—';
    tr.append(t1, t2, t3);
    table.appendChild(tr);
  }

  el.innerHTML = '';
  el.appendChild(head);
  el.appendChild(table);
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
  const last = state.images[state.images.length - 1];
  if (last) focusImageWord(last.id);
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
  $('palabras').value = `SI: Afirmación
NO: Negación
IR: Dirigirse
YA: En este momento
ORO: Metal precioso de Potosí
GAS: Recurso natural boliviano
SOL: Astro del altiplano
SAL: Del salar de Uyuni
API: Bebida caliente de maíz
LUZ: Claridad
REY: Monarca colonial
MAR: Océano que Bolivia añora
INCA: Imperio andino
PAPA: Tubérculo andino
COCA: Planta tradicional
PUMA: Felino andino
VOTO: Sufragio
MINA: Yacimiento
BENI: Departamento amazónico
AYNI: Reciprocidad andina
MATE: Infusión de hojas
INTI: Dios sol inca
LA PAZ: Sede de gobierno
SUCRE: Capital constitucional
ORURO: Ciudad del carnaval
UYUNI: Ciudad del gran salar
SALAR: Desierto de sal
LLAMA: Camélido andino
QUENA: Flauta andina
BOMBO: Tambor
PANDO: Departamento
HÉROE: Personaje valiente
HIMNO: Canto patrio
CEIBO: Flor nacional
CHUÑO: Papa deshidratada
LITIO: Riqueza del salar
POTOSÍ: Cerro de plata
TARIJA: Ciudad de los valles
ANDES: Cordillera de América
ALTURA: Altitud
CHACO: Región chaqueña
SELVA: Bosque amazónico
VALLE: Tierra entre montañas
CÓNDOR: Ave andina
JAGUAR: Felino amazónico
ALPACA: Camélido
VICUÑA: Camélido fino
QUINOA: Grano andino
CACAO: Fruto del chocolate
CHICHA: Bebida fermentada
YUNGAS: Región subtropical
BOLIVIA: País del bicentenario
ALASITA: Feria de miniaturas
GUARANÍ: Pueblo indígena
QUECHUA: Pueblo del altiplano
HEROÍNA: Mujer valiente
MORENADA: Danza de Oruro
ZAMPONA: Flauta de pan
HUMINTA: Comida de maíz
CHARQUE: Carne seca
SINGANI: Aguardiente de uva
COLIBRÍ: Ave pequeña
BATALLA: Combate
CABILDO: Ayuntamiento colonial
CHAPARE: Región tropical
MESTIZO: De dos culturas
LIBERTAD: Independencia
TITICACA: Lago sagrado
ILLIMANI: Nevado de La Paz
AMAZONIA: Selva del norte
INDÍGENA: Originario
EMPANADA: Comida horneada
PETRÓLEO: Hidrocarburo
ECONOMÍA: Ciencia de la riqueza
JUSTICIA: Equidad
IGUALDAD: Equidad social
MANTILLA: Prenda de la cholita
SOMBRERO: Cubre la cabeza
MARIPOSA: Insecto alado
PATRIOTA: Defensor de la patria
ALTIPLANO: Meseta andina
SANTA CRUZ: Ciudad oriental
PACHAMAMA: Madre tierra
ANTICUCHO: Comida andina
ARTESANÍA: Trabajo manual
PROCESIÓN: Desfile religioso
SOBERANÍA: Autonomía nacional
CIUDADANO: Habitante
FUNDACIÓN: Creación
HERMANDAD: Unión fraterna
ESPERANZA: Confianza en el futuro
ARMADILLO: Animal acorazado
MAS: Sigla del Movimiento al Socialismo
COB: Central Obrera Boliviana
YPFB: Petrolera estatal
VINO: Bebida de los valles de Tarija
UVAS: Fruto de los viñedos tarijeños
RIEL: Vía del tren
PESO: Moneda antigua
MUSEO: Lugar de exhibición
CHOLA: Mujer de pollera
BANDA: Músicos del carnaval
DANZA: Baile tradicional
TELAR: Aparato para tejer
TIPNIS: Parque amazónico
PONCHO: Prenda andina
TAMBOR: Instrumento de percusión
CUMBRE: Alto de la montaña
MINERO: Trabajador de la mina
ANDINO: Del altiplano
ALTEÑO: De El Alto
PACEÑO: De La Paz
AZULEJO: Baldosa colonial de Sucre
TEJIDOS: Artesanía textil
BORDADO: Labor manual en tela
JESUITA: Misión de Chiquitos
ORUREÑO: De Oruro
COCHABAMBA: Ciudad del valle
CHUQUISACA: Departamento
PRESIDENTE: Jefe de Estado
GOBERNADOR: Autoridad departamental
DEMOCRACIA: Gobierno del pueblo
TERRITORIO: Espacio nacional
TIAHUANACO: Ruinas preincaicas
VIRREINATO: Época colonial
REVOLUCIÓN: Cambio de orden
PILCOMAYO: Río fronterizo
BICENTENARIA: Relativa a 200 años
QUILLACOLLO: Ciudad cochabambina
ANIVERSARIO: Fecha que se celebra
CELEBRACIÓN: Fiesta conmemorativa
DESAGUADERO: Río fronterizo
PETROGLIFOS: Grabados rupestres
PATRIOTISMO: Amor a la patria
SOLIDARIDAD: Apoyo mutuo
EXPORTACIÓN: Venta al exterior
BICENTENARIO: Doscientos años
EMANCIPACIÓN: Liberación de América
CONSTITUCIÓN: Carta magna
ARQUEOLOGÍA: Estudio de restos antiguos
SALAR DE UYUNI: El mayor desierto de sal
LAGO TITICACA: Lago entre Bolivia y Perú
JUNTA TUITIVA: Proclama de 1809
SAN FRANCISCO: Iglesia de La Paz
INDEPENDENCIA: Fin del dominio colonial
PLURINACIONAL: Estado ... oficial
CIUDAD DE LA PAZ: La sede de gobierno
HIMNO NACIONAL: Canción oficial
CULTURA ANDINA: Tradición del altiplano
CONMEMORACIÓN: Recuerdo de una efeméride
HIDROCARBUROS: Gas y petróleo
PARQUE NACIONAL: Área protegida
RESERVA NATURAL: Área conservada
RECURSO NATURAL: Riqueza del suelo
VALLES DE TARIJA: Zona vitivinícola
ESCUDO NACIONAL: Emblema del país
HISTORIA PATRIA: Pasado de la nación
CARNAVAL DE ORURO: Fiesta declarada patrimonio
BANDERA TRICOLOR: Emblema de Bolivia
FLOR DE LA CANTUTA: Flor nacional
ALTIPLANO ANDINO: Meseta de los Andes
DOSCIENTOS AÑOS: Efeméride de 2025
JOSÉ MIGUEL LARREA: Prócer de la independencia
PROCLAMA DE LA JUNTA: Grito revolucionario
REVOLUCIÓN DE MAYO: Inicio de la gesta de 1809
MEMORIA HISTÓRICA: Recuerdo del pasado
CERRO RICO DE POTOSÍ: Montaña de plata
ANDRÉS DE SANTA CRUZ: Héroe y presidente
FIESTA DE LA ALASITA: Feria paceña de enero
REPÚBLICA DE BOLIVIA: Nombre inicial del país
ANTONIO JOSÉ DE SUCRE: Primer presidente
ESTADO PLURINACIONAL: Nombre oficial actual
PEDRO DOMINGO MURILLO: Héroe de la revolución
CONGRESO DE CHUQUISACA: Declaró la independencia en 1825
NUESTRA SEÑORA DE LA PAZ: Nombre completo de La Paz`;
  const maxLen = Math.max(state.rows, state.cols);
  const { stats } = parseWords($('palabras').value, CONFIG.MIN_WORD_LEN, maxLen);
  updateStats(stats);
  updateBankProfile();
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
      palabra: i.palabra || '',
      wordRow: i.wordRow, wordCol: i.wordCol, wordDir: i.wordDir ?? 0,
    })),
    resultado: state.resultado ? {
      placements: state.resultado.placements.map(p => ({
        word: p.word, row: p.row, col: p.col, dir: p.dir,
        clue: p.clue, number: p.number, crossings: p.crossings,
        imageId: p.imageId,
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
        if ($('cfgDense')) $('cfgDense').checked = data.config.denseFill !== false;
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
          pl.imageId = p.imageId || null;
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

  let perfilTimer = null;
  on('palabras', 'input', () => {
    clearTimeout(perfilTimer);
    perfilTimer = setTimeout(updateBankProfile, 200);
  });

  window.addEventListener('crucigrama:images-changed', updateBankProfile);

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

  on('tablero', 'click', e => {
    if (!state.placementMode) return;
    const celda = e.target.closest('.celda');
    if (!celda) return;
    const input = celda.querySelector('input');
    if (!input) return; // celda bloqueada por una imagen

    const { imageId, dir } = state.placementMode;
    const img = state.images.find(i => i.id === imageId);
    if (!img || !img.palabra) return;

    const L = img.palabra.length;
    let row = Number(input.dataset.f);
    let col = Number(input.dataset.c);
    if (dir === 0) col = Math.min(col, state.cols - L);
    else row = Math.min(row, state.rows - L);

    if (row < 0 || col < 0) {
      setText('resumen', `"${img.palabra}" no cabe desde esa casilla. Prueba otra o cambia la dirección.`);
      return;
    }

    // No permitir fijar la palabra encima de una imagen
    for (let i = 0; i < L; i++) {
      const r = dir === 0 ? row : row + i;
      const c = dir === 0 ? col + i : col;
      const onImage = state.images.some(im =>
        r >= im.row && r < im.row + im.hCells && c >= im.col && c < im.col + im.wCells
      );
      if (onImage) {
        setText('resumen', `La casilla (${r + 1}, ${c + 1}) está ocupada por una imagen. Elige otra posición.`);
        return;
      }
    }

    state.placementMode = null;
    $('tableroWrap')?.classList.remove('ubicando');

    setImageWordPos(imageId, row, col, dir);
    setText('resumen', `"${img.palabra}" fijada en fila ${row + 1}, columna ${col + 1}.`);
    redraw();
  });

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