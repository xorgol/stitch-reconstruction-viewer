/**
 * Layer 3: Direction B Interactive Embroidery Tutorial controller.
 * Manages hands-busy stitch looping, macro auto-camera, left-handed mirroring,
 * coaching instructions, prep checklists, and localStorage progress persistence.
 */

import {
  BuildMode,
  CLOTH_CATALOG,
  CLOTH_PRESET_ORDER,
  CameraFollowMode,
  CameraMotion,
  CameraView,
  ClothPreset,
  DEFAULT_CLOTH_OPACITY,
  Handedness,
  KinematicsPhase,
  LessonCategory,
  LoopMode,
  OverlayState,
  PlaybackState,
  RenderStyle,
  StageMode,
  SyncMode,
  THEME_STORAGE_KEY,
  TUTORIAL_LOOP_PAUSE_SECONDS,
  TUTORIAL_PREFS_STORAGE_KEY,
  TUTORIAL_PROGRESS_STORAGE_KEY,
  ThemeMode
} from '../../core/constants.js';
import { mirrorGraphHorizontally } from '../../core/formats/graph.js';
import { StitchStage } from '../../core/scene/stitch-stage.js';
import {
  TUTORIAL_LESSONS,
  getLessonById,
  resolveLessonGraph
} from '../../core/tutorials/lessons.js';

const $ = selector => document.querySelector(selector);

const INITIAL_STITCH_OFFSET = 0.01;
const LOOP_RESET_EPSILON = 0.995;
const LOOP_HOLD_T = 0.999;
const PHASE_SCRUB_SCALE = 1000;
const ScrubDragState = Object.freeze({
  IDLE: 'idle',
  DRAGGING: 'dragging'
});

const tutorialState = {
  lesson: TUTORIAL_LESSONS[0],
  activeGraph: null,
  activeLoadToken: 0,
  activeStitchIndex: 0,
  localT: INITIAL_STITCH_OFFSET,
  loopPauseRemaining: 0,
  playbackState: PlaybackState.PLAYING,
  scrubDragState: ScrubDragState.IDLE,
  loopMode: LoopMode.SINGLE_STITCH,
  cameraFollowMode: CameraFollowMode.AUTO_MACRO,
  handedness: Handedness.RIGHT,
  renderStyle: RenderStyle.CLARITY,
  clothPreset: ClothPreset.DESIGN_DEFAULT,
  clothOpacity: DEFAULT_CLOTH_OPACITY,
  transferVisibility: OverlayState.VISIBLE,
  holeMarkerVisibility: OverlayState.VISIBLE,
  speedStitchesPerSec: 0.42,
  progressByLesson: {},
  shownStepIndex: -1
};

function loadSavedStorage() {
  try {
    const rawProgress = localStorage.getItem(TUTORIAL_PROGRESS_STORAGE_KEY);
    if (rawProgress) {
      const parsed = JSON.parse(rawProgress);
      if (parsed && typeof parsed === 'object') {
        tutorialState.progressByLesson = parsed.lessons || {};
        if (parsed.activeLessonId) {
          tutorialState.lesson = getLessonById(parsed.activeLessonId);
        }
      }
    }

    const rawPrefs = localStorage.getItem(TUTORIAL_PREFS_STORAGE_KEY);
    if (rawPrefs) {
      const prefs = JSON.parse(rawPrefs);
      if (prefs.handedness === Handedness.LEFT || prefs.handedness === Handedness.RIGHT) {
        tutorialState.handedness = prefs.handedness;
      }
      if (prefs.renderStyle === RenderStyle.REALISTIC || prefs.renderStyle === RenderStyle.CLARITY) {
        tutorialState.renderStyle = prefs.renderStyle;
      }
      if (typeof prefs.speedStitchesPerSec === 'number') {
        tutorialState.speedStitchesPerSec = prefs.speedStitchesPerSec;
      }
      if (prefs.clothPreset && CLOTH_CATALOG[prefs.clothPreset]) {
        tutorialState.clothPreset = prefs.clothPreset;
      }
      if (typeof prefs.clothOpacity === 'number' && Number.isFinite(prefs.clothOpacity)) {
        tutorialState.clothOpacity = Math.max(0, Math.min(1, prefs.clothOpacity));
      }
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

function saveProgress() {
  try {
    const lessonId = tutorialState.lesson.id;
    const prevRecord = tutorialState.progressByLesson[lessonId] || { checkedPrepIds: [] };
    tutorialState.progressByLesson[lessonId] = {
      ...prevRecord,
      stitchIndex: tutorialState.activeStitchIndex
    };
    localStorage.setItem(TUTORIAL_PROGRESS_STORAGE_KEY, JSON.stringify({
      activeLessonId: lessonId,
      lessons: tutorialState.progressByLesson
    }));
  } catch {
    // Ignore storage errors.
  }
}

function savePreferences() {
  try {
    localStorage.setItem(TUTORIAL_PREFS_STORAGE_KEY, JSON.stringify({
      handedness: tutorialState.handedness,
      renderStyle: tutorialState.renderStyle,
      speedStitchesPerSec: tutorialState.speedStitchesPerSec,
      clothPreset: tutorialState.clothPreset,
      clothOpacity: tutorialState.clothOpacity
    }));
  } catch {
    // Ignore storage errors.
  }
}

const stageEl = $('#stage');
const stage = new StitchStage({
  containerEl: stageEl,
  stageMode: StageMode.TUTORIAL,
  onCameraManualControl: () => {
    tutorialState.cameraFollowMode = CameraFollowMode.FREE;
    syncCameraButtons(null);
  }
});
$('#load').remove();

/* ========================================================================
   UI Rendering & Synchronization
   ======================================================================== */

function syncCameraButtons(activeCamId) {
  document.querySelectorAll('.camera-group button[data-cam]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.cam === activeCamId));
  });
}

function updatePhaseCue(snapshot) {
  const badgeEl = $('#phaseBadge');
  const textEl = $('#phaseText');
  const formulaEl = $('#formulaPill');
  const scrubEl = $('#phaseScrub');
  const scrubLabels = document.querySelectorAll('#phaseScrubLabels span[data-phase]');

  if (tutorialState.scrubDragState === ScrubDragState.IDLE && scrubEl) {
    scrubEl.value = String(Math.round(tutorialState.localT * PHASE_SCRUB_SCALE));
  }

  if (!snapshot || !snapshot.kinematics) {
    badgeEl.classList.remove('phase-badge--cinch');
    scrubLabels.forEach(el => el.classList.remove('is-active'));
    if (formulaEl) {
      formulaEl.hidden = true;
    }

    if (tutorialState.activeStitchIndex >= stage.flatStitches.length && stage.flatStitches.length > 0) {
      badgeEl.textContent = 'Done';
      textEl.textContent = 'Lesson complete! Switch to Realistic finish or choose the next drill.';
      return;
    }
    badgeEl.textContent = 'Ready';
    textEl.textContent = 'Press Play or Got It · Next Stitch to begin.';
    return;
  }

  const kin = snapshot.kinematics;
  const isCinch = kin.phase === KinematicsPhase.CINCH;
  badgeEl.classList.toggle('phase-badge--cinch', isCinch);
  badgeEl.textContent = isCinch
    ? `4 / 4 · Cinch ${Math.round(kin.cinchTension * 100)}%`
    : `${kin.phaseIndex} / 4`;
  textEl.textContent = kin.phaseCue;

  scrubLabels.forEach(el => {
    el.classList.toggle('is-active', el.dataset.phase === kin.phase);
  });

  if (formulaEl) {
    if (kin.formulaLabel) {
      formulaEl.textContent = kin.formulaLabel;
      formulaEl.hidden = false;
    } else {
      formulaEl.hidden = true;
    }
  }
}

function renderCoachingCard(stepIndex) {
  const graph = tutorialState.activeGraph;
  const step = graph && graph.steps[stepIndex];
  if (!step) {
    return;
  }

  const starts = stage.stepStartIndices;
  const stepStitchCount = starts[stepIndex + 1] - starts[stepIndex];

  if (stepIndex !== tutorialState.shownStepIndex) {
    tutorialState.shownStepIndex = stepIndex;
    $('#coachStepLabel').textContent = `Step ${stepIndex + 1} of ${graph.steps.length} · ${stepStitchCount} stitches`;
    $('#difficultyBadge').textContent = `${tutorialState.lesson.difficulty} · ~${tutorialState.lesson.estimatedMinutes} min`;
    $('#stepTitle').textContent = step.title || '';
    $('#stepTechnique').textContent = step.technique || '';

    const thread = graph.threads[step.thread] || {};
    const strandSuffix = thread.strands ? ` · ${thread.strands} strand${thread.strands > 1 ? 's' : ''}` : '';
    $('#threadSwatch').style.background = thread.color || '#64748b';
    $('#threadMeta').textContent = `${thread.name || step.thread}${strandSuffix}`;
    $('#stepCoaching').textContent = step.note || '';

    const mistakeBox = $('#mistakeCallout');
    if (step.commonMistake) {
      $('#mistakeText').textContent = step.commonMistake;
      mistakeBox.hidden = false;
    } else {
      mistakeBox.hidden = true;
    }

    document.querySelectorAll('#roadmapList button').forEach((btn, idx) => {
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

function renderPrepChecklist() {
  const lesson = tutorialState.lesson;
  const prep = lesson.prep;
  const saved = tutorialState.progressByLesson[lesson.id] || { checkedPrepIds: [] };
  const checkedSet = new Set(saved.checkedPrepIds || []);

  const specsEl = $('#prepSpecs');
  specsEl.textContent = '';
  const rows = [
    ['Fabric', prep.fabric],
    ['Hoop', prep.hoop],
    ['Needle', prep.needle],
    ['Thread', prep.strands]
  ];
  rows.forEach(([key, val]) => {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = key;
    dd.textContent = val;
    specsEl.append(dt, dd);
  });

  const listEl = $('#prepChecklist');
  listEl.textContent = '';

  const updatePrepCount = () => {
    const doneCount = prep.materials.filter(item => checkedSet.has(item.id)).length;
    $('#prepProgressText').textContent = `${doneCount} / ${prep.materials.length} ready`;
  };

  prep.materials.forEach(item => {
    const li = document.createElement('li');
    const label = document.createElement('label');
    if (checkedSet.has(item.id)) {
      label.classList.add('prep-item-done');
    }

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = checkedSet.has(item.id);
    checkbox.onchange = () => {
      if (checkbox.checked) {
        checkedSet.add(item.id);
      } else {
        checkedSet.delete(item.id);
      }
      label.classList.toggle('prep-item-done', checkbox.checked);

      const prevRecord = tutorialState.progressByLesson[lesson.id] || {};
      tutorialState.progressByLesson[lesson.id] = {
        ...prevRecord,
        stitchIndex: tutorialState.activeStitchIndex,
        checkedPrepIds: Array.from(checkedSet)
      };
      saveProgress();
      updatePrepCount();
    };

    const textWrap = document.createElement('div');
    textWrap.className = 'prep-item-text';
    const titleEl = document.createElement('strong');
    titleEl.textContent = item.label;
    const detailEl = document.createElement('span');
    detailEl.textContent = item.detail;
    textWrap.append(titleEl, detailEl);

    label.append(checkbox, textWrap);
    li.append(label);
    listEl.append(li);
  });

  updatePrepCount();
}

function buildRoadmapAndTicks() {
  const listEl = $('#roadmapList');
  const ticksEl = $('#ticks');
  listEl.textContent = '';
  ticksEl.textContent = '';
  tutorialState.shownStepIndex = -1;

  tutorialState.activeGraph.steps.forEach((step, idx) => {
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
    stepBtn.onclick = () => jumpToStitch(stage.stepStartIndices[idx]);
    li.append(stepBtn);
    listEl.append(li);

    const tickBtn = document.createElement('button');
    tickBtn.type = 'button';
    tickBtn.style.flexGrow = String(Math.max(1, stitchCount));
    tickBtn.title = `${idx + 1}. ${step.title || ''}`;
    tickBtn.textContent = step.title || '';
    tickBtn.onclick = () => jumpToStitch(stage.stepStartIndices[idx]);
    ticksEl.append(tickBtn);
  });
}

function syncTransportUi(snapshot) {
  const total = stage.flatStitches.length;
  const displayIdx = Math.min(total, tutorialState.activeStitchIndex + 1);
  $('#stitchCount').textContent = total > 0
    ? `Stitch ${displayIdx} / ${total}`
    : 'Stitch 0 / 0';

  const isLastStitch = tutorialState.activeStitchIndex >= total - 1;
  $('#nextCtaLabel').textContent = isLastStitch ? 'Finish Lesson' : 'Got It · Next Stitch';

  const isLooping = tutorialState.loopMode === LoopMode.SINGLE_STITCH;
  $('#loopToggle').setAttribute('aria-pressed', String(isLooping));
  $('#loopLabel').textContent = isLooping ? 'Looping' : 'Continuous';

  const isPlaying = tutorialState.playbackState === PlaybackState.PLAYING;
  $('#playPauseLabel').textContent = isPlaying ? 'Pause' : 'Play';

  if (snapshot) {
    renderCoachingCard(snapshot.currentStep);
    updatePhaseCue(snapshot);
  }
}

function applyStageProgress(syncMode) {
  const total = stage.flatStitches.length;
  const rawProgress = Math.min(total, tutorialState.activeStitchIndex + tutorialState.localT);
  const snapshot = stage.setProgress(rawProgress, syncMode);
  if (snapshot) {
    syncTransportUi(snapshot);
  }
}

function jumpToStitch(stitchIndex) {
  const total = stage.flatStitches.length;
  const clamped = Math.max(0, Math.min(total, stitchIndex));
  tutorialState.activeStitchIndex = clamped;
  tutorialState.localT = clamped < total ? INITIAL_STITCH_OFFSET : 0;
  tutorialState.loopPauseRemaining = 0;
  tutorialState.playbackState = clamped < total ? PlaybackState.PLAYING : PlaybackState.PAUSED;

  if (tutorialState.cameraFollowMode === CameraFollowMode.AUTO_MACRO) {
    stage.setCameraFollowMode(CameraFollowMode.AUTO_MACRO);
  }

  saveProgress();
  applyStageProgress(SyncMode.FORCE);
}

async function browserFetchText(relativePath) {
  const response = await fetch(relativePath);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} loading ${relativePath}`);
  }
  return response.text();
}

function renderLessonAttribution(attribution) {
  const el = $('#lessonAttribution');
  if (!el) {
    return;
  }

  if (!attribution) {
    el.textContent = '';
    el.hidden = true;
    return;
  }

  el.textContent = '';
  const sourceLabel = document.createElement('span');
  sourceLabel.textContent = 'Archive source: ';
  const link = document.createElement('a');
  link.href = attribution.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = attribution.credit;
  const termsText = document.createElement('span');
  termsText.textContent = ` · ${attribution.terms}`;

  el.append(sourceLabel, link, termsText);
  el.hidden = false;
}

async function loadLesson(lessonId, buildMode) {
  const loadToken = ++tutorialState.activeLoadToken;
  const lesson = getLessonById(lessonId);
  tutorialState.lesson = lesson;

  $('#lessonSelect').value = lesson.id;
  $('#lessonTitle').textContent = lesson.title;
  $('#lessonSub').textContent = lesson.graph ? lesson.subtitle : 'Loading museum stitch data…';

  let rawGraph;
  try {
    rawGraph = await resolveLessonGraph(lesson, browserFetchText);
  } catch (err) {
    if (loadToken !== tutorialState.activeLoadToken) {
      return;
    }
    $('#lessonSub').textContent = `Could not load lesson (${err.message}).`;
    return;
  }

  if (loadToken !== tutorialState.activeLoadToken) {
    return;
  }

  $('#lessonSub').textContent = lesson.subtitle;
  tutorialState.activeGraph = tutorialState.handedness === Handedness.LEFT
    ? mirrorGraphHorizontally(rawGraph)
    : rawGraph;

  stage.setVisualOptions({
    focusCurrentStep: true,
    colorByCertainty: false,
    clothPreset: tutorialState.clothPreset,
    clothOpacity: tutorialState.clothOpacity,
    showBackTravels: true,
    renderStyle: tutorialState.renderStyle,
    transferVisibility: tutorialState.transferVisibility,
    holeMarkerVisibility: tutorialState.holeMarkerVisibility,
    handedness: tutorialState.handedness
  });

  stage.loadGraph(tutorialState.activeGraph, buildMode);
  buildRoadmapAndTicks();
  renderPrepChecklist();
  renderLessonAttribution(lesson.attribution || null);

  const nextStepBtn = $('#nextStepBtn');
  if (nextStepBtn) {
    nextStepBtn.hidden = tutorialState.activeGraph.steps.length <= 1;
  }

  const saved = tutorialState.progressByLesson[lesson.id];
  const savedIdx = saved && typeof saved.stitchIndex === 'number' ? saved.stitchIndex : 0;
  const clampedIdx = Math.max(0, Math.min(stage.flatStitches.length - 1, savedIdx));

  tutorialState.activeStitchIndex = clampedIdx;
  tutorialState.localT = INITIAL_STITCH_OFFSET;
  tutorialState.loopPauseRemaining = 0;
  tutorialState.playbackState = PlaybackState.PLAYING;

  if (tutorialState.cameraFollowMode === CameraFollowMode.AUTO_MACRO) {
    stage.setCameraFollowMode(CameraFollowMode.AUTO_MACRO);
    syncCameraButtons(CameraView.MACRO_ACTIVE);
  }

  applyStageProgress(SyncMode.FORCE);
}

/* ========================================================================
   Theme & Controls Wiring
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
    // Ignore storage errors.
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

(function populateLessonSelect() {
  const selectEl = $('#lessonSelect');
  const drillsGroup = document.createElement('optgroup');
  drillsGroup.label = 'Core Stitch Drills';
  const projectsGroup = document.createElement('optgroup');
  projectsGroup.label = 'Guided Projects';
  const historicalGroup = document.createElement('optgroup');
  historicalGroup.label = 'Chicago History Museum (18th c.)';

  TUTORIAL_LESSONS.forEach(lesson => {
    const opt = document.createElement('option');
    opt.value = lesson.id;
    opt.textContent = `${lesson.title} (${lesson.difficulty})`;
    if (lesson.category === LessonCategory.DRILL) {
      drillsGroup.append(opt);
    } else if (lesson.category === LessonCategory.HISTORICAL) {
      historicalGroup.append(opt);
    } else {
      projectsGroup.append(opt);
    }
  });

  selectEl.append(drillsGroup, projectsGroup, historicalGroup);
  selectEl.onchange = () => {
    loadLesson(selectEl.value, BuildMode.RESET_CAMERA).then(() => saveProgress());
  };
})();

document.querySelectorAll('.camera-group button[data-cam]').forEach(btn => {
  btn.onclick = () => {
    const cam = btn.dataset.cam;
    if (cam === CameraView.MACRO_ACTIVE) {
      tutorialState.cameraFollowMode = CameraFollowMode.AUTO_MACRO;
      stage.setCameraPreset(CameraView.MACRO_ACTIVE, CameraMotion.SMOOTH);
      syncCameraButtons(CameraView.MACRO_ACTIVE);
      return;
    }

    tutorialState.cameraFollowMode = CameraFollowMode.FREE;
    if (cam === CameraView.RESET) {
      stage.setCameraPreset(CameraView.RESET, CameraMotion.INSTANT);
      syncCameraButtons(CameraView.FRONT);
      return;
    }

    stage.setCameraPreset(cam, CameraMotion.SMOOTH);
    syncCameraButtons(cam);
  };
});

$('#prevStitch').onclick = () => {
  jumpToStitch(Math.max(0, tutorialState.activeStitchIndex - 1));
};

$('#nextStitchCta').onclick = () => {
  const total = stage.flatStitches.length;
  if (tutorialState.activeStitchIndex < total - 1) {
    jumpToStitch(tutorialState.activeStitchIndex + 1);
    return;
  }
  tutorialState.activeStitchIndex = total;
  tutorialState.localT = 0;
  tutorialState.playbackState = PlaybackState.PAUSED;
  saveProgress();
  applyStageProgress(SyncMode.FORCE);
};

function jumpToAdjacentStep(directionDelta) {
  if (!tutorialState.activeGraph || stage.stepStartIndices.length < 2) {
    return;
  }
  const currentStep = stage.stepIndexOfStitch(tutorialState.activeStitchIndex);
  const maxStep = tutorialState.activeGraph.steps.length - 1;
  const targetStep = Math.max(0, Math.min(maxStep, currentStep + directionDelta));
  jumpToStitch(stage.stepStartIndices[targetStep] || 0);
}

const nextStepBtnEl = $('#nextStepBtn');
if (nextStepBtnEl) {
  nextStepBtnEl.onclick = () => jumpToAdjacentStep(1);
}

$('#loopToggle').onclick = () => {
  tutorialState.loopMode = tutorialState.loopMode === LoopMode.SINGLE_STITCH
    ? LoopMode.CONTINUOUS
    : LoopMode.SINGLE_STITCH;
  syncTransportUi(null);
};

$('#playPause').onclick = () => {
  tutorialState.playbackState = tutorialState.playbackState === PlaybackState.PLAYING
    ? PlaybackState.PAUSED
    : PlaybackState.PLAYING;
  syncTransportUi(null);
};

const phaseScrubEl = $('#phaseScrub');
if (phaseScrubEl) {
  phaseScrubEl.addEventListener('pointerdown', () => {
    tutorialState.scrubDragState = ScrubDragState.DRAGGING;
  });

  const endScrub = () => {
    tutorialState.scrubDragState = ScrubDragState.IDLE;
  };
  phaseScrubEl.addEventListener('pointerup', endScrub);
  phaseScrubEl.addEventListener('pointercancel', endScrub);
  phaseScrubEl.addEventListener('blur', endScrub);

  phaseScrubEl.addEventListener('input', e => {
    const raw = Number(e.target.value) / PHASE_SCRUB_SCALE;
    tutorialState.playbackState = PlaybackState.PAUSED;
    tutorialState.loopPauseRemaining = 0;
    tutorialState.localT = Math.max(INITIAL_STITCH_OFFSET, Math.min(LOOP_HOLD_T, raw));
    if (tutorialState.activeStitchIndex >= stage.flatStitches.length && stage.flatStitches.length > 0) {
      tutorialState.activeStitchIndex = stage.flatStitches.length - 1;
    }
    applyStageProgress(SyncMode.FORCE);
  });
}

$('#speedSelect').onchange = e => {
  tutorialState.speedStitchesPerSec = +e.target.value;
  savePreferences();
};

function syncClothUi() {
  const transparencyPct = Math.round((1 - tutorialState.clothOpacity) * 100);
  $('#clothSelect').value = tutorialState.clothPreset;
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

  selectEl.onchange = () => {
    const preset = selectEl.value;
    const spec = CLOTH_CATALOG[preset];
    if (!spec) {
      return;
    }
    tutorialState.clothPreset = preset;
    tutorialState.clothOpacity = spec.defaultOpacity;
    syncClothUi();
    savePreferences();
    stage.setVisualOptions({
      clothPreset: tutorialState.clothPreset,
      clothOpacity: tutorialState.clothOpacity
    });
  };

  $('#clothTransparency').oninput = e => {
    tutorialState.clothOpacity = 1 - Number(e.target.value) / 100;
    syncClothUi();
    savePreferences();
    stage.setVisualOptions({ clothOpacity: tutorialState.clothOpacity });
  };
})();

$('#leftHandedToggle').onchange = async e => {
  tutorialState.handedness = e.target.checked ? Handedness.LEFT : Handedness.RIGHT;
  savePreferences();
  const preservedIndex = tutorialState.activeStitchIndex;
  await loadLesson(tutorialState.lesson.id, BuildMode.KEEP_CAMERA);
  jumpToStitch(preservedIndex);
};

$('#transferToggle').onchange = e => {
  tutorialState.transferVisibility = e.target.checked ? OverlayState.VISIBLE : OverlayState.HIDDEN;
  stage.setVisualOptions({ transferVisibility: tutorialState.transferVisibility });
};

$('#holesToggle').onchange = e => {
  tutorialState.holeMarkerVisibility = e.target.checked ? OverlayState.VISIBLE : OverlayState.HIDDEN;
  stage.setVisualOptions({ holeMarkerVisibility: tutorialState.holeMarkerVisibility });
  applyStageProgress(SyncMode.FORCE);
};

$('#realisticToggle').onchange = e => {
  tutorialState.renderStyle = e.target.checked ? RenderStyle.REALISTIC : RenderStyle.CLARITY;
  savePreferences();
  stage.setVisualOptions({ renderStyle: tutorialState.renderStyle });
};

$('#resetProgressBtn').onclick = async () => {
  delete tutorialState.progressByLesson[tutorialState.lesson.id];
  saveProgress();
  await loadLesson(tutorialState.lesson.id, BuildMode.KEEP_CAMERA);
  jumpToStitch(0);
};

document.addEventListener('keydown', e => {
  const target = e.target;
  if (!target || target.closest('textarea, input, select')) {
    return;
  }

  if (e.key === 'ArrowRight' && e.shiftKey) {
    e.preventDefault();
    jumpToAdjacentStep(1);
    return;
  }

  if (e.key === 'ArrowLeft' && e.shiftKey) {
    e.preventDefault();
    jumpToAdjacentStep(-1);
    return;
  }

  if (e.code === 'Space' || e.key === 'ArrowRight') {
    e.preventDefault();
    $('#nextStitchCta').click();
    return;
  }

  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    $('#prevStitch').click();
    return;
  }

  if (e.key === 'p' || e.key === 'P') {
    e.preventDefault();
    $('#playPause').click();
  }
});

/* ========================================================================
   Animation Tick & Startup
   ======================================================================== */

loadSavedStorage();

$('#speedSelect').value = String(tutorialState.speedStitchesPerSec);
$('#leftHandedToggle').checked = tutorialState.handedness === Handedness.LEFT;
$('#realisticToggle').checked = tutorialState.renderStyle === RenderStyle.REALISTIC;
syncClothUi();

stage.startLoop(dt => {
  if (tutorialState.playbackState !== PlaybackState.PLAYING) {
    return;
  }

  const total = stage.flatStitches.length;
  if (tutorialState.activeStitchIndex >= total) {
    tutorialState.playbackState = PlaybackState.PAUSED;
    syncTransportUi(null);
    return;
  }

  if (tutorialState.loopPauseRemaining > 0) {
    tutorialState.loopPauseRemaining -= dt;
    if (tutorialState.loopPauseRemaining <= 0) {
      tutorialState.localT = INITIAL_STITCH_OFFSET;
      applyStageProgress(SyncMode.FORCE);
    }
    return;
  }

  tutorialState.localT += dt * tutorialState.speedStitchesPerSec;

  if (tutorialState.localT >= LOOP_RESET_EPSILON) {
    if (tutorialState.loopMode === LoopMode.SINGLE_STITCH) {
      tutorialState.localT = LOOP_HOLD_T;
      tutorialState.loopPauseRemaining = TUTORIAL_LOOP_PAUSE_SECONDS;
      applyStageProgress(SyncMode.FORCE);
      return;
    }

    if (tutorialState.activeStitchIndex + 1 < total) {
      tutorialState.activeStitchIndex += 1;
      tutorialState.localT = INITIAL_STITCH_OFFSET;
      if (tutorialState.cameraFollowMode === CameraFollowMode.AUTO_MACRO) {
        stage.setCameraFollowMode(CameraFollowMode.AUTO_MACRO);
      }
      saveProgress();
    } else {
      tutorialState.activeStitchIndex = total;
      tutorialState.localT = 0;
      tutorialState.playbackState = PlaybackState.PAUSED;
      saveProgress();
    }
  }

  applyStageProgress(SyncMode.FORCE);
});

const requestedLessonId = new URLSearchParams(window.location.search).get('lesson');
const initialLessonId = requestedLessonId && TUTORIAL_LESSONS.some(l => l.id === requestedLessonId)
  ? requestedLessonId
  : tutorialState.lesson.id;

loadLesson(initialLessonId, BuildMode.RESET_CAMERA);
