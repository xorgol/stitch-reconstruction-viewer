/**
 * Layer 1 (pure JS): Builds interactive tutorials from the Chicago History Museum
 * Historical Florals embroidery (`flower-spray-3`, digitized from an 18th-c. robe a la francaise).
 * Zero dependencies on DOM, Three.js, or browser APIs.
 */

import {
  BUNDLED_ATTRIBUTION,
  CHM_BLOSSOM_EXCERPT_STEP_INDICES,
  CHM_EXCERPT_HOOP_MARGIN_MM,
  CHM_FABRIC_IVORY_COLOR,
  CHM_TRANSFER_MAX_PATHS,
  CHM_TRANSFER_MAX_POINTS_PER_PATH,
  CHM_TUTORIAL_DESIGN_ID,
  ClothPreset,
  LessonCategory,
  ReadingMode,
  StitchTechnique,
  ThreadMaterial
} from '../constants.js';
import { BUNDLED_DESIGNS, decodeBase64ToArrayBuffer } from '../formats/bundled.js';
import { convertMachineDataToGraph, validateStitchGraph } from '../formats/graph.js';
import { parseEmbroideryFile } from '../formats/parsers.js';

export const CHM_FULL_LESSON_ID = 'chm-flower-spray-3';
export const CHM_BLOSSOM_LESSON_ID = 'chm-flower-spray-3-blossom';

const SILK_SHADING_LONG_THRESHOLD_MM = 2.5;
const STEM_MIN_STITCH_COUNT = 260;
const CHM_FULL_STRAND_WIDTH_MM = 0.44;
const CHM_EXCERPT_STRAND_WIDTH_MM = 0.48;
const SILK_STRAND_COUNT = 2;
const REGION_CENTER_THRESHOLD_MM = 12;

const GREEN_COLORS = new Set(['moss green', 'lime green', 'dark olive']);
const GOLD_COLORS = new Set(['orange', 'cream yellow']);

const BLOSSOM_EXCERPT_COACHING = Object.freeze([
  {
    title: 'Warm marigold base',
    technique: 'Long-and-short silk shading',
    techniqueId: StitchTechnique.SATIN,
    note: 'Work outward from the flower base in 2-strand orange silk. Let outer stitch tips stagger slightly in length so the cream row blends smoothly next.',
    leftHandedNote: 'Hold the silk strands flat across the petal fan as you stitch outward from base to staggered edge.',
    commonMistake: 'Aligning every outer end at the exact same radius creates a harsh ring instead of soft 18th-century shading.'
  },
  {
    title: 'Sunlit upper petals',
    technique: 'Blended silk shading (2nd row)',
    techniqueId: StitchTechnique.SATIN,
    note: 'Emerge up inside the staggered edge of the orange silk and extend outward to form luminous upper petal tips.',
    leftHandedNote: 'Split gently between existing orange fibers on entry so both gold tones merge cleanly.',
    commonMistake: 'Leaving a gap between orange and cream rows exposes the ground silk along the color transition.'
  },
  {
    title: 'Deep calyx & shadow fold',
    technique: 'Directional satin & shading',
    techniqueId: StitchTechnique.SATIN,
    note: 'Anchor the deep fuchsia cup and lower petal shadow, angling stitches smoothly to sculpt the rounded floral bowl.',
    leftHandedNote: 'Match the fan slant of the gold rows while wrapping the rich dark fuchsia calyx underneath.',
    commonMistake: 'Pulling dark silk too tightly pinches the softer shaded rows beside it.'
  },
  {
    title: 'Crisp lower contour accent',
    technique: 'Blended outline & accent',
    techniqueId: StitchTechnique.BACKSTITCH,
    note: 'Place crisp final dark fuchsia stitches along the lower rim to sharpen contrast and finish this museum blossom study.',
    leftHandedNote: 'Keep final accent stitches snug along the shaded petal edge without burying the outer contour.',
    commonMistake: 'Using heavy tension on final accent stitches flattens the plush relief built by the earlier silk layers.'
  }
]);

const graphCache = new Map();

function describeRegion(cx, cy) {
  const vertical = cy > REGION_CENTER_THRESHOLD_MM
    ? 'upper'
    : cy < -REGION_CENTER_THRESHOLD_MM
      ? 'lower'
      : '';
  const horizontal = cx > REGION_CENTER_THRESHOLD_MM
    ? 'right'
    : cx < -REGION_CENTER_THRESHOLD_MM
      ? 'left'
      : '';

  if (vertical && horizontal) {
    return `${vertical}-${horizontal}`;
  }
  return vertical || horizontal || 'central';
}

function summarizeStepGeometry(step) {
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  let totalLen = 0;

  for (const st of step.stitches) {
    const a = st.front[0];
    const b = st.front[st.front.length - 1];
    totalLen += Math.hypot(b[0] - a[0], b[1] - a[1]);

    for (const pt of st.front) {
      xMin = Math.min(xMin, pt[0]);
      xMax = Math.max(xMax, pt[0]);
      yMin = Math.min(yMin, pt[1]);
      yMax = Math.max(yMax, pt[1]);
    }
  }

  return {
    cx: (xMin + xMax) * 0.5,
    cy: (yMin + yMax) * 0.5,
    avgLen: step.stitches.length > 0 ? totalLen / step.stitches.length : 0
  };
}

/**
 * Maps a CHM Flower Spray 3 color block to authentic 18th-century hand-embroidery guidance.
 */
export function classifyChmBlock(step, threadMeta, stepIndex, totalSteps) {
  const colorName = (threadMeta && threadMeta.name) || 'Silk';
  const colorKey = colorName.toLowerCase();
  const { cx, cy, avgLen } = summarizeStepGeometry(step);
  const region = describeRegion(cx, cy);
  const isLeft = 'Keep consistent strand tension without bunching the light silk ground.';

  if (GREEN_COLORS.has(colorKey)) {
    const isStemSweep = step.stitches.length >= STEM_MIN_STITCH_COUNT;
    const isShadow = colorKey === 'dark olive';
    return {
      title: `${colorName} · ${region} foliage`,
      technique: isStemSweep ? 'Foliage stem & vein shading' : 'Leaf satin & highlight shading',
      techniqueId: isStemSweep ? StitchTechnique.STEM : StitchTechnique.SATIN,
      note: isShadow
        ? `Shade the underside of the ${region} leaves and stems using 2-strand dark olive silk angled gently toward the main vein.`
        : `Fill the ${region} botanical stems and leaves with smooth silk stitches radiating subtly from the stem rib.`,
      leftHandedNote: `Work comfortably across the ${region} foliage while keeping leaf angles radiating along the stem. ${isLeft}`,
      commonMistake: 'Dropping the leaf slant angle mid-leaflet makes silk sheen break unevenly under raking light.'
    };
  }

  if (GOLD_COLORS.has(colorKey)) {
    return {
      title: `${colorName} · ${region} blossom`,
      technique: 'Marigold & buttercup silk shading',
      techniqueId: StitchTechnique.SATIN,
      note: `Radiate 2-strand ${colorName.toLowerCase()} silk stitches outward from the ${region} blossom heart with softly staggered outer ends.`,
      leftHandedNote: `Fan the ${colorName.toLowerCase()} silk stitches outward across the ${region} petals, letting strands lie flat.`,
      commonMistake: 'Pulling adjacent satin passes too tightly leaves ridges between neighboring petals.'
    };
  }

  const isLongShading = avgLen >= SILK_SHADING_LONG_THRESHOLD_MM;
  return {
    title: `${colorName} · ${region} petals (${stepIndex + 1}/${totalSteps})`,
    technique: isLongShading ? 'Long-and-short silk shading' : 'Petal contour & shadow accents',
    techniqueId: isLongShading ? StitchTechnique.SATIN : StitchTechnique.BACKSTITCH,
    note: isLongShading
      ? `Blend ${colorName.toLowerCase()} long-and-short silk rows across the ${region} petals, staggering inner tips into the next floral shade.`
      : `Trace crisp folded petal edges and recessed accents in the ${region} flower cluster with short silk stitches.`,
    leftHandedNote: `Place ${colorName.toLowerCase()} shading smoothly across the ${region} petals, nesting new stitches beside prior rows.`,
    commonMistake: 'Ending a color band along a straight rim prevents crimson, fuchsia, and pink shades from melting into one another.'
  };
}

function subsampleRunPoints(runPoints, maxPoints) {
  if (runPoints.length <= maxPoints) {
    return runPoints;
  }

  const sampled = [];
  const lastIdx = runPoints.length - 1;
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round((i / (maxPoints - 1)) * lastIdx);
    sampled.push(runPoints[idx]);
  }
  return sampled;
}

/**
 * Extracts clean downsampled water-soluble transfer guideline paths from contiguous stitch runs.
 */
export function synthesizeTransferPaths(graph, maxPaths = CHM_TRANSFER_MAX_PATHS) {
  const runs = [];

  for (const step of graph.steps) {
    let currentRun = [];

    for (const st of step.stitches) {
      if (st.start && currentRun.length >= 2) {
        runs.push(currentRun);
        currentRun = [];
      }

      if (currentRun.length === 0) {
        currentRun.push([st.front[0][0], st.front[0][1]]);
      }
      const endPt = st.front[st.front.length - 1];
      currentRun.push([endPt[0], endPt[1]]);
    }

    if (currentRun.length >= 2) {
      runs.push(currentRun);
    }
  }

  if (runs.length <= maxPaths) {
    return runs.map(run => ({ points: subsampleRunPoints(run, CHM_TRANSFER_MAX_POINTS_PER_PATH) }));
  }

  const selected = [];
  for (let i = 0; i < maxPaths; i++) {
    const runIdx = Math.floor((i / maxPaths) * runs.length);
    selected.push({ points: subsampleRunPoints(runs[runIdx], CHM_TRANSFER_MAX_POINTS_PER_PATH) });
  }
  return selected;
}

/**
 * Builds the 32-step Full Motif tutorial stitch graph from parsed Flower Spray 3 data.
 */
export function buildChmFullTutorialGraph(parsedFile, designMeta) {
  const enrichedParsed = {
    ...parsedFile,
    threads: designMeta.colours.map(([color, name]) => ({ color, name })),
    title: designMeta.label,
    credit: BUNDLED_ATTRIBUTION.credit,
    creditUrl: BUNDLED_ATTRIBUTION.url,
    terms: BUNDLED_ATTRIBUTION.terms
  };

  const graph = convertMachineDataToGraph(enrichedParsed, designMeta.orig, ReadingMode.HAND);
  graph.title = 'CHM 18th-c. Flower Spray 3 · Full Motif';
  graph.subtitle = `32 colour blocks · 18th-c. robe à la française (${graph.steps.length} steps)`;
  graph.fabric.color = CHM_FABRIC_IVORY_COLOR;

  for (const threadKey of Object.keys(graph.threads)) {
    graph.threads[threadKey] = {
      ...graph.threads[threadKey],
      material: ThreadMaterial.SILK,
      width: CHM_FULL_STRAND_WIDTH_MM,
      strands: SILK_STRAND_COUNT
    };
  }

  const totalSteps = graph.steps.length;
  graph.steps = graph.steps.map((step, idx) => {
    const meta = classifyChmBlock(step, graph.threads[step.thread], idx, totalSteps);
    return {
      ...step,
      ...meta
    };
  });

  graph.transferPaths = synthesizeTransferPaths(graph, CHM_TRANSFER_MAX_PATHS);
  validateStitchGraph(graph);
  return graph;
}

/**
 * Extracts and centers the self-contained 4-step Blossom Study excerpt (235 real CHM stitches)
 * from the full Flower Spray 3 graph so it renders with full multi-strand silk physics.
 */
export function buildChmBlossomExcerptGraph(fullGraph) {
  const sourceSteps = CHM_BLOSSOM_EXCERPT_STEP_INDICES
    .map(idx => fullGraph.steps[idx])
    .filter(Boolean);

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  for (const step of sourceSteps) {
    for (const st of step.stitches) {
      for (const pt of st.front) {
        xMin = Math.min(xMin, pt[0]);
        xMax = Math.max(xMax, pt[0]);
        yMin = Math.min(yMin, pt[1]);
        yMax = Math.max(yMax, pt[1]);
      }
    }
  }

  const cx = (xMin + xMax) * 0.5;
  const cy = (yMin + yMax) * 0.5;
  const widthMm = xMax - xMin;
  const heightMm = yMax - yMin;

  const shiftPt = pt => [
    +(pt[0] - cx).toFixed(2),
    +(pt[1] - cy).toFixed(2)
  ];

  const threads = {};
  const steps = sourceSteps.map((srcStep, idx) => {
    const srcThread = fullGraph.threads[srcStep.thread];
    threads[srcStep.thread] = {
      ...srcThread,
      material: ThreadMaterial.SILK,
      width: CHM_EXCERPT_STRAND_WIDTH_MM,
      strands: SILK_STRAND_COUNT
    };

    const coaching = BLOSSOM_EXCERPT_COACHING[idx] || srcStep;
    return {
      title: coaching.title,
      technique: coaching.technique,
      techniqueId: coaching.techniqueId,
      thread: srcStep.thread,
      note: coaching.note,
      leftHandedNote: coaching.leftHandedNote,
      commonMistake: coaching.commonMistake,
      evidence: srcStep.evidence,
      stitches: srcStep.stitches.map(st => ({
        ...st,
        front: st.front.map(shiftPt)
      }))
    };
  });

  const excerptGraph = {
    title: 'CHM 18th-c. Flower Spray 3 · Blossom Study',
    subtitle: '235 real museum stitches · 4-step silk shading practice',
    units: 'mm',
    source: fullGraph.source,
    fabric: {
      width: Math.max(36, Math.ceil(widthMm + CHM_EXCERPT_HOOP_MARGIN_MM)),
      height: Math.max(36, Math.ceil(heightMm + CHM_EXCERPT_HOOP_MARGIN_MM)),
      color: CHM_FABRIC_IVORY_COLOR
    },
    threads,
    steps
  };

  excerptGraph.transferPaths = synthesizeTransferPaths(excerptGraph, CHM_TRANSFER_MAX_PATHS);
  validateStitchGraph(excerptGraph);
  return excerptGraph;
}

export const CHM_TUTORIAL_LESSONS = Object.freeze([
  {
    id: CHM_BLOSSOM_LESSON_ID,
    category: LessonCategory.HISTORICAL,
    title: 'CHM Flower Spray 3 · Blossom Study',
    subtitle: '235 real 18th-c. stitches · 4-step silk shading practice',
    difficulty: 'Intermediate',
    estimatedMinutes: 25,
    recommendedCloth: ClothPreset.IVORY_SILK,
    attribution: BUNDLED_ATTRIBUTION,
    prep: {
      fabric: 'Ivory silk satin or tight plain-weave silk (12 × 12 cm)',
      hoop: '4-inch wooden hoop bound with cotton bias tape',
      needle: 'Crewel needle size 8 or 9 (fine eye for 2-strand silk)',
      strands: '2 strands flat silk floss (Orange, Cream Yellow, Dark Fuchsia)',
      materials: [
        { id: 'prep-chm-hoop', label: 'Mount ivory silk drum-tight in a bound 4-inch hoop', detail: 'Historic silks slip easily—binding the inner hoop grips grain without creasing.' },
        { id: 'prep-chm-floss', label: 'Cut 35 cm lengths of 2-strand silk in marigold, cream, and deep fuchsia', detail: 'Shorter 18th-century silk lengths keep luster glossy without fuzzing.' },
        { id: 'prep-chm-transfer', label: 'Mark the 4-layer petal fan lightly with vanishing ink', detail: 'Transfer lines show the original Stitch-Archive silhouette underneath.' }
      ]
    }
  },
  {
    id: CHM_FULL_LESSON_ID,
    category: LessonCategory.HISTORICAL,
    title: 'CHM Flower Spray 3 · Full Motif',
    subtitle: '32 steps · 7,803 stitches from an 18th-c. robe à la française',
    difficulty: 'Advanced',
    estimatedMinutes: 180,
    recommendedCloth: ClothPreset.IVORY_SILK,
    attribution: BUNDLED_ATTRIBUTION,
    prep: {
      fabric: 'Ivory silk taffeta or satin (20 × 20 cm)',
      hoop: '7-inch hoop or slate embroidery frame',
      needle: 'Crewel / embroidery needles sizes 8 & 9',
      strands: '2 strands silk floss across 9 historical palette shades',
      materials: [
        { id: 'prep-chm-full-frame', label: 'Dress the 141 × 146 mm motif evenly in a large hoop or slate frame', detail: 'Allows sweeping foliage stems and silk shading rows without distorting weave grain.' },
        { id: 'prep-chm-full-palette', label: 'Organize the 9 silk shades (3 greens, 4 reds/pinks, 2 golds)', detail: 'Pre-sorting blocks 1–32 lets you step cleanly from foundational stems to shaded blooms.' },
        { id: 'prep-chm-full-nav', label: 'Use Next Step and Auto-Focus as you stitch block by block', detail: 'Skip freely across color blocks or run Continuous 5× speed to study long-and-short stitch direction.' }
      ]
    }
  }
]);

/**
 * Loads and caches the stitch graph for either Chicago History Museum tutorial lesson.
 */
export async function loadChmLessonGraph(lessonId, fetchTextFn) {
  if (graphCache.has(lessonId)) {
    return graphCache.get(lessonId);
  }

  const designMeta = BUNDLED_DESIGNS.find(d => d.id === CHM_TUTORIAL_DESIGN_ID);
  if (!designMeta) {
    throw new Error(`Missing CHM bundled design metadata for ${CHM_TUTORIAL_DESIGN_ID}.`);
  }

  const b64Text = await fetchTextFn(`${designMeta.file}.b64.txt`);
  const parsed = parseEmbroideryFile(designMeta.file, decodeBase64ToArrayBuffer(b64Text));

  const fullGraph = buildChmFullTutorialGraph(parsed, designMeta);
  const blossomGraph = buildChmBlossomExcerptGraph(fullGraph);

  graphCache.set(CHM_FULL_LESSON_ID, fullGraph);
  graphCache.set(CHM_BLOSSOM_LESSON_ID, blossomGraph);

  if (!graphCache.has(lessonId)) {
    throw new Error(`Unknown CHM lesson id: ${lessonId}`);
  }
  return graphCache.get(lessonId);
}
