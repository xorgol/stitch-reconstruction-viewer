/**
 * Layer 1 (pure JS): Stitch-graph conversion, validation, flattening, mirroring, and illustrative sample.
 */

import {
  CERTAINTY_META,
  Certainty,
  DEFAULT_FABRIC_COLOR,
  DEFAULT_FABRIC_SIZE_MM,
  DEFAULT_PALETTE,
  DEFAULT_THREAD_WIDTH_MM,
  FABRIC_MARGIN_MM,
  IMPORT_THREAD_WIDTH_MM,
  MIN_SEGMENT_LENGTH_MM,
  ReadingMode,
  StitchTechnique,
  ThreadMaterial
} from '../constants.js';

export function convertMachineDataToGraph(parsedFile, fileName, readingMode) {
  const isHand = readingMode === ReadingMode.HAND;
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  parsedFile.blocks.forEach(block => {
    block.runs.forEach(run => {
      run.forEach(([x, y]) => {
        xMin = Math.min(xMin, x);
        xMax = Math.max(xMax, x);
        yMin = Math.min(yMin, y);
        yMax = Math.max(yMax, y);
      });
    });
  });

  if (xMin > xMax) {
    throw new Error('The file contains no stitches.');
  }

  const centerX = (xMin + xMax) / 2;
  const centerY = (yMin + yMax) / 2;
  const toCenteredPoint = ([x, y]) => [
    +(x - centerX).toFixed(2),
    +(y - centerY).toFixed(2)
  ];

  const threads = {};
  const steps = [];
  let totalStitches = 0;

  parsedFile.blocks.forEach((block, blockIndex) => {
    const paletteMatch = parsedFile.threads && parsedFile.threads[block.ti];
    const threadMeta = paletteMatch || {
      color: DEFAULT_PALETTE[block.ti % DEFAULT_PALETTE.length],
      name: `Colour ${block.ti + 1}`
    };

    const threadKey = `t${blockIndex}`;
    threads[threadKey] = {
      name: threadMeta.name || `Colour ${block.ti + 1}`,
      color: threadMeta.color,
      width: IMPORT_THREAD_WIDTH_MM,
      material: ThreadMaterial.SILK
    };

    const stitches = [];
    const stride = isHand ? 2 : 1;

    block.runs.forEach(run => {
      let isRunStart = true;

      for (let k = 0; k + 1 < run.length; k += stride) {
        const a = run[k];
        const b = run[k + 1];

        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < MIN_SEGMENT_LENGTH_MM) {
          continue;
        }

        const stitch = {
          front: [toCenteredPoint(a), toCenteredPoint(b)],
          certainty: Certainty.UNREVIEWED
        };

        if (isRunStart) {
          stitch.start = true;
          isRunStart = false;
        }

        stitches.push(stitch);
      }
    });

    if (stitches.length === 0) {
      return;
    }

    totalStitches += stitches.length;
    const evidenceSource = parsedFile.credit
      ? `${parsedFile.credit}; file ${fileName}, colour block ${block.ti + 1}`
      : `File ${fileName} (${parsedFile.format}), colour block ${block.ti + 1}`;

    steps.push({
      title: `Colour block ${steps.length + 1}: ${threads[threadKey].name}`,
      technique: isHand ? 'Machine path, read as hand stitching' : 'Machine path',
      techniqueId: StitchTechnique.GENERIC,
      thread: threadKey,
      note: isHand
        ? 'Needle holes are taken in working order. Alternate segments are drawn on the back of the ground as hand travels; inspect against the physical object.'
        : 'Every segment between needle holes is drawn on the front, matching machine lockstitch paths; inspect against the physical object.',
      evidence: evidenceSource,
      stitches
    });
  });

  const cleanName = parsedFile.name && parsedFile.name !== 'Untitled' ? parsedFile.name : '';
  const title = parsedFile.title || cleanName || fileName.replace(/\.[^.]+$/, '');
  const widthMm = (xMax - xMin).toFixed(0);
  const heightMm = (yMax - yMin).toFixed(0);

  return {
    title,
    subtitle: `${parsedFile.format} file · ${totalStitches} stitches · ${widthMm} × ${heightMm} mm`,
    units: 'mm',
    source: {
      file: fileName,
      format: parsedFile.format,
      reading: readingMode,
      credit: parsedFile.credit || null,
      ...(parsedFile.creditUrl ? { url: parsedFile.creditUrl } : {}),
      ...(parsedFile.terms ? { terms: parsedFile.terms } : {})
    },
    fabric: {
      width: Math.ceil(xMax - xMin + FABRIC_MARGIN_MM),
      height: Math.ceil(yMax - yMin + FABRIC_MARGIN_MM),
      color: DEFAULT_FABRIC_COLOR
    },
    threads,
    steps
  };
}

export function validateStitchGraph(graph) {
  if (!graph || typeof graph !== 'object' || Array.isArray(graph)) {
    throw new Error('Root JSON value must be an object.');
  }

  if (!graph.threads || typeof graph.threads !== 'object' || Array.isArray(graph.threads)) {
    throw new Error('Needs a "threads" object.');
  }

  if (!Array.isArray(graph.steps)) {
    throw new Error('Needs a "steps" array.');
  }

  graph.steps.forEach((step, stepIndex) => {
    if (!step || !Array.isArray(step.stitches)) {
      throw new Error(`Step ${stepIndex + 1} has no "stitches" array.`);
    }

    step.stitches.forEach((stitch, stitchIndex) => {
      if (!stitch || !Array.isArray(stitch.front) || stitch.front.length < 2) {
        throw new Error(`Step ${stepIndex + 1}, stitch ${stitchIndex + 1}: "front" needs at least two points.`);
      }

      const validPoints = stitch.front.every(pt =>
        Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])
      );
      if (!validPoints) {
        throw new Error(`Step ${stepIndex + 1}, stitch ${stitchIndex + 1}: invalid coordinate in "front".`);
      }
    });
  });
}

function mirrorPoint(pt) {
  const mirrored = [-pt[0], pt[1]];
  if (pt[2] != null) {
    mirrored.push(pt[2]);
  }
  return mirrored;
}

/**
 * Produces a horizontally mirrored copy of a stitch graph for left-handed embroiderers
 * without mutating the source graph.
 */
export function mirrorGraphHorizontally(graph) {
  const cloned = JSON.parse(JSON.stringify(graph));

  if (Array.isArray(cloned.transferPaths)) {
    cloned.transferPaths = cloned.transferPaths.map(path => ({
      ...path,
      points: path.points.map(mirrorPoint)
    }));
  }

  cloned.steps = cloned.steps.map(step => {
    const mirroredStep = {
      ...step,
      stitches: step.stitches.map(stitch => {
        const mirroredStitch = {
          ...stitch,
          front: stitch.front.map(mirrorPoint)
        };
        if (Array.isArray(stitch.interlacePoint)) {
          mirroredStitch.interlacePoint = mirrorPoint(stitch.interlacePoint);
        }
        if (stitch.formula && typeof stitch.formula === 'object') {
          mirroredStitch.formula = {
            ...stitch.formula,
            ...(Array.isArray(stitch.formula.a) ? { a: mirrorPoint(stitch.formula.a) } : {}),
            ...(Array.isArray(stitch.formula.b) ? { b: mirrorPoint(stitch.formula.b) } : {})
          };
        }
        return mirroredStitch;
      })
    };

    if (step.leftHandedNote) {
      mirroredStep.note = step.leftHandedNote;
    }
    return mirroredStep;
  });

  return cloned;
}

/**
 * Flattens a stitch graph into indexed stitch records, step boundaries, and bounding box.
 */
export function flattenStitchGraph(graph) {
  const flatStitches = [];
  const stepStartIndices = [];
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  graph.steps.forEach((step, stepIndex) => {
    stepStartIndices.push(flatStitches.length);

    step.stitches.forEach((stitch, localIndex) => {
      const threadKey = stitch.thread || step.thread;
      const thread = graph.threads[threadKey] || {
        color: '#999999',
        width: DEFAULT_THREAD_WIDTH_MM,
        material: ThreadMaterial.SILK
      };
      const radius = (thread.width || DEFAULT_THREAD_WIDTH_MM) / 2;
      const cert = CERTAINTY_META[stitch.certainty] ? stitch.certainty : Certainty.OBSERVED;

      stitch.front.forEach(([px, py]) => {
        xMin = Math.min(xMin, px);
        xMax = Math.max(xMax, px);
        yMin = Math.min(yMin, py);
        yMax = Math.max(yMax, py);
      });

      flatStitches.push({
        st: stitch,
        s: step,
        si: stepIndex,
        k: localIndex,
        tk: threadKey,
        th: thread,
        r: radius,
        idx: flatStitches.length,
        cert,
        techniqueId: stitch.techniqueId || step.techniqueId || StitchTechnique.GENERIC
      });
    });
  });

  stepStartIndices.push(flatStitches.length);

  const fabricW = (graph.fabric && graph.fabric.width) || DEFAULT_FABRIC_SIZE_MM;
  const fabricH = (graph.fabric && graph.fabric.height) || DEFAULT_FABRIC_SIZE_MM;

  return {
    flatStitches,
    stepStartIndices,
    bounds: { fabricW, fabricH, xMin, xMax, yMin, yMax }
  };
}

export function buildIllustrativeSample() {
  const point = (x, y, h) => (
    h == null
      ? [+x.toFixed(2), +y.toFixed(2)]
      : [+x.toFixed(2), +y.toFixed(2), +h.toFixed(2)]
  );
  const flowerCenter = [0, 13];

  const bezier = t => {
    const p0 = [0, -32];
    const p1 = [7, -16];
    const p2 = [0, -1];
    const u = 1 - t;
    return [
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]
    ];
  };

  const stem = [];
  const dt = 0.12;
  for (let t = 0, k = 0; t + dt <= 1.0001; t += dt / 2, k++) {
    const a = bezier(t);
    const b = bezier(Math.min(1, t + dt));
    const offset = k % 2 ? 0.13 : -0.13;
    stem.push({
      front: [point(a[0] + offset, a[1]), point(b[0] + offset, b[1])],
      certainty: Certainty.OBSERVED
    });
  }

  const buildSatinLeaf = (base, tip, width, count, getCertainty) => {
    const axis = [tip[0] - base[0], tip[1] - base[1]];
    const length = Math.hypot(axis[0], axis[1]);
    const dir = [axis[0] / length, axis[1] / length];
    const normal = [-dir[1], dir[0]];
    const stitches = [];
    const slant = 0.7;

    for (let i = 0; i < count; i++) {
      const s = 0.05 + 0.9 * i / (count - 1);
      const w = width * Math.sin(Math.PI * Math.pow(s, 0.8)) + 0.2;
      const mid = [base[0] + axis[0] * s, base[1] + axis[1] * s];
      stitches.push({
        front: [
          point(mid[0] - normal[0] * w - dir[0] * slant, mid[1] - normal[1] * w - dir[1] * slant),
          point(mid[0] + normal[0] * w + dir[0] * slant, mid[1] + normal[1] * w + dir[1] * slant)
        ],
        certainty: getCertainty(s)
      });
    }
    return stitches;
  };

  const leafLeft = buildSatinLeaf([0, -13], [-15, -5], 3.4, 21, () => Certainty.OBSERVED);
  const leafRight = buildSatinLeaf(
    [0.6, -21],
    [14, -14],
    3.2,
    20,
    s => (s > 0.62 ? Certainty.INFERRED : Certainty.OBSERVED)
  );

  const petals = [];
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 2 + i * Math.PI / 3;
    const dir = [Math.cos(angle), Math.sin(angle)];
    const ortho = [-dir[1], dir[0]];
    const at = (r, s) => [
      flowerCenter[0] + dir[0] * r + ortho[0] * s,
      flowerCenter[1] + dir[1] * r + ortho[1] * s
    ];

    const loopLen = 8.5;
    const loopWidth = 2.6;
    const innerR = 2.4;
    const cert = i === 4 ? Certainty.INFERRED : Certainty.OBSERVED;

    petals.push({
      front: [
        at(innerR, 0.2),
        at(innerR + loopLen * 0.35, loopWidth * 0.9),
        at(innerR + loopLen * 0.8, loopWidth * 0.7),
        at(innerR + loopLen, 0),
        at(innerR + loopLen * 0.8, -loopWidth * 0.7),
        at(innerR + loopLen * 0.35, -loopWidth * 0.9),
        at(innerR, -0.2)
      ].map(pt => point(...pt)),
      certainty: cert,
      note: 'Loop'
    });

    petals.push({
      front: [
        point(...at(innerR + loopLen - 0.6, 0)),
        point(...at(innerR + loopLen + 0.15, 0), 0.8),
        point(...at(innerR + loopLen + 0.9, 0))
      ],
      certainty: cert,
      note: 'Tie over loop tip'
    });
  }

  const knotCenters = [
    [0, 0], [1.5, 0.6], [-1.4, 0.8], [0.5, -1.4],
    [-0.8, -1.2], [1.6, -0.8], [-1.7, -0.4]
  ];
  const knots = knotCenters.map(([kx, ky], idx) => {
    const center = [flowerCenter[0] + kx, flowerCenter[1] + ky];
    const pts = [point(center[0] + 0.4, center[1])];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 4;
      pts.push(point(center[0] + 0.42 * Math.cos(a), center[1] + 0.42 * Math.sin(a), 0.35 + 0.045 * k));
    }
    pts.push(point(center[0] + 0.05, center[1] + 0.3));
    return {
      front: pts,
      certainty: idx < 5 ? Certainty.INFERRED : Certainty.HYPOTHESIS
    };
  });

  const ringRadius = 13.2;
  const arcPoints = (degStart, degEnd, radius) => {
    const out = [];
    const segments = Math.ceil(Math.abs(degEnd - degStart) / 6);
    for (let i = 0; i <= segments; i++) {
      const rad = ((degStart + (degEnd - degStart) * i / segments) * Math.PI) / 180;
      out.push(point(flowerCenter[0] + radius * Math.cos(rad), flowerCenter[1] + radius * Math.sin(rad)));
    }
    return out;
  };

  const laidGold = [
    { front: arcPoints(-90, 160, ringRadius), certainty: Certainty.OBSERVED },
    {
      front: arcPoints(160, 268, ringRadius),
      certainty: Certainty.HYPOTHESIS,
      start: true,
      note: 'Lost section, continued by symmetry'
    }
  ];

  const couchingTacks = [];
  for (let deg = -84; deg <= 264; deg += 10) {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    let cert = Certainty.OBSERVED;
    if (deg > 160) {
      cert = Certainty.HYPOTHESIS;
    } else if (deg >= 55 && deg <= 85) {
      cert = Certainty.INFERRED;
    }

    couchingTacks.push({
      front: [
        point(flowerCenter[0] + (ringRadius - 0.9) * cos, flowerCenter[1] + (ringRadius - 0.9) * sin),
        point(flowerCenter[0] + ringRadius * cos, flowerCenter[1] + ringRadius * sin, 1.05),
        point(flowerCenter[0] + (ringRadius + 0.9) * cos, flowerCenter[1] + (ringRadius + 0.9) * sin)
      ],
      certainty: cert
    });
  }

  return {
    title: 'Flower sprig, reconstruction',
    subtitle: 'Illustrative sample · 7 steps',
    units: 'mm',
    fabric: { width: 90, height: 90, color: DEFAULT_FABRIC_COLOR },
    threads: {
      stem: { name: 'Silk floss, dark green', color: '#3f5a2e', width: 0.6, material: ThreadMaterial.SILK },
      leaf: { name: 'Silk floss, sage green', color: '#6f8a45', width: 0.55, material: ThreadMaterial.SILK },
      petal: { name: 'Silk floss, madder red', color: '#a8433b', width: 0.6, material: ThreadMaterial.SILK },
      knot: { name: 'Silk floss, ochre', color: '#cf9a33', width: 0.65, material: ThreadMaterial.SILK },
      gold: { name: 'Gilt membrane thread', color: '#e0b257', width: 0.9, material: ThreadMaterial.METAL },
      couch: { name: 'Silk, red (couching)', color: '#8a2626', width: 0.22, material: ThreadMaterial.SILK }
    },
    steps: [
      {
        title: 'Stem',
        technique: 'Stem stitch',
        techniqueId: StitchTechnique.STEM,
        thread: 'stem',
        note: 'Worked from the base upwards. Each stitch comes up halfway along the previous one, always on the same side, giving the twisted rope line.',
        evidence: 'Front F-03 under raking light; back B-03 shows short diagonal travels.',
        stitches: stem
      },
      {
        title: 'Left leaf',
        technique: 'Slanted satin stitch',
        techniqueId: StitchTechnique.SATIN,
        thread: 'leaf',
        note: 'Stitches slant about 20° to the vein and are worked base to tip, with long travels on the back (true satin, not surface satin).',
        evidence: 'RTI set 2, normal map; back B-05.',
        stitches: leafLeft
      },
      {
        title: 'Right leaf',
        technique: 'Slanted satin stitch',
        techniqueId: StitchTechnique.SATIN,
        thread: 'leaf',
        note: 'Same technique as the left leaf. The tip is abraded: the last stitches are inferred from needle holes left in the ground.',
        evidence: 'Macro M-11: needle holes at about 0.7 mm pitch.',
        stitches: leafRight
      },
      {
        title: 'Petals',
        technique: 'Detached chain (lazy daisy)',
        techniqueId: StitchTechnique.LAZY_DAISY,
        thread: 'petal',
        note: 'Six loops, each tied at the tip with one small stitch. The lower-right petal is worn; its loop shape is inferred from the surviving tie.',
        evidence: 'Photogrammetry mesh P-1; macro M-14.',
        stitches: petals
      },
      {
        title: 'Flower centre',
        technique: 'French knots, two wraps',
        techniqueId: StitchTechnique.FRENCH_KNOT,
        thread: 'knot',
        note: 'Heavily worn. Five knot positions are read from holes; two more are a hypothesis added to match the density of comparable pieces.',
        evidence: 'Macro M-15; comparison with object ref. C-2.',
        stitches: knots
      },
      {
        title: 'Gold outline',
        technique: 'Laid metal thread',
        techniqueId: StitchTechnique.COUCHING,
        thread: 'gold',
        note: 'A single pass of gilt membrane thread, ends plunged to the back. The lower-left arc is lost; its course is a hypothesis based on symmetry.',
        evidence: 'Front F-01; XRF spot reading confirms gilding.',
        stitches: laidGold
      },
      {
        title: 'Couching',
        technique: 'Couching',
        techniqueId: StitchTechnique.COUCHING,
        thread: 'couch',
        note: 'Red silk tying stitches roughly every 2.3 mm. Pitch measured on the surviving arc and extended into the lost area.',
        evidence: 'Macro M-20; back B-01 shows only the couching silk.',
        stitches: couchingTacks
      }
    ]
  };
}
