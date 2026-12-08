/**
 * Layer 1 (pure JS): Structured stitch drills and guided hand-embroidery projects
 * for the Direction B Interactive Tutorial.
 */

import {
  Certainty,
  InterlaceMode,
  LessonCategory,
  StitchTechnique,
  TUTORIAL_FABRIC_COLOR,
  ThreadMaterial,
  ThreadSystem
} from '../constants.js';
import { CHM_TUTORIAL_LESSONS, loadChmLessonGraph } from './chm-tutorial.js';

const point = (x, y, h) => (
  h == null
    ? [+x.toFixed(2), +y.toFixed(2)]
    : [+x.toFixed(2), +y.toFixed(2), +h.toFixed(2)]
);

function sampleQuadraticBezier(p0, p1, p2, count) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const u = 1 - t;
    pts.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]
    ]);
  }
  return pts;
}

function buildRunningDrill() {
  const wavePts = [];
  for (let i = 0; i <= 15; i++) {
    const x = -22 + (44 * i) / 15;
    const y = Math.sin((i / 15) * Math.PI * 2) * 4.5;
    wavePts.push(point(x, y));
  }

  const stitches = [];
  for (let i = 0; i < wavePts.length - 1; i += 2) {
    stitches.push({
      front: [wavePts[i], wavePts[i + 1]],
      certainty: Certainty.OBSERVED
    });
  }

  return {
    id: 'drill-running',
    category: LessonCategory.DRILL,
    title: 'Running Stitch',
    subtitle: '8 even dashes along a gentle wave',
    difficulty: 'Beginner',
    estimatedMinutes: 5,
    prep: {
      fabric: 'Medium-weight evenweave linen (10 × 10 cm)',
      hoop: '4-inch (10 cm) wooden or spring-tension hoop',
      needle: 'Crewel / embroidery needle size 7',
      strands: '3 of 6 cotton strands',
      materials: [
        { id: 'prep-hoop', label: 'Stretch linen drum-tight in a 4-inch hoop', detail: 'Tap the fabric—it should sound crisp without distorting the weave.' },
        { id: 'prep-thread', label: 'Cut a 45 cm length of 6-strand cotton and separate 3 strands', detail: 'Longer lengths tangle and fray as they pass through the weave.' },
        { id: 'prep-transfer', label: 'Trace the curved guideline lightly with a water-soluble pen', detail: 'Keep lines faint so they vanish cleanly later.' }
      ]
    },
    graph: {
      title: 'Drill 1 · Running Stitch',
      subtitle: '8 stitches · 3-strand cotton',
      units: 'mm',
      fabric: { width: 64, height: 42, color: TUTORIAL_FABRIC_COLOR },
      transferPaths: [{ points: wavePts }],
      threads: {
        main: { name: 'Stranded cotton, teal', color: '#1b7a78', width: 0.65, material: ThreadMaterial.COTTON, strands: 3 }
      },
      steps: [
        {
          title: 'Even running stitches',
          technique: 'Running stitch',
          techniqueId: StitchTechnique.RUNNING,
          thread: 'main',
          note: 'Work left to right along the drawn wave. Keep surface stitches and underside gaps equal in length (about 3 mm each).',
          leftHandedNote: 'Work right to left along the drawn wave. Keep surface stitches and underside gaps equal in length (about 3 mm each).',
          commonMistake: 'Pulling the working thread too tight bunches the fabric into ripples—leave it lying gently on the surface.',
          stitches
        }
      ]
    }
  };
}

function buildBackstitchDrill() {
  const curvePts = sampleQuadraticBezier([-20, -4], [0, 8], [20, -4], 7);
  const stitches = [];

  for (let i = 0; i < curvePts.length - 1; i++) {
    // Backstitch emerges ahead (i+1) and plunges backward into previous hole (i).
    stitches.push({
      front: [point(...curvePts[i + 1]), point(...curvePts[i])],
      certainty: Certainty.OBSERVED
    });
  }

  return {
    id: 'drill-backstitch',
    category: LessonCategory.DRILL,
    title: 'Backstitch',
    subtitle: 'Crisp unbroken outline along a curve',
    difficulty: 'Beginner',
    estimatedMinutes: 6,
    prep: {
      fabric: 'Plain-weave linen (10 × 10 cm)',
      hoop: '4-inch hoop',
      needle: 'Crewel needle size 7',
      strands: '3 of 6 cotton strands',
      materials: [
        { id: 'prep-hoop', label: 'Mount linen taut in the hoop', detail: 'Even tension ensures uniform stitch length.' },
        { id: 'prep-thread', label: 'Thread 3 strands of dark contrasting cotton', detail: 'Secure the tail with an away knot or waste stitches.' }
      ]
    },
    graph: {
      title: 'Drill 2 · Backstitch',
      subtitle: '7 overlapping outline stitches',
      units: 'mm',
      fabric: { width: 62, height: 42, color: TUTORIAL_FABRIC_COLOR },
      transferPaths: [{ points: curvePts.map(pt => point(...pt)) }],
      threads: {
        ink: { name: 'Stranded cotton, indigo', color: '#2b4570', width: 0.65, material: ThreadMaterial.COTTON, strands: 3 }
      },
      steps: [
        {
          title: 'Continuous outline',
          technique: 'Backstitch',
          techniqueId: StitchTechnique.BACKSTITCH,
          thread: 'ink',
          note: 'Come up one stitch length ahead on the line, then stitch backward into the exact hole where the previous stitch ended.',
          leftHandedNote: 'Moving right-to-left, come up one stitch length ahead on the line and stitch back into the previous stitch hole.',
          commonMistake: 'Entering slightly beside the previous hole instead of into it leaves tiny visible gaps in your outline.',
          stitches
        }
      ]
    }
  };
}

function buildStemDrill() {
  const spinePts = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = -22 + t * 44;
    const y = Math.sin(t * Math.PI * 1.4) * 5.5;
    spinePts.push([x, y]);
  }

  const stitches = [];
  for (let i = 0; i + 2 < spinePts.length; i += 2) {
    const offset = (i / 2) % 2 === 0 ? 0.12 : -0.12;
    stitches.push({
      front: [
        point(spinePts[i][0], spinePts[i][1] + offset),
        point(spinePts[i + 2][0], spinePts[i + 2][1] + offset)
      ],
      certainty: Certainty.OBSERVED
    });
  }

  return {
    id: 'drill-stem',
    category: LessonCategory.DRILL,
    title: 'Stem Stitch',
    subtitle: 'Rope-like textured line for stems and vines',
    difficulty: 'Beginner',
    estimatedMinutes: 8,
    prep: {
      fabric: 'Linen or cotton twill',
      hoop: '4-inch hoop',
      needle: 'Crewel needle size 6',
      strands: '4 of 6 cotton strands',
      materials: [
        { id: 'prep-hoop', label: 'Hoop linen smoothly', detail: 'Avoid pulling bias threads crooked.' },
        { id: 'prep-thread', label: 'Separate 4 strands of forest green cotton', detail: 'Thicker thread accentuates the classic twisted rope texture.' }
      ]
    },
    graph: {
      title: 'Drill 3 · Stem Stitch',
      subtitle: '9 rope-textured stitches',
      units: 'mm',
      fabric: { width: 64, height: 42, color: TUTORIAL_FABRIC_COLOR },
      transferPaths: [{ points: spinePts.map(pt => point(...pt)) }],
      threads: {
        vine: { name: 'Stranded cotton, moss', color: '#3b6434', width: 0.72, material: ThreadMaterial.COTTON, strands: 4 }
      },
      steps: [
        {
          title: 'Twisted stem line',
          technique: 'Stem stitch',
          techniqueId: StitchTechnique.STEM,
          thread: 'vine',
          note: 'Take forward stitches of equal length while keeping the working thread consistently below/to the right of your needle.',
          leftHandedNote: 'Work right-to-left while keeping the working thread consistently below/to the left of your needle.',
          commonMistake: 'Switching which side you hold the thread on mid-line breaks the rope twist and creates a flat bump.',
          stitches
        }
      ]
    }
  };
}

function buildSatinDrill() {
  const base = [-11, -7];
  const tip = [11, 7];
  const axis = [tip[0] - base[0], tip[1] - base[1]];
  const len = Math.hypot(axis[0], axis[1]);
  const dir = [axis[0] / len, axis[1] / len];
  const normal = [-dir[1], dir[0]];
  const count = 14;
  const width = 4.6;
  const slant = 1.2;

  const leftOutline = [];
  const rightOutline = [];
  const stitches = [];

  for (let i = 0; i < count; i++) {
    const s = 0.06 + (0.88 * i) / (count - 1);
    const w = width * Math.sin(Math.PI * Math.pow(s, 0.85)) + 0.35;
    const mid = [base[0] + axis[0] * s, base[1] + axis[1] * s];
    const pA = point(mid[0] - normal[0] * w - dir[0] * slant, mid[1] - normal[1] * w - dir[1] * slant);
    const pB = point(mid[0] + normal[0] * w + dir[0] * slant, mid[1] + normal[1] * w + dir[1] * slant);
    leftOutline.push(pA);
    rightOutline.push(pB);
    stitches.push({ front: [pA, pB], certainty: Certainty.OBSERVED });
  }

  const leafOutline = [point(...base), ...leftOutline, point(...tip), ...rightOutline.reverse(), point(...base)];

  return {
    id: 'drill-satin',
    category: LessonCategory.DRILL,
    title: 'Slanted Satin Stitch',
    subtitle: 'Smooth, glossy fill inside a leaf boundary',
    difficulty: 'Intermediate',
    estimatedMinutes: 10,
    prep: {
      fabric: 'Tightly woven linen',
      hoop: '4-inch hoop',
      needle: 'Crewel needle size 7',
      strands: '2 of 6 silk or cotton strands',
      materials: [
        { id: 'prep-hoop', label: 'Tighten the hoop screw firmly', detail: 'Satin stitches pull inward—loose fabric will pucker.' },
        { id: 'prep-strands', label: 'Strip 2 strands individually, then recombine', detail: 'Parallel strands lie flatter and reflect light evenly.' }
      ]
    },
    graph: {
      title: 'Drill 4 · Slanted Satin Stitch',
      subtitle: '14 parallel leaf-fill stitches',
      units: 'mm',
      fabric: { width: 54, height: 42, color: TUTORIAL_FABRIC_COLOR },
      transferPaths: [{ points: leafOutline, closed: true }],
      threads: {
        sage: { name: 'Silk floss, sage', color: '#5f8442', width: 0.78, material: ThreadMaterial.SILK, strands: 2 }
      },
      steps: [
        {
          title: 'Parallel slanted fill',
          technique: 'Slanted satin stitch',
          techniqueId: StitchTechnique.SATIN,
          thread: 'sage',
          note: 'Emerge just outside one drawn leaf edge and plunge just outside the opposite edge, keeping every stitch parallel at a gentle slant.',
          leftHandedNote: 'Keep the same parallel slant across the leaf; let the thread untwist by dangling the needle every few stitches.',
          commonMistake: 'Crowding holes on the inner curve or twisting the strands causes lumpy ridges instead of a smooth satin surface.',
          stitches
        }
      ]
    }
  };
}

function buildLazyDaisyDrill() {
  const center = [0, 0];
  const stitches = [];
  const transferPaths = [];

  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const dir = [Math.cos(angle), Math.sin(angle)];
    const ortho = [-dir[1], dir[0]];
    const at = (r, s) => [
      center[0] + dir[0] * r + ortho[0] * s,
      center[1] + dir[1] * r + ortho[1] * s
    ];
    const innerR = 2.6;
    const loopLen = 9.5;
    const loopW = 3.0;

    const loopPts = [
      at(innerR, 0.25),
      at(innerR + loopLen * 0.35, loopW * 0.9),
      at(innerR + loopLen * 0.8, loopW * 0.7),
      at(innerR + loopLen, 0),
      at(innerR + loopLen * 0.8, -loopW * 0.7),
      at(innerR + loopLen * 0.35, -loopW * 0.9),
      at(innerR, -0.25)
    ].map(pt => point(...pt));

    transferPaths.push({ points: loopPts });
    const entryA = loopPts[0];
    const exitB = loopPts[loopPts.length - 1];
    stitches.push({
      front: loopPts,
      certainty: Certainty.OBSERVED,
      interlacePoint: point(...at(innerR + loopLen - 0.6, 0)),
      formula: {
        a: entryA,
        b: exitB,
        k: 0,
        interlaceMode: InterlaceMode.LINKED,
        threadSystem: ThreadSystem.STANDARD
      },
      note: `Petal ${i + 1} loop`
    });
    const tieA = point(...at(innerR + loopLen - 0.6, 0));
    const tieB = point(...at(innerR + loopLen + 1.0, 0));
    stitches.push({
      front: [
        tieA,
        point(...at(innerR + loopLen + 0.15, 0), 0.75),
        tieB
      ],
      certainty: Certainty.OBSERVED,
      formula: {
        a: tieA,
        b: tieB,
        k: 0,
        interlaceMode: InterlaceMode.INDEPENDENT,
        threadSystem: ThreadSystem.STANDARD
      },
      note: `Tie over petal ${i + 1} tip`
    });
  }

  return {
    id: 'drill-lazy-daisy',
    category: LessonCategory.DRILL,
    title: 'Detached Chain (Lazy Daisy)',
    subtitle: '4 petal loops with tip anchor stitches',
    difficulty: 'Beginner',
    estimatedMinutes: 8,
    prep: {
      fabric: 'Linen or cotton',
      hoop: '4-inch hoop',
      needle: 'Crewel needle size 7',
      strands: '3 of 6 cotton strands',
      materials: [
        { id: 'prep-hoop', label: 'Stretch fabric firmly in hoop', detail: 'Good tension keeps petal loops open and symmetrical.' },
        { id: 'prep-pen', label: 'Mark a small center ring and 4 petal tips', detail: 'Equal radii give balanced petals.' }
      ]
    },
    graph: {
      title: 'Drill 5 · Detached Chain (Lazy Daisy)',
      subtitle: '4 petals (loop + anchor tie)',
      units: 'mm',
      fabric: { width: 48, height: 48, color: TUTORIAL_FABRIC_COLOR },
      transferPaths,
      threads: {
        petal: { name: 'Stranded cotton, rose', color: '#c44d56', width: 0.7, material: ThreadMaterial.COTTON, strands: 3 }
      },
      steps: [
        {
          title: 'Loop & tip anchor',
          technique: 'Detached chain (lazy daisy)',
          techniqueId: StitchTechnique.LAZY_DAISY,
          thread: 'petal',
          note: 'Form a loose teardrop loop returning to the petal base, then bring the needle up inside the tip and plunge just outside to tack it.',
          leftHandedNote: 'Pin the loop gently with your right thumb while bringing the needle up inside the petal tip to tack it down.',
          commonMistake: 'Pulling the loop tight before making the tip tack collapses the petal into a straight line.',
          stitches
        }
      ]
    }
  };
}

function buildFrenchKnotDrill() {
  const centers = [
    [0, 0],
    [-4.5, 2.5],
    [4.5, 2.5],
    [-3.5, -3.8],
    [3.5, -3.8]
  ];

  const stitches = centers.map(([cx, cy]) => {
    const entryA = point(cx + 0.4, cy);
    const exitB = point(cx + 0.1, cy + 0.35);
    const pts = [entryA];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 4;
      pts.push(point(cx + 0.48 * Math.cos(a), cy + 0.48 * Math.sin(a), 0.35 + 0.045 * k));
    }
    pts.push(exitB);
    return {
      front: pts,
      certainty: Certainty.OBSERVED,
      formula: {
        a: entryA,
        b: exitB,
        k: 2,
        interlaceMode: InterlaceMode.INDEPENDENT,
        threadSystem: ThreadSystem.STANDARD
      }
    };
  });

  const transferPaths = centers.map(([cx, cy]) => ({
    points: [point(cx - 0.5, cy), point(cx + 0.5, cy)]
  }));

  return {
    id: 'drill-french-knot',
    category: LessonCategory.DRILL,
    title: 'French Knot (2 Wraps)',
    subtitle: '5 dimensional seed knots without loose loops',
    difficulty: 'Intermediate',
    estimatedMinutes: 8,
    prep: {
      fabric: 'Medium linen',
      hoop: '4-inch hoop (or stand if available)',
      needle: 'Milliner / straw needle or crewel size 6',
      strands: '3 of 6 cotton strands',
      materials: [
        { id: 'prep-needle', label: 'Use a smooth, uniform-shaft needle if possible', detail: 'A wide eye can snag the knot wraps as you pull through.' },
        { id: 'prep-hands', label: 'Keep your non-dominant hand free to hold tension', detail: 'Resting the hoop on a table edge frees both hands.' }
      ]
    },
    graph: {
      title: 'Drill 6 · French Knot',
      subtitle: '5 knots · 2 wraps each',
      units: 'mm',
      fabric: { width: 42, height: 38, color: TUTORIAL_FABRIC_COLOR },
      transferPaths,
      threads: {
        ochre: { name: 'Stranded cotton, marigold', color: '#d89b28', width: 0.72, material: ThreadMaterial.COTTON, strands: 3 }
      },
      steps: [
        {
          title: 'Two-wrap knots',
          technique: 'French knot',
          techniqueId: StitchTechnique.FRENCH_KNOT,
          thread: 'ochre',
          note: 'Emerge at the mark, wrap the thread twice around the needle, slide wraps down to the fabric, and plunge one thread-width beside the entry hole.',
          leftHandedNote: 'Hold the wrapped thread taut with your right hand while guiding the needle down with your left hand.',
          commonMistake: 'Plunging back into the exact same hole pulls the entire knot straight through to the back of the cloth!',
          stitches
        }
      ]
    }
  };
}

function buildFlowerSprigProject() {
  const flowerCenter = [0, 13];
  const stemCurve = sampleQuadraticBezier([0, -32], [7, -16], [0, -1], 14);
  const stem = [];
  for (let i = 0; i + 2 < stemCurve.length; i += 2) {
    const offset = (i / 2) % 2 ? 0.12 : -0.12;
    stem.push({
      front: [
        point(stemCurve[i][0] + offset, stemCurve[i][1]),
        point(stemCurve[i + 2][0] + offset, stemCurve[i + 2][1])
      ],
      certainty: Certainty.OBSERVED
    });
  }

  const buildLeaf = (base, tip, width, count) => {
    const axis = [tip[0] - base[0], tip[1] - base[1]];
    const length = Math.hypot(axis[0], axis[1]);
    const dir = [axis[0] / length, axis[1] / length];
    const normal = [-dir[1], dir[0]];
    const slant = 0.75;
    const stitches = [];
    const sideA = [];
    const sideB = [];

    for (let i = 0; i < count; i++) {
      const s = 0.06 + (0.88 * i) / (count - 1);
      const w = width * Math.sin(Math.PI * Math.pow(s, 0.8)) + 0.25;
      const mid = [base[0] + axis[0] * s, base[1] + axis[1] * s];
      const pA = point(mid[0] - normal[0] * w - dir[0] * slant, mid[1] - normal[1] * w - dir[1] * slant);
      const pB = point(mid[0] + normal[0] * w + dir[0] * slant, mid[1] + normal[1] * w + dir[1] * slant);
      sideA.push(pA);
      sideB.push(pB);
      stitches.push({ front: [pA, pB], certainty: Certainty.OBSERVED });
    }
    return {
      stitches,
      outline: [point(...base), ...sideA, point(...tip), ...sideB.reverse(), point(...base)]
    };
  };

  const leftLeafData = buildLeaf([0, -13], [-15, -5], 3.4, 15);
  const rightLeafData = buildLeaf([0.6, -21], [14, -14], 3.2, 14);

  const petals = [];
  const petalOutlines = [];
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 2 + (i * Math.PI) / 3;
    const dir = [Math.cos(angle), Math.sin(angle)];
    const ortho = [-dir[1], dir[0]];
    const at = (r, s) => [
      flowerCenter[0] + dir[0] * r + ortho[0] * s,
      flowerCenter[1] + dir[1] * r + ortho[1] * s
    ];
    const loopLen = 8.5;
    const loopWidth = 2.6;
    const innerR = 2.4;

    const loopPts = [
      at(innerR, 0.2),
      at(innerR + loopLen * 0.35, loopWidth * 0.9),
      at(innerR + loopLen * 0.8, loopWidth * 0.7),
      at(innerR + loopLen, 0),
      at(innerR + loopLen * 0.8, -loopWidth * 0.7),
      at(innerR + loopLen * 0.35, -loopWidth * 0.9),
      at(innerR, -0.2)
    ].map(pt => point(...pt));

    petalOutlines.push({ points: loopPts });
    petals.push({ front: loopPts, certainty: Certainty.OBSERVED, note: 'Petal loop' });
    petals.push({
      front: [
        point(...at(innerR + loopLen - 0.6, 0)),
        point(...at(innerR + loopLen + 0.15, 0), 0.75),
        point(...at(innerR + loopLen + 0.9, 0))
      ],
      certainty: Certainty.OBSERVED,
      note: 'Tie over loop tip'
    });
  }

  const knotCenters = [
    [0, 0], [1.6, 0.7], [-1.5, 0.8], [0.6, -1.5], [-0.9, -1.3]
  ];
  const knots = knotCenters.map(([kx, ky]) => {
    const cx = flowerCenter[0] + kx;
    const cy = flowerCenter[1] + ky;
    const pts = [point(cx + 0.4, cy)];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 4;
      pts.push(point(cx + 0.45 * Math.cos(a), cy + 0.45 * Math.sin(a), 0.35 + 0.045 * k));
    }
    pts.push(point(cx + 0.08, cy + 0.3));
    return { front: pts, certainty: Certainty.OBSERVED };
  });

  const ringRadius = 13.4;
  const ringPts = [];
  for (let deg = -90; deg <= 270; deg += 10) {
    const rad = (deg * Math.PI) / 180;
    ringPts.push(point(flowerCenter[0] + ringRadius * Math.cos(rad), flowerCenter[1] + ringRadius * Math.sin(rad)));
  }

  const couchingTacks = [];
  for (let deg = -80; deg <= 260; deg += 20) {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    couchingTacks.push({
      front: [
        point(flowerCenter[0] + (ringRadius - 0.95) * cos, flowerCenter[1] + (ringRadius - 0.95) * sin),
        point(flowerCenter[0] + ringRadius * cos, flowerCenter[1] + ringRadius * sin, 1.0),
        point(flowerCenter[0] + (ringRadius + 0.95) * cos, flowerCenter[1] + (ringRadius + 0.95) * sin)
      ],
      certainty: Certainty.OBSERVED
    });
  }

  return {
    id: 'project-flower-sprig',
    category: LessonCategory.PROJECT,
    title: 'Botanical Flower Sprig',
    subtitle: 'Full 6-step guided motif combining 5 core stitches',
    difficulty: 'All levels',
    estimatedMinutes: 35,
    prep: {
      fabric: 'Natural unbleached linen (15 × 15 cm)',
      hoop: '5-inch wooden hoop',
      needle: 'Crewel size 7 + Chenille size 22 (for plunging gold)',
      strands: '2–3 strands silk or cotton + 1 gold cord',
      materials: [
        { id: 'prep-hoop', label: 'Stretch linen in a 5-inch hoop', detail: 'Center the motif with generous margin for holding.' },
        { id: 'prep-transfer', label: 'Transfer the stem, leaves, petals, and outer ring', detail: 'Use a light blue water-soluble marker.' },
        { id: 'prep-palette', label: 'Lay out dark green, sage, madder red, ochre, and gold threads', detail: 'Pre-cut 40 cm lengths to avoid silk fuzzing.' }
      ]
    },
    graph: {
      title: 'Project · Botanical Flower Sprig',
      subtitle: '6 steps · stem, satin, lazy daisy, knots & couching',
      units: 'mm',
      fabric: { width: 88, height: 88, color: TUTORIAL_FABRIC_COLOR },
      transferPaths: [
        { points: stemCurve.map(pt => point(...pt)) },
        { points: leftLeafData.outline, closed: true },
        { points: rightLeafData.outline, closed: true },
        ...petalOutlines,
        { points: ringPts, closed: true }
      ],
      threads: {
        stem: { name: 'Silk floss, dark green', color: '#3f5a2e', width: 0.62, material: ThreadMaterial.SILK, strands: 3 },
        leaf: { name: 'Silk floss, sage green', color: '#6f8a45', width: 0.68, material: ThreadMaterial.SILK, strands: 2 },
        petal: { name: 'Silk floss, madder red', color: '#a8433b', width: 0.65, material: ThreadMaterial.SILK, strands: 3 },
        knot: { name: 'Silk floss, ochre', color: '#cf9a33', width: 0.7, material: ThreadMaterial.SILK, strands: 3 },
        gold: { name: 'Gilt passing thread', color: '#e0b257', width: 0.9, material: ThreadMaterial.METAL, strands: 1 },
        couch: { name: 'Silk, crimson (couching)', color: '#8a2626', width: 0.3, material: ThreadMaterial.SILK, strands: 1 }
      },
      steps: [
        {
          title: 'Stem',
          technique: 'Stem stitch',
          techniqueId: StitchTechnique.STEM,
          thread: 'stem',
          note: 'Work upward from the base of the stem, keeping the working thread consistently on the right side of the needle.',
          leftHandedNote: 'Work upward from the base of the stem, keeping the working thread consistently on the left side of the needle.',
          commonMistake: 'Taking overly long stitches around the curve turns the stem into sharp corners instead of a smooth arc.',
          stitches: stem
        },
        {
          title: 'Left leaf',
          technique: 'Slanted satin stitch',
          techniqueId: StitchTechnique.SATIN,
          thread: 'leaf',
          note: 'Fill the leaf from base to tip with smooth parallel stitches slanted roughly 20° from the vein.',
          leftHandedNote: 'Fill the leaf from base to tip with smooth parallel stitches at a consistent 20° slant.',
          commonMistake: 'Allowing the angle to drift toward perpendicular mid-leaf.',
          stitches: leftLeafData.stitches
        },
        {
          title: 'Right leaf',
          technique: 'Slanted satin stitch',
          techniqueId: StitchTechnique.SATIN,
          thread: 'leaf',
          note: 'Mirror the same 20° slant from base to tip so both leaves catch the light uniformly.',
          leftHandedNote: 'Match the slant angle of the first leaf so both leaves catch the light uniformly.',
          commonMistake: 'Leaving tiny fabric slivers showing between edge stitches.',
          stitches: rightLeafData.stitches
        },
        {
          title: 'Blossom petals',
          technique: 'Detached chain (lazy daisy)',
          techniqueId: StitchTechnique.LAZY_DAISY,
          thread: 'petal',
          note: 'Work 6 radial teardrop loops around the blossom center, anchoring each tip with a tiny straight tack.',
          leftHandedNote: 'Support each petal loop gently with your right thumb before placing the tip anchor stitch.',
          commonMistake: 'Tightening the loop too far before tacking the tip.',
          stitches: petals
        },
        {
          title: 'Flower center',
          technique: 'French knot (2 wraps)',
          techniqueId: StitchTechnique.FRENCH_KNOT,
          thread: 'knot',
          note: 'Fill the flower heart with 5 plump French knots spaced slightly apart so each bead stays distinct.',
          leftHandedNote: 'Hold the two wraps taut with your right hand while sliding the needle down with your left.',
          commonMistake: 'Letting the wraps go slack before the needle passes through.',
          stitches: knots
        },
        {
          title: 'Laid gold halo & couching',
          technique: 'Laid metal + couching',
          techniqueId: StitchTechnique.COUCHING,
          thread: 'gold',
          note: 'Lay the metallic thread along the outer circle, then secure it every 4–5 mm with small perpendicular crimson couching stitches.',
          leftHandedNote: 'Guide the laid gold thread along the drawn circle while tying perpendicular crimson tacks evenly around the halo.',
          commonMistake: 'Tying the couching stitches at an angle instead of straight across makes the gold halo look jagged.',
          stitches: [
            { front: ringPts, certainty: Certainty.OBSERVED, note: 'Laid gilt halo' },
            ...couchingTacks.map(tack => ({ ...tack, thread: 'couch' }))
          ]
        }
      ]
    }
  };
}

function buildChainInterlaceDrill() {
  const spineCount = 6;
  const spinePts = [];
  for (let i = 0; i <= spineCount; i++) {
    const t = i / spineCount;
    const x = -15 + t * 30;
    const y = Math.sin(t * Math.PI) * 3.2;
    spinePts.push([x, y]);
  }

  const stitches = [];
  const loopW = 1.85;

  for (let i = 0; i < spineCount; i++) {
    const curr = spinePts[i];
    const next = spinePts[i + 1];
    const dx = next[0] - curr[0];
    const dy = next[1] - curr[1];
    const len = Math.max(0.1, Math.hypot(dx, dy));
    const dir = [dx / len, dy / len];
    const ortho = [-dir[1], dir[0]];

    const baseOffset = 0.28;
    const tipExtend = 0.85;
    const entryA = point(curr[0] + ortho[0] * baseOffset, curr[1] + ortho[1] * baseOffset);
    const exitB = point(curr[0] - ortho[0] * baseOffset, curr[1] - ortho[1] * baseOffset);
    const tipPt = [next[0] + dir[0] * tipExtend, next[1] + dir[1] * tipExtend];

    const loopPts = [
      entryA,
      point(curr[0] + dir[0] * len * 0.38 + ortho[0] * loopW, curr[1] + dir[1] * len * 0.38 + ortho[1] * loopW),
      point(curr[0] + dir[0] * len * 0.85 + ortho[0] * (loopW * 0.82), curr[1] + dir[1] * len * 0.85 + ortho[1] * (loopW * 0.82)),
      point(tipPt[0], tipPt[1]),
      point(curr[0] + dir[0] * len * 0.85 - ortho[0] * (loopW * 0.82), curr[1] + dir[1] * len * 0.85 - ortho[1] * (loopW * 0.82)),
      point(curr[0] + dir[0] * len * 0.38 - ortho[0] * loopW, curr[1] + dir[1] * len * 0.38 - ortho[1] * loopW),
      exitB
    ];

    stitches.push({
      front: loopPts,
      certainty: Certainty.OBSERVED,
      interlacePoint: point(next[0], next[1]),
      formula: {
        a: entryA,
        b: exitB,
        k: 0,
        interlaceMode: InterlaceMode.LINKED,
        threadSystem: ThreadSystem.STANDARD
      },
      note: `Chain link ${i + 1}`
    });
  }

  return {
    id: 'drill-chain-interlace',
    category: LessonCategory.DRILL,
    title: 'Interlaced Chain (Bian Zigu)',
    subtitle: '6 interlocked silk loops that cinch around the next link',
    difficulty: 'Intermediate',
    estimatedMinutes: 10,
    prep: {
      fabric: 'Tightly woven silk or evenweave linen (10 × 10 cm)',
      hoop: '4-inch embroidery hoop',
      needle: 'Crewel needle size 8',
      strands: '3 silk floss strands',
      materials: [
        { id: 'prep-hoop', label: 'Tension cloth evenly in hoop', detail: 'Interlocked links sit flattest on crisp fabric.' },
        { id: 'prep-transfer', label: 'Mark a gentle curved spine with 5 mm ticks', detail: 'Equal tick spacing gives uniform chain links.' }
      ]
    },
    graph: {
      title: 'Drill 7 · Interlaced Chain (Bian Zigu)',
      subtitle: '6 linked loops · L=1 interlace topology',
      units: 'mm',
      fabric: { width: 52, height: 36, color: TUTORIAL_FABRIC_COLOR },
      transferPaths: [{ points: spinePts.map(pt => point(...pt)) }],
      threads: {
        cerulean: { name: 'Silk floss, cerulean', color: '#2d6a8e', width: 0.66, material: ThreadMaterial.SILK, strands: 3 }
      },
      steps: [
        {
          title: 'Interlocked chain links',
          technique: 'Chain stitch (Bian Zigu)',
          techniqueId: StitchTechnique.CHAIN,
          thread: 'cerulean',
          note: 'Emerge inside the tip of the previous loop, plunge straight down beside your exit hole, and cinch gently around the next catch point.',
          leftHandedNote: 'Guide each teardrop loop open with your right thumb as the needle emerges inside its tip for the next link.',
          commonMistake: 'Pulling too hard flattens the link into a straight bar before the next stitch locks its tip open.',
          stitches
        }
      ]
    }
  };
}

function buildSuzhouSeedKnotDrill() {
  const specs = [
    { cx: -6.5, cy: -2.5, k: 2 },
    { cx: -2.0, cy: 2.0, k: 2 },
    { cx: 0.5, cy: -2.2, k: 3 },
    { cx: 4.0, cy: 2.2, k: 3 },
    { cx: 7.5, cy: -1.0, k: 3 }
  ];

  const stitches = specs.map(({ cx, cy, k }) => {
    const entryA = point(cx + 0.36, cy - 0.1);
    const exitB = point(cx - 0.1, cy + 0.24);
    const pts = [entryA];
    const stepCount = k * 6;
    for (let s = 0; s <= stepCount; s++) {
      const a = (s / stepCount) * Math.PI * 2 * k;
      pts.push(point(cx + 0.44 * Math.cos(a), cy + 0.44 * Math.sin(a), 0.32 + (s / stepCount) * (0.28 * k)));
    }
    pts.push(exitB);

    return {
      front: pts,
      certainty: Certainty.OBSERVED,
      formula: {
        a: entryA,
        b: exitB,
        k,
        interlaceMode: InterlaceMode.INDEPENDENT,
        threadSystem: ThreadSystem.STANDARD
      }
    };
  });

  const transferPaths = specs.map(({ cx, cy }) => ({
    points: [point(cx - 0.45, cy), point(cx + 0.45, cy)]
  }));

  return {
    id: 'drill-suzhou-seed',
    category: LessonCategory.DRILL,
    title: 'Suzhou Seed Knot (3 Wraps)',
    subtitle: 'Compare 2-wrap and 3-wrap coiled silk beads under tension',
    difficulty: 'Intermediate',
    estimatedMinutes: 10,
    prep: {
      fabric: 'Silk ground or fine evenweave linen',
      hoop: '4-inch hoop',
      needle: 'Thin milliner / straw needle size 8',
      strands: '3 silk floss strands',
      materials: [
        { id: 'prep-needle', label: 'Choose a straight-eye needle without a bulge', detail: 'Triple coils tighten cleanly when the eye glides smoothly.' },
        { id: 'prep-tension', label: 'Anchor wraps against the cloth surface before plunging', detail: 'Prevents uneven loops above the final seed bead.' }
      ]
    },
    graph: {
      title: 'Drill 8 · Suzhou Seed Knot (Jiezi)',
      subtitle: '5 dimensional knots · K=2 and K=3 air wraps',
      units: 'mm',
      fabric: { width: 42, height: 32, color: TUTORIAL_FABRIC_COLOR },
      transferPaths,
      threads: {
        persimmon: { name: 'Silk floss, persimmon', color: '#c85a32', width: 0.68, material: ThreadMaterial.SILK, strands: 3 }
      },
      steps: [
        {
          title: 'Multi-wrap seed knots',
          technique: 'Suzhou seed knot (Jiezi)',
          techniqueId: StitchTechnique.SEED_KNOT,
          thread: 'persimmon',
          note: 'Stitches 1–2 use 2 air wraps (K=2); stitches 3–5 step up to 3 wraps (K=3) to build a taller textured seed bead.',
          leftHandedNote: 'Keep steady tail tension with your right hand while guiding the needle vertically beside hole 1.',
          commonMistake: 'Dropping tension before plunging leaves loose wire hoops instead of a stacked 3D silk knot.',
          stitches
        }
      ]
    }
  };
}

export const TUTORIAL_LESSONS = Object.freeze([
  buildRunningDrill(),
  buildBackstitchDrill(),
  buildStemDrill(),
  buildSatinDrill(),
  buildLazyDaisyDrill(),
  buildFrenchKnotDrill(),
  buildChainInterlaceDrill(),
  buildSuzhouSeedKnotDrill(),
  buildFlowerSprigProject(),
  ...CHM_TUTORIAL_LESSONS
]);

export function getLessonById(lessonId) {
  return TUTORIAL_LESSONS.find(lesson => lesson.id === lessonId) || TUTORIAL_LESSONS[0];
}

/**
 * Returns the stitch graph for any tutorial lesson, resolving bundled CHM museum lessons lazily.
 */
export async function resolveLessonGraph(lesson, fetchTextFn) {
  if (lesson && lesson.graph) {
    return lesson.graph;
  }
  return loadChmLessonGraph(lesson.id, fetchTextFn);
}
