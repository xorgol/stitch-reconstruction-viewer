/**
 * Layer 3: Display & Conservation Annotation Viewer controller.
 * Connects DOM controls to Layer 1 formats and Layer 2 StitchStage.
 */

import {
  BUNDLED_ATTRIBUTION,
  BuildMode,
  CERTAINTY_META,
  CLOTH_CATALOG,
  CLOTH_PRESET_ORDER,
  CameraMotion,
  CameraView,
  Certainty,
  ClothPreset,
  DEFAULT_CLOTH_OPACITY,
  DISPLAY_PREFS_STORAGE_KEY,
  EDITABLE_CERTAINTIES,
  HighlightState,
  MAX_INLINE_JSON_CHARS,
  MarkScope,
  MessageTarget,
  PlaybackState,
  ReadingMode,
  RenderStyle,
  StageMode,
  StatusMode,
  SyncMode,
  TARGET_PLAYBACK_SECONDS,
  THEME_STORAGE_KEY,
  ThemeMode
} from '../../core/constants.js';
import { BUNDLED_DESIGNS, decodeBase64ToArrayBuffer } from '../../core/formats/bundled.js';
import {
  buildIllustrativeSample,
  convertMachineDataToGraph,
  validateStitchGraph
} from '../../core/formats/graph.js';
import { parseEmbroideryFile } from '../../core/formats/parsers.js';
import { StitchStage } from '../../core/scene/stitch-stage.js';

const $ = selector => document.querySelector(selector);

const appState = {
  data: null,
  selectedItem: null,
  shownStepIndex: -1,
  playbackState: PlaybackState.PAUSED,
  parsedSource: null,
  parsedFileName: '',
  activeLoadToken: 0,
  dragDepth: 0,
  options: {
    focusCurrentStep: true,
    colorByCertainty: false,
    clothPreset: ClothPreset.DESIGN_DEFAULT,
    clothOpacity: DEFAULT_CLOTH_OPACITY,
    showBackTravels: true,
    speedStitchesPerSec: 2,
    readingMode: ReadingMode.HAND
  }
};

function loadDisplayPreferences() {
  try {
    const raw = localStorage.getItem(DISPLAY_PREFS_STORAGE_KEY);
    if (!raw) {
      return;
    }
    const parsed = JSON.parse(raw);
    if (parsed && parsed.clothPreset && CLOTH_CATALOG[parsed.clothPreset]) {
      appState.options.clothPreset = parsed.clothPreset;
    }
    if (parsed && typeof parsed.clothOpacity === 'number' && Number.isFinite(parsed.clothOpacity)) {
      appState.options.clothOpacity = Math.max(0, Math.min(1, parsed.clothOpacity));
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

function saveDisplayPreferences() {
  try {
    localStorage.setItem(DISPLAY_PREFS_STORAGE_KEY, JSON.stringify({
      clothPreset: appState.options.clothPreset,
      clothOpacity: appState.options.clothOpacity
    }));
  } catch {
    // Ignore storage errors.
  }
}

loadDisplayPreferences();

const stageEl = $('#stage');
const stage = new StitchStage({
  containerEl: stageEl,
  stageMode: StageMode.DISPLAY,
  onStitchSelect: item => selectStitch(item)
});
$('#load').remove();

stage.setVisualOptions({
  focusCurrentStep: appState.options.focusCurrentStep,
  colorByCertainty: appState.options.colorByCertainty,
  clothPreset: appState.options.clothPreset,
  clothOpacity: appState.options.clothOpacity,
  showBackTravels: appState.options.showBackTravels,
  renderStyle: RenderStyle.REALISTIC
});

/* ========================================================================
   UI Updates & Selection
   ======================================================================== */

function setStatusMessage(target, text) {
  if (target === MessageTarget.IMPORT) {
    $('#impMsg').textContent = text;
    return;
  }
  $('#msg').textContent = text;
}

function updateHeaderAndMetadata(graph) {
  $('#title').textContent = graph.title || 'Untitled reconstruction';
  $('#sub').textContent = (graph.subtitle ? `${graph.subtitle} · ` : '') + 'Drag to orbit · Scroll or pinch to zoom · Tap or click a stitch';
  $('#tl').max = stage.flatStitches.length;

  const jsonString = JSON.stringify(graph);
  const jsonEditor = $('#json');
  if (jsonString.length < MAX_INLINE_JSON_CHARS) {
    jsonEditor.value = JSON.stringify(graph, null, 1);
    jsonEditor.placeholder = '';
  } else {
    jsonEditor.value = '';
    jsonEditor.placeholder = `This stitch graph is ${(jsonString.length / 1024).toFixed(0)} KB, too large to preview inline. Use Copy or Export to download it.`;
  }

  $('#sampleNote').textContent = graph.source
    ? `Showing ${graph.source.file}: ${stage.flatStitches.length} stitches in ${graph.steps.length} colour blocks (${graph.source.reading} reading). Every stitch starts as “not yet reviewed”; click any stitch to annotate.`
    : 'The flower sprig is an illustrative sample, not a digitized museum object.';
}

function renderStepDetails(stepIndex) {
  const step = appState.data && appState.data.steps[stepIndex];
  if (!step) {
    appState.shownStepIndex = -1;
    $('#stepK').textContent = 'No steps';
    $('#stepT').textContent = '—';
    $('#stepTech').textContent = '';
    $('#stepSw').style.background = '#64748b';
    $('#stepThread').textContent = '';
    $('#stepNote').textContent = '';
    $('#stepEv').textContent = '';
    $('#stepEv').style.display = 'none';
    $('#legend').textContent = '';
    return;
  }

  const starts = stage.stepStartIndices;
  const stepItems = stage.flatStitches.slice(starts[stepIndex], starts[stepIndex + 1]);

  if (stepIndex !== appState.shownStepIndex) {
    appState.shownStepIndex = stepIndex;
    $('#stepK').textContent = `Step ${stepIndex + 1} of ${appState.data.steps.length} · ${stepItems.length} stitches`;
    $('#stepT').textContent = step.title || '';
    $('#stepTech').textContent = step.technique || '';

    const thread = appState.data.threads[step.thread] || {};
    $('#stepSw').style.background = thread.color || '#64748b';
    $('#stepThread').textContent = thread.name || step.thread || '';
    $('#stepNote').textContent = step.note || '';

    const evEl = $('#stepEv');
    evEl.textContent = step.evidence ? `Evidence: ${step.evidence}` : '';
    evEl.style.display = step.evidence ? '' : 'none';

    const legendEl = $('#legend');
    legendEl.textContent = '';
    const counts = {};
    stepItems.forEach(item => {
      counts[item.cert] = (counts[item.cert] || 0) + 1;
    });

    const bar = document.createElement('div');
    bar.className = 'certainty-bar';
    bar.setAttribute('role', 'img');
    const summaryParts = [];

    for (const key in CERTAINTY_META) {
      if (key === Certainty.UNREVIEWED && !counts[key]) {
        continue;
      }

      const count = counts[key] || 0;
      summaryParts.push(`${count} ${CERTAINTY_META[key].label.toLowerCase()}`);

      const row = document.createElement('div');
      row.className = 'certainty-row';
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.setAttribute('aria-hidden', 'true');
      swatch.style.background = CERTAINTY_META[key].color;

      const label = document.createElement('b');
      label.textContent = CERTAINTY_META[key].label;

      const countSpan = document.createElement('span');
      countSpan.textContent = String(count);

      row.append(swatch, label, countSpan);
      legendEl.append(row);

      if (count) {
        const segment = document.createElement('i');
        segment.style.cssText = `flex:${count};background:${CERTAINTY_META[key].color}`;
        bar.append(segment);
      }
    }

    bar.setAttribute('aria-label', `Certainty breakdown: ${summaryParts.join(', ')}`);
    legendEl.append(bar);

    document.querySelectorAll('#steps button').forEach((btn, idx) => {
      const isCurrent = idx === stepIndex;
      btn.classList.toggle('cur', isCurrent);
      if (isCurrent) {
        btn.setAttribute('aria-current', 'step');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
  }

  document.querySelectorAll('#ticks button').forEach((btn, idx) => {
    const isCurrent = idx === stepIndex;
    btn.classList.toggle('cur', isCurrent);
    btn.classList.toggle('done', stage.progress >= starts[idx + 1]);
    if (isCurrent) {
      btn.setAttribute('aria-current', 'step');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
}

function syncTimelineUi(progressValue, currentStep) {
  const total = stage.flatStitches.length;
  $('#tl').value = progressValue;
  $('#count').textContent = `Stitch ${Math.min(total, Math.ceil(progressValue))} / ${total}`;
  renderStepDetails(currentStep);
}

function applyProgress(progressValue, syncMode) {
  const result = stage.setProgress(progressValue, syncMode);
  if (result) {
    syncTimelineUi(stage.progress, result.currentStep);
  }
}

function buildStepNavigation() {
  const listEl = $('#steps');
  const ticksEl = $('#ticks');
  listEl.textContent = '';
  ticksEl.textContent = '';
  appState.shownStepIndex = -1;

  appState.data.steps.forEach((step, idx) => {
    const stitchCount = stage.stepStartIndices[idx + 1] - stage.stepStartIndices[idx];

    const li = document.createElement('li');
    const stepBtn = document.createElement('button');
    stepBtn.type = 'button';

    const numSpan = document.createElement('span');
    numSpan.className = 'step-num';
    numSpan.textContent = String(idx + 1);

    const titleSpan = document.createElement('span');
    titleSpan.className = 'step-name';
    titleSpan.textContent = step.title || 'Step';
    const techSmall = document.createElement('small');
    techSmall.textContent = step.technique || '';
    titleSpan.append(techSmall);

    const countSpan = document.createElement('span');
    countSpan.className = 'step-count';
    countSpan.textContent = String(stitchCount);

    stepBtn.append(numSpan, titleSpan, countSpan);
    stepBtn.onclick = () => jumpToStep(idx);
    li.append(stepBtn);
    listEl.append(li);

    const tickBtn = document.createElement('button');
    tickBtn.type = 'button';
    tickBtn.style.flexGrow = String(Math.max(1, stitchCount));
    tickBtn.title = `${idx + 1}. ${step.title || ''}`;
    tickBtn.setAttribute('aria-label', `Jump to step ${idx + 1}: ${step.title || 'Step'} (${stitchCount} stitches)`);
    tickBtn.textContent = step.title || '';
    tickBtn.onclick = () => jumpToStep(idx);
    ticksEl.append(tickBtn);
  });
}

function setPlaybackState(nextState) {
  const isPlaying = nextState === PlaybackState.PLAYING && stage.flatStitches.length > 0;
  appState.playbackState = isPlaying ? PlaybackState.PLAYING : PlaybackState.PAUSED;

  if (isPlaying && stage.progress >= stage.flatStitches.length) {
    applyProgress(0, SyncMode.FORCE);
  }

  $('#playLabel').textContent = isPlaying ? 'Pause' : 'Play';
  $('#play').setAttribute('aria-label', isPlaying ? 'Pause playback' : 'Play playback');
  $('#playIconPlay').hidden = isPlaying;
  $('#playIconPause').hidden = !isPlaying;
}

function jumpToStep(stepIndex) {
  setPlaybackState(PlaybackState.PAUSED);
  const clamped = Math.max(0, Math.min(stepIndex, stage.stepStartIndices.length - 2));
  applyProgress(stage.stepStartIndices[clamped] || 0, SyncMode.FORCE);
}

function selectStitch(item) {
  const bodyEl = $('#selBody');
  const actionsEl = $('#selAct');
  bodyEl.textContent = '';
  actionsEl.textContent = '';

  appState.selectedItem = item || null;
  stage.highlightStitch(
    appState.selectedItem,
    appState.selectedItem ? HighlightState.HIGHLIGHTED : HighlightState.NORMAL
  );

  if (!appState.selectedItem) {
    bodyEl.className = 'selected-empty';
    bodyEl.textContent = 'Tap or click any stitch in the 3D view to inspect and annotate its record.';
    actionsEl.hidden = true;
    return;
  }

  bodyEl.className = '';
  const sel = appState.selectedItem;

  const lengthMm = sel.st.front.reduce(
    (sum, pt, idx, arr) => (idx ? sum + Math.hypot(pt[0] - arr[idx - 1][0], pt[1] - arr[idx - 1][1]) : 0),
    0
  );

  const dl = document.createElement('dl');
  dl.className = 'selected-grid';
  const rows = [
    ['Stitch', `#${sel.idx + 1} (step ${sel.si + 1}, no. ${sel.k + 1})`],
    ['Technique', sel.s.technique || '—'],
    ['Thread', sel.th.name || sel.tk],
    ['Length', `${lengthMm.toFixed(1)} mm`],
    ['Certainty', CERTAINTY_META[sel.cert].label]
  ];
  if (sel.st.note) {
    rows.push(['Note', sel.st.note]);
  }

  rows.forEach(([key, val]) => {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = key;
    dd.textContent = val;
    dl.append(dt, dd);
  });
  bodyEl.append(dl);

  const stitchHeading = document.createElement('span');
  stitchHeading.className = 'action-heading';
  stitchHeading.textContent = 'Mark this stitch as:';
  actionsEl.append(stitchHeading);

  EDITABLE_CERTAINTIES.forEach(certKey => {
    const btn = document.createElement('button');
    btn.type = 'button';
    const sw = document.createElement('span');
    sw.className = 'swatch';
    sw.setAttribute('aria-hidden', 'true');
    sw.style.background = CERTAINTY_META[certKey].color;
    btn.append(sw, CERTAINTY_META[certKey].label);
    btn.setAttribute('aria-pressed', String(sel.cert === certKey));
    btn.onclick = () => markCertainty(certKey, MarkScope.SINGLE_STITCH);
    actionsEl.append(btn);
  });

  const stepHeading = document.createElement('span');
  stepHeading.className = 'action-heading';
  stepHeading.textContent = 'Or mark the entire step:';
  actionsEl.append(stepHeading);

  EDITABLE_CERTAINTIES.forEach(certKey => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `${CERTAINTY_META[certKey].label} (step)`;
    btn.onclick = () => markCertainty(certKey, MarkScope.WHOLE_STEP);
    actionsEl.append(btn);
  });

  actionsEl.hidden = false;
}

function mountGraph(graph, buildMode) {
  appState.data = graph;
  stage.loadGraph(graph, buildMode);
  updateHeaderAndMetadata(graph);
  buildStepNavigation();
  selectStitch(null);
  applyProgress(stage.progress, SyncMode.FORCE);
}

function markCertainty(certKey, scope) {
  if (!appState.selectedItem) {
    return;
  }

  const selectedIdx = appState.selectedItem.idx;
  if (scope === MarkScope.WHOLE_STEP) {
    appState.selectedItem.s.stitches.forEach(st => {
      st.certainty = certKey;
    });
  } else {
    appState.selectedItem.st.certainty = certKey;
  }

  mountGraph(appState.data, BuildMode.KEEP_CAMERA);
  selectStitch(stage.flatStitches[selectedIdx] || null);
}

/* ========================================================================
   File Loading, Exporting & Bundled Designs
   ======================================================================== */

function setSpeedForStitchCount(count) {
  const options = [...$('#speed').options].map(opt => +opt.value);
  const desired = Math.max(0.5, count / TARGET_PLAYBACK_SECONDS);
  let best = options[0];

  for (const opt of options) {
    if (Math.abs(Math.log(opt / desired)) < Math.abs(Math.log(best / desired))) {
      best = opt;
    }
  }

  appState.options.speedStitchesPerSec = best;
  $('#speed').value = String(best);
}

function applyParsedEmbroidery(statusMode) {
  const graph = convertMachineDataToGraph(
    appState.parsedSource,
    appState.parsedFileName,
    appState.options.readingMode
  );
  mountGraph(graph, BuildMode.RESET_CAMERA);
  setSpeedForStitchCount(stage.flatStitches.length);
  $('#rot').disabled = false;

  if (statusMode === StatusMode.VERBOSE) {
    const paletteNote = appState.parsedSource.threads
      ? ''
      : ' (no colours in this format, so placeholder colours are used)';
    setStatusMessage(
      MessageTarget.IMPORT,
      `Opened ${appState.parsedFileName}: ${stage.flatStitches.length} stitches, ${graph.steps.length} colour blocks${paletteNote}.`
    );
  }
}

function loadStitchGraphText(text, target) {
  try {
    const parsed = JSON.parse(text);
    validateStitchGraph(parsed);
    appState.parsedSource = null;
    appState.parsedFileName = '';
    $('#rot').disabled = true;

    if (target === MessageTarget.IMPORT) {
      $('#design').value = '';
      $('#credit').textContent = '';
    }

    mountGraph(parsed, BuildMode.RESET_CAMERA);
    setSpeedForStitchCount(stage.flatStitches.length);
    setStatusMessage(
      target,
      `Loaded ${stage.flatStitches.length} stitches in ${parsed.steps.length} steps.`
    );
  } catch (err) {
    setStatusMessage(target, `Could not load: ${err.message}`);
  }
}

async function openUploadedFile(file) {
  if (!file) {
    return;
  }

  setStatusMessage(MessageTarget.IMPORT, `Reading ${file.name}…`);
  try {
    if (/\.json$/i.test(file.name)) {
      loadStitchGraphText(await file.text(), MessageTarget.IMPORT);
      return;
    }

    appState.parsedSource = parseEmbroideryFile(file.name, await file.arrayBuffer());
    appState.parsedFileName = file.name;
    $('#design').value = '';
    $('#credit').textContent = '';
    applyParsedEmbroidery(StatusMode.VERBOSE);
  } catch (err) {
    setStatusMessage(MessageTarget.IMPORT, `Could not open ${file.name}: ${err.message}`);
  }
}

function exportCurrentGraphJson() {
  if (!appState.data) {
    return;
  }

  const baseName = (appState.data.title || 'reconstruction')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'reconstruction';

  const blob = new Blob([JSON.stringify(appState.data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${baseName}.stitch-graph.json`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  setStatusMessage(MessageTarget.JSON_PANEL, `Exported ${anchor.download}.`);
}

async function loadBundledDesign(designId) {
  const requestToken = ++appState.activeLoadToken;
  setPlaybackState(PlaybackState.PAUSED);

  const selectEl = $('#design');
  selectEl.value = designId;
  const creditEl = $('#credit');

  if (designId === 'sample') {
    appState.parsedSource = null;
    appState.parsedFileName = '';
    $('#rot').disabled = true;
    creditEl.textContent = '';
    mountGraph(buildIllustrativeSample(), BuildMode.RESET_CAMERA);
    applyProgress((stage.stepStartIndices[3] || 0) + 5, SyncMode.FORCE);
    setStatusMessage(MessageTarget.IMPORT, '');
    return;
  }

  const design = BUNDLED_DESIGNS.find(item => item.id === designId);
  if (!design) {
    return;
  }

  setStatusMessage(MessageTarget.IMPORT, `Loading ${design.label}…`);

  try {
    const response = await fetch(`${design.file}.b64.txt`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const b64Text = await response.text();
    if (requestToken !== appState.activeLoadToken) {
      return;
    }

    const buffer = decodeBase64ToArrayBuffer(b64Text);
    const parsed = parseEmbroideryFile(design.file, buffer);
    parsed.threads = design.colours.map(([color, name]) => ({ color, name }));
    parsed.title = design.label;
    parsed.credit = BUNDLED_ATTRIBUTION.credit;
    parsed.creditUrl = BUNDLED_ATTRIBUTION.url;
    parsed.terms = BUNDLED_ATTRIBUTION.terms;

    appState.parsedSource = parsed;
    appState.parsedFileName = design.orig;
    applyParsedEmbroidery(StatusMode.QUIET);

    applyProgress(Math.round(stage.flatStitches.length * 0.4), SyncMode.FORCE);
    setStatusMessage(MessageTarget.IMPORT, '');

    creditEl.textContent = '';
    creditEl.append('Real data: one of five designs in the Chicago History Museum’s free ');
    const link = document.createElement('a');
    link.href = BUNDLED_ATTRIBUTION.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Historical Florals';
    creditEl.append(
      link,
      ' pack, digitized by Sewstine from an 18th-century robe à la française. Stitch geometry from DST, colours from PES. Personal, noncommercial use only.'
    );
  } catch (err) {
    if (requestToken !== appState.activeLoadToken) {
      return;
    }
    setStatusMessage(
      MessageTarget.IMPORT,
      `Could not load ${design.label} (${err.message}). Showing the sample instead.`
    );
    loadBundledDesign('sample');
  }
}

/* ========================================================================
   Theme & Event Bindings
   ======================================================================== */

function applyTheme(mode) {
  document.documentElement.setAttribute('data-theme', mode);
  const toggleBtn = $('#themeToggle');
  const isLight = mode === ThemeMode.LIGHT;
  toggleBtn.textContent = isLight ? 'Dark UI' : 'Light UI';
  toggleBtn.setAttribute('aria-label', isLight ? 'Switch to dark interface' : 'Switch to light interface');
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

(function initTheme() {
  let saved = ThemeMode.DARK;
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === ThemeMode.LIGHT || stored === ThemeMode.DARK) {
      saved = stored;
    }
  } catch {
    // Ignore storage errors.
  }
  applyTheme(saved);
})();

$('#themeToggle').onclick = () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === ThemeMode.LIGHT ? ThemeMode.DARK : ThemeMode.LIGHT);
};

document.querySelectorAll('.camera-group button[data-v]').forEach(btn => {
  btn.onclick = () => {
    const view = btn.dataset.v;
    if (view === CameraView.RESET) {
      stage.setCameraPreset(CameraView.RESET, CameraMotion.INSTANT);
      document.querySelectorAll('.camera-group button[data-v]').forEach(other => {
        other.setAttribute('aria-pressed', String(other.dataset.v === CameraView.FRONT));
      });
      return;
    }

    document.querySelectorAll('.camera-group button[data-v]').forEach(other => {
      other.setAttribute('aria-pressed', String(other === btn));
    });

    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    stage.setCameraPreset(view, prefersReducedMotion ? CameraMotion.INSTANT : CameraMotion.SMOOTH);

    if (view === CameraView.BACK && !appState.options.showBackTravels) {
      appState.options.showBackTravels = true;
      $('#backOn').checked = true;
      stage.setVisualOptions({ showBackTravels: true });
    }
  };
});

$('#play').onclick = () => {
  setPlaybackState(
    appState.playbackState === PlaybackState.PLAYING
      ? PlaybackState.PAUSED
      : PlaybackState.PLAYING
  );
};

$('#prev').onclick = () => {
  setPlaybackState(PlaybackState.PAUSED);
  applyProgress(Math.max(0, Math.ceil(stage.progress) - 1), SyncMode.FORCE);
};

$('#next').onclick = () => {
  setPlaybackState(PlaybackState.PAUSED);
  applyProgress(Math.min(stage.flatStitches.length, Math.floor(stage.progress) + 1), SyncMode.FORCE);
};

$('#prevS').onclick = () => {
  const s = stage.stepIndexOfStitch(Math.max(0, Math.ceil(stage.progress) - 1));
  jumpToStep(stage.progress > stage.stepStartIndices[s] ? s : s - 1);
};

$('#nextS').onclick = () => {
  const s = stage.stepIndexOfStitch(Math.floor(stage.progress));
  if (s + 1 < stage.stepStartIndices.length - 1) {
    jumpToStep(s + 1);
    return;
  }
  setPlaybackState(PlaybackState.PAUSED);
  applyProgress(stage.flatStitches.length, SyncMode.FORCE);
};

$('#tl').oninput = e => {
  setPlaybackState(PlaybackState.PAUSED);
  applyProgress(+e.target.value, SyncMode.FORCE);
};

$('#speed').onchange = e => {
  appState.options.speedStitchesPerSec = +e.target.value;
};

$('#focus').onchange = e => {
  appState.options.focusCurrentStep = e.target.checked;
  stage.setVisualOptions({ focusCurrentStep: appState.options.focusCurrentStep });
};

$('#certMode').onchange = e => {
  appState.options.colorByCertainty = e.target.checked;
  stage.setVisualOptions({ colorByCertainty: appState.options.colorByCertainty });
};

function syncClothUi() {
  const transparencyPct = Math.round((1 - appState.options.clothOpacity) * 100);
  $('#clothSelect').value = appState.options.clothPreset;
  $('#clothTransparency').value = String(transparencyPct);
  $('#clothTransparencyVal').textContent = `${transparencyPct}%`;
}

(function initClothControls() {
  const selectEl = $('#clothSelect');
  CLOTH_PRESET_ORDER.forEach(presetId => {
    const spec = CLOTH_CATALOG[presetId];
    const opt = document.createElement('option');
    opt.value = presetId;
    opt.textContent = spec.label;
    selectEl.append(opt);
  });

  syncClothUi();

  selectEl.onchange = () => {
    const preset = selectEl.value;
    const spec = CLOTH_CATALOG[preset];
    if (!spec) {
      return;
    }
    appState.options.clothPreset = preset;
    appState.options.clothOpacity = spec.defaultOpacity;
    syncClothUi();
    saveDisplayPreferences();
    stage.setVisualOptions({
      clothPreset: appState.options.clothPreset,
      clothOpacity: appState.options.clothOpacity
    });
  };

  $('#clothTransparency').oninput = e => {
    appState.options.clothOpacity = 1 - Number(e.target.value) / 100;
    syncClothUi();
    saveDisplayPreferences();
    stage.setVisualOptions({ clothOpacity: appState.options.clothOpacity });
  };
})();

$('#backOn').onchange = e => {
  appState.options.showBackTravels = e.target.checked;
  stage.setVisualOptions({ showBackTravels: appState.options.showBackTravels });
};

document.addEventListener('keydown', e => {
  const target = e.target;
  if (!target) {
    return;
  }

  if (e.code === 'Space') {
    if (target.closest('textarea, input:not([type="range"]), select, button, summary, a')) {
      return;
    }
    e.preventDefault();
    setPlaybackState(
      appState.playbackState === PlaybackState.PLAYING
        ? PlaybackState.PAUSED
        : PlaybackState.PLAYING
    );
    return;
  }

  if (target.closest('textarea, input, select')) {
    return;
  }

  if (e.key === 'ArrowRight') {
    e.preventDefault();
    (e.shiftKey ? $('#nextS') : $('#next')).click();
    return;
  }

  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    (e.shiftKey ? $('#prevS') : $('#prev')).click();
  }
});

const handleEmbroideryInput = e => {
  openUploadedFile(e.target.files[0]);
  e.target.value = '';
};

$('#embFile').onchange = handleEmbroideryInput;
$('#topFile').onchange = handleEmbroideryInput;

$('#hand').onchange = e => {
  appState.options.readingMode = e.target.checked ? ReadingMode.HAND : ReadingMode.MACHINE;
  if (appState.parsedSource) {
    applyParsedEmbroidery(StatusMode.QUIET);
  }
};

$('#rot').onclick = () => {
  if (!appState.parsedSource) {
    return;
  }
  appState.parsedSource.blocks.forEach(block => {
    block.runs = block.runs.map(run => run.map(([x, y]) => [y, -x]));
  });
  applyParsedEmbroidery(StatusMode.QUIET);
};

$('#loadJ').onclick = () => loadStitchGraphText($('#json').value, MessageTarget.JSON_PANEL);

$('#copyJ').onclick = async () => {
  const text = $('#json').value || JSON.stringify(appState.data);
  try {
    await navigator.clipboard.writeText(text);
    setStatusMessage(MessageTarget.JSON_PANEL, 'Copied JSON to clipboard.');
  } catch {
    setStatusMessage(MessageTarget.JSON_PANEL, 'Copy was blocked by the browser.');
  }
};

$('#exportJ').onclick = exportCurrentGraphJson;

$('#file').onchange = e => {
  const file = e.target.files[0];
  if (file) {
    file.text().then(text => loadStitchGraphText(text, MessageTarget.JSON_PANEL));
  }
  e.target.value = '';
};

window.addEventListener('dragenter', e => {
  e.preventDefault();
  appState.dragDepth++;
  document.body.classList.add('dragover');
});

window.addEventListener('dragleave', () => {
  if (--appState.dragDepth <= 0) {
    appState.dragDepth = 0;
    document.body.classList.remove('dragover');
  }
});

window.addEventListener('dragover', e => e.preventDefault());

window.addEventListener('drop', e => {
  e.preventDefault();
  appState.dragDepth = 0;
  document.body.classList.remove('dragover');
  openUploadedFile(e.dataTransfer.files[0]);
});

/* ========================================================================
   Initialization & Animation Tick
   ======================================================================== */

(function populateDesignPicker() {
  const selectEl = $('#design');
  const appendOption = (value, text) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = text;
    selectEl.append(opt);
  };

  BUNDLED_DESIGNS.forEach(design => {
    appendOption(design.id, `${design.label} · ${design.stitches.toLocaleString('en')} machine stitches`);
  });
  appendOption('sample', 'Illustrative sample (invented)');

  const customOpt = document.createElement('option');
  customOpt.value = '';
  customOpt.textContent = 'Custom uploaded file';
  customOpt.hidden = true;
  selectEl.append(customOpt);

  selectEl.onchange = () => loadBundledDesign(selectEl.value);
})();

stage.startLoop(dt => {
  if (appState.playbackState !== PlaybackState.PLAYING) {
    return;
  }

  const nextProgress = Math.min(
    stage.flatStitches.length,
    stage.progress + dt * appState.options.speedStitchesPerSec
  );
  applyProgress(nextProgress, SyncMode.IF_CHANGED);

  if (nextProgress >= stage.flatStitches.length) {
    setPlaybackState(PlaybackState.PAUSED);
  }
});

mountGraph(buildIllustrativeSample(), BuildMode.RESET_CAMERA);
applyProgress((stage.stepStartIndices[3] || 0) + 5, SyncMode.FORCE);
loadBundledDesign('flower-spray-3');
