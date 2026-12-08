/**
 * Layer 1 (pure JS): Parametric hand-stitch kinematics evaluator for human learners.
 * Computes needle trajectory, working thread slack/loop/wrap curves, hole markers,
 * XPBD-tightened cinch physics, and phase cues across EMERGE -> FORM -> PLUNGE -> CINCH.
 */

import {
  Handedness,
  HoleKind,
  InterlaceMode,
  KINEMATICS_EMERGE_END,
  KINEMATICS_FORM_END,
  KINEMATICS_PLUNGE_END,
  KinematicsPhase,
  ObstacleKind,
  StitchTechnique,
  ThreadSystem,
  TightenMode,
  XPBD_DEFAULT_FRAMES,
  XPBD_DEFAULT_ITERATIONS,
  XPBD_DEFAULT_SUBSTEPS
} from '../constants.js';
import {
  sampleTrajectoryAt,
  sanitizePolyline,
  simulateStrandTightening
} from './strand-physics.js';

const WORKING_LIFT_MM = 3.6;
const NEEDLE_EMERGE_START_H = -4.2;
const NEEDLE_PLUNGE_END_H = -4.4;
const SLACK_BOW_SCALE = 0.28;
const STEM_SIDE_BOW_MM = 1.9;
const FRENCH_KNOT_DEFAULT_WRAPS = 2;
const SEED_KNOT_DEFAULT_WRAPS = 3;
const CURVE_SAMPLE_COUNT = 12;
const LOOP_RESAMPLE_COUNT = 22;
const KNOT_SEGMENTS_PER_WRAP = 12;
const COUCHING_OBSTACLE_RADIUS_MM = 6.0;

const trajectoryCache = new WeakMap();

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(t) {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpPoint3(a, b, t) {
  return [
    lerp(a[0], b[0], t),
    lerp(a[1], b[1], t),
    lerp(a[2] ?? 0, b[2] ?? 0, t)
  ];
}

function normalizeVec3(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-6) {
    return [0, 0, 1];
  }
  return [v[0] / len, v[1] / len, v[2] / len];
}

function to3DPoint(pt, defaultH = 0) {
  return [pt[0], pt[1], pt[2] != null ? pt[2] : defaultH];
}

function samplePolylineAt(points, t) {
  if (points.length === 0) return [0, 0, 0];
  if (points.length === 1) return points[0];

  const scaled = clamp01(t) * (points.length - 1);
  const idx = Math.min(points.length - 2, Math.floor(scaled));
  const local = scaled - idx;
  return lerpPoint3(points[idx], points[idx + 1], local);
}

function resamplePolyline3D(points, count) {
  const out = new Array(count + 1);
  for (let i = 0; i <= count; i++) {
    out[i] = samplePolylineAt(points, i / count);
  }
  return out;
}

function catmullRomAxis(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

/**
 * Resamples a polyline through a C1 Catmull-Rom spline while clamping exact endpoints.
 */
function sampleSmoothCurve3D(points, sampleCount) {
  if (points.length <= 2) {
    return resamplePolyline3D(points, sampleCount);
  }

  const out = new Array(sampleCount + 1);
  const lastIdx = points.length - 1;

  for (let i = 0; i <= sampleCount; i++) {
    if (i === 0) {
      out[i] = [...points[0]];
      continue;
    }
    if (i === sampleCount) {
      out[i] = [...points[lastIdx]];
      continue;
    }

    const u = i / sampleCount;
    const scaled = u * lastIdx;
    const idx = Math.min(lastIdx - 1, Math.floor(scaled));
    const t = scaled - idx;

    const p0 = points[Math.max(0, idx - 1)];
    const p1 = points[idx];
    const p2 = points[idx + 1];
    const p3 = points[Math.min(lastIdx, idx + 2)];

    out[i] = [
      catmullRomAxis(p0[0], p1[0], p2[0], p3[0], t),
      catmullRomAxis(p0[1], p1[1], p2[1], p3[1], t),
      catmullRomAxis(p0[2] ?? 0, p1[2] ?? 0, p2[2] ?? 0, p3[2] ?? 0, t)
    ];
  }

  return out;
}

function blendPolylines(polyA, polyB, alpha, sampleCount) {
  const k = clamp01(alpha);
  const count = sampleCount || Math.max(polyA.length, polyB.length) - 1;
  const out = new Array(count + 1);

  for (let i = 0; i <= count; i++) {
    const s = i / count;
    const pA = samplePolylineAt(polyA, s);
    const pB = samplePolylineAt(polyB, s);
    out[i] = lerpPoint3(pA, pB, k);
  }
  return out;
}

/**
 * Formats Yao et al. (A, B, K, L, P) stitch formula metadata into a concise summary pill.
 */
export function formatFormulaLabel(formula) {
  if (!formula || typeof formula !== 'object') {
    return null;
  }

  const k = Number.isFinite(formula.k) ? formula.k : 0;
  const isLinked = formula.interlaceMode === InterlaceMode.LINKED;
  const isGilding = formula.threadSystem === ThreadSystem.GILDING;

  const parts = [`K=${k}`];
  parts.push(isLinked ? 'L=1 Interlaced' : 'L=0');
  parts.push(isGilding ? 'P=1 Gilding' : 'P=0');

  if (Array.isArray(formula.a) && Array.isArray(formula.b)) {
    const ax = Number(formula.a[0]).toFixed(1);
    const ay = Number(formula.a[1]).toFixed(1);
    const bx = Number(formula.b[0]).toFixed(1);
    const by = Number(formula.b[1]).toFixed(1);
    parts.unshift(`A(${ax},${ay})->B(${bx},${by})`);
  }

  return parts.join(' · ');
}

function buildSlackArc(entryPt, tipPt, sideOffsetVec, sagBoost = 0) {
  const span = Math.hypot(tipPt[0] - entryPt[0], tipPt[1] - entryPt[1]);
  const apexBoost = Math.max(0.9, span * SLACK_BOW_SCALE) + sagBoost;
  const pts = [];

  for (let i = 0; i <= CURVE_SAMPLE_COUNT; i++) {
    const s = i / CURVE_SAMPLE_COUNT;
    const base = lerpPoint3(entryPt, tipPt, s);
    const arch = Math.sin(Math.PI * s);
    base[0] += sideOffsetVec[0] * arch;
    base[1] += sideOffsetVec[1] * arch;
    base[2] += arch * apexBoost;
    pts.push(base);
  }
  return pts;
}

function buildLooseStandardArc(entry, exit, sideVec, radius) {
  const span = Math.hypot(exit[0] - entry[0], exit[1] - entry[1]);
  const apexZ = Math.max(radius * 2.2, Math.min(2.0, span * 0.24));
  const pts = [];

  for (let i = 0; i <= CURVE_SAMPLE_COUNT; i++) {
    const s = i / CURVE_SAMPLE_COUNT;
    const base = lerpPoint3(entry, exit, s);
    const arch = Math.sin(Math.PI * s);
    base[0] += sideVec[0] * 0.42 * arch;
    base[1] += sideVec[1] * 0.42 * arch;
    base[2] = arch * apexZ;
    pts.push(base);
  }
  return pts;
}

function buildLooseKnotCurve(entry, exit, radius, wraps, wrapDirection) {
  const cx = (entry[0] + exit[0]) * 0.5;
  const cy = (entry[1] + exit[1]) * 0.5;
  const looseRadius = Math.max(radius * 2.5, 0.78);
  const pitch = radius * 2.15;
  const baseZ = radius * 1.1;
  const topZ = baseZ + wraps * pitch;
  const coilSteps = wraps * KNOT_SEGMENTS_PER_WRAP;

  const pts = [[entry[0], entry[1], 0]];

  // Wind open helical coils up from the cloth face so XPBD contracts them onto the axial tail.
  for (let i = 0; i <= coilSteps; i++) {
    const frac = i / coilSteps;
    const angle = wrapDirection * frac * Math.PI * 2 * wraps;
    pts.push([
      cx + Math.cos(angle) * looseRadius,
      cy + Math.sin(angle) * looseRadius,
      lerp(baseZ, topZ, frac)
    ]);
  }

  // Arch cleanly over the top lip and descend straight down the central core toward hole B.
  const lipRadius = looseRadius * 0.42;
  const endAngle = wrapDirection * Math.PI * 2 * wraps;
  pts.push([
    cx + Math.cos(endAngle) * lipRadius,
    cy + Math.sin(endAngle) * lipRadius,
    topZ + radius * 0.42
  ]);
  pts.push([cx, cy, topZ + radius * 0.25]);
  pts.push([cx, cy, lerp(topZ, baseZ, 0.45)]);
  pts.push([lerp(cx, exit[0], 0.5), lerp(cy, exit[1], 0.5), radius * 1.05]);
  pts.push([exit[0], exit[1], 0]);

  return sanitizePolyline(pts);
}

function buildLooseChainLoopCurve(frontPoints, radius, spreadFactor = 0.18, archFactor = 3.0) {
  const base3D = frontPoints.map(pt => to3DPoint(pt, 0));
  const sampled = sampleSmoothCurve3D(base3D, LOOP_RESAMPLE_COUNT);

  let cx = 0;
  let cy = 0;
  for (const pt of sampled) {
    cx += pt[0];
    cy += pt[1];
  }
  cx /= sampled.length;
  cy /= sampled.length;

  const maxArchZ = radius * archFactor;
  const pts = sampled.map((pt, idx) => {
    if (idx === 0 || idx === LOOP_RESAMPLE_COUNT) {
      return [pt[0], pt[1], 0];
    }
    const s = idx / LOOP_RESAMPLE_COUNT;
    const arch = Math.sin(Math.PI * s);
    const radialSpread = 1 + spreadFactor * arch;
    return [
      cx + (pt[0] - cx) * radialSpread,
      cy + (pt[1] - cy) * radialSpread,
      arch * maxArchZ
    ];
  });

  return sanitizePolyline(pts);
}

function buildLaidCordDrape(frontPoints, radius) {
  const lastIdx = frontPoints.length - 1;
  return frontPoints.map((pt, idx) => {
    if (idx === 0 || idx === lastIdx) {
      return [pt[0], pt[1], 0];
    }
    return [pt[0], pt[1], pt[2] != null ? pt[2] : radius * 0.95];
  });
}

function resolveKnotWraps(stitchRecord) {
  const formulaK = stitchRecord.st && stitchRecord.st.formula && stitchRecord.st.formula.k;
  if (typeof formulaK === 'number' && formulaK >= 1) {
    return Math.round(formulaK);
  }
  return stitchRecord.techniqueId === StitchTechnique.SEED_KNOT
    ? SEED_KNOT_DEFAULT_WRAPS
    : FRENCH_KNOT_DEFAULT_WRAPS;
}

function resolvePinPointFromLoop(frontPoints, fracFromBase = 0.8) {
  const entry = frontPoints[0];
  const exit = frontPoints[frontPoints.length - 1];
  const midBase = [(entry[0] + exit[0]) * 0.5, (entry[1] + exit[1]) * 0.5];
  const apex = frontPoints[Math.floor(frontPoints.length / 2)] || midBase;
  return [
    lerp(midBase[0], apex[0], fracFromBase),
    lerp(midBase[1], apex[1], fracFromBase)
  ];
}

function buildTighteningSpec(stitchRecord, handedness, context) {
  const front = stitchRecord.st.front;
  const radius = Math.max(0.12, stitchRecord.r || 0.3);
  const technique = stitchRecord.techniqueId || StitchTechnique.GENERIC;
  const entry = to3DPoint(front[0], 0);
  const exit = to3DPoint(front[front.length - 1], 0);
  const sideSign = handedness === Handedness.LEFT ? -1 : 1;

  if (technique === StitchTechnique.FRENCH_KNOT || technique === StitchTechnique.SEED_KNOT) {
    const wraps = resolveKnotWraps(stitchRecord);
    const looseCurve = buildLooseKnotCurve(entry, exit, radius, wraps, sideSign);
    return {
      tightenMode: TightenMode.PHYSICS,
      looseCurve,
      shrinkTargetRatio: wraps >= 3 ? 0.42 : 0.46,
      frameCount: 16,
      substeps: 7,
      iterations: 7,
      obstacles: [],
      settleGravity: 0.003
    };
  }

  if (technique === StitchTechnique.CHAIN) {
    const looseCurve = buildLooseChainLoopCurve(front, radius);
    const catchPt = stitchRecord.st.interlacePoint ||
      (context && context.nextStitchEntry) ||
      resolvePinPointFromLoop(front, 0.82);

    const obstacles = [
      {
        kind: ObstacleKind.PIN,
        start: [catchPt[0], catchPt[1], 0],
        end: [catchPt[0], catchPt[1], radius * 4.5],
        radius: radius * 1.18
      }
    ];
    if (context && Array.isArray(context.prevStitchPoints) && context.prevStitchPoints.length >= 2) {
      obstacles.push({
        kind: ObstacleKind.THREAD,
        points: context.prevStitchPoints,
        radius
      });
    }

    return {
      tightenMode: TightenMode.PHYSICS,
      looseCurve,
      shrinkTargetRatio: 0.68,
      frameCount: XPBD_DEFAULT_FRAMES,
      substeps: XPBD_DEFAULT_SUBSTEPS,
      iterations: XPBD_DEFAULT_ITERATIONS,
      obstacles,
      settleGravity: 0.005
    };
  }

  if (technique === StitchTechnique.LAZY_DAISY) {
    const isTie = Boolean(stitchRecord.st.note && /tie/i.test(stitchRecord.st.note)) || front.length <= 3;
    if (!isTie && front.length > 3) {
      const looseCurve = buildLooseChainLoopCurve(front, radius, 0.10, 2.5);
      const tipPin = resolvePinPointFromLoop(front, 0.86);
      return {
        tightenMode: TightenMode.PHYSICS,
        looseCurve,
        shrinkTargetRatio: 0.91,
        bendCompliance: 0.08,
        frameCount: 12,
        substeps: 6,
        iterations: 6,
        obstacles: [
          {
            kind: ObstacleKind.PIN,
            start: [tipPin[0], tipPin[1], 0],
            end: [tipPin[0], tipPin[1], radius * 4.2],
            radius: radius * 1.15
          }
        ],
        settleGravity: 0.006
      };
    }

    const looseCurve = buildLooseStandardArc(entry, exit, [0, 0], radius);
    const obstacles = [];
    if (context && Array.isArray(context.prevStitchPoints) && context.prevStitchPoints.length >= 2) {
      obstacles.push({
        kind: ObstacleKind.THREAD,
        points: context.prevStitchPoints,
        radius: context.prevRadius || radius
      });
    }
    return {
      tightenMode: TightenMode.PHYSICS,
      looseCurve,
      shrinkTargetRatio: 0.84,
      frameCount: 10,
      substeps: 5,
      iterations: 5,
      obstacles,
      settleGravity: 0.005
    };
  }

  if (technique === StitchTechnique.COUCHING) {
    if (front.length > 4) {
      const draped = buildLaidCordDrape(front, radius);
      return {
        tightenMode: TightenMode.STATIC,
        looseCurve: draped,
        shrinkTargetRatio: 1,
        obstacles: []
      };
    }

    const looseCurve = buildLooseStandardArc(entry, exit, [0, 0], radius);
    const obstacles = [];
    if (context && Array.isArray(context.obstaclePolylines)) {
      for (const poly of context.obstaclePolylines) {
        if (poly && Array.isArray(poly.points) && poly.points.length >= 2) {
          obstacles.push({
            kind: ObstacleKind.THREAD,
            points: poly.points,
            radius: poly.radius || radius
          });
        }
      }
    }
    return {
      tightenMode: TightenMode.PHYSICS,
      looseCurve,
      shrinkTargetRatio: 0.82,
      frameCount: 10,
      substeps: 5,
      iterations: 5,
      obstacles,
      settleGravity: 0.005
    };
  }

  const dx = exit[0] - entry[0];
  const dy = exit[1] - entry[1];
  const len = Math.max(Math.hypot(dx, dy), 0.1);
  const perp = [-dy / len, dx / len];
  const isStem = technique === StitchTechnique.STEM;
  const sideVec = isStem
    ? [perp[0] * STEM_SIDE_BOW_MM * sideSign, perp[1] * STEM_SIDE_BOW_MM * sideSign]
    : [perp[0] * 0.25 * sideSign, perp[1] * 0.25 * sideSign];

  const looseCurve = buildLooseStandardArc(entry, exit, sideVec, radius);
  const obstacles = [];
  if (isStem && context && Array.isArray(context.prevStitchPoints) && context.prevStitchPoints.length >= 2) {
    obstacles.push({
      kind: ObstacleKind.THREAD,
      points: context.prevStitchPoints,
      radius: context.prevRadius || radius
    });
  }

  return {
    tightenMode: TightenMode.PHYSICS,
    looseCurve,
    shrinkTargetRatio: 0.88,
    frameCount: 10,
    substeps: 4,
    iterations: 4,
    obstacles,
    settleGravity: 0.005
  };
}

/**
 * Resolves and caches the XPBD-simulated tightening trajectory for a single stitch record.
 */
export function resolveTutorialStitchTrajectory(stitchRecord, handedness = Handedness.RIGHT, context = null) {
  const keyObj = stitchRecord.st;
  const contextKey = context && context.cacheKey ? context.cacheKey : 'solo';
  const cacheKey = `${handedness}|${contextKey}`;

  let subMap = trajectoryCache.get(keyObj);
  if (!subMap) {
    subMap = new Map();
    trajectoryCache.set(keyObj, subMap);
  }

  if (subMap.has(cacheKey)) {
    return subMap.get(cacheKey);
  }

  const spec = buildTighteningSpec(stitchRecord, handedness, context);
  let trajectory;

  if (spec.tightenMode === TightenMode.STATIC) {
    trajectory = {
      frames: [spec.looseCurve],
      settledPoints: spec.looseCurve,
      metrics: { initialLength: 0, finalLength: 0, contactCount: 0 }
    };
  } else {
    trajectory = simulateStrandTightening({
      initialPoints: spec.looseCurve,
      radius: stitchRecord.r || 0.3,
      shrinkTargetRatio: spec.shrinkTargetRatio,
      bendCompliance: spec.bendCompliance,
      frameCount: spec.frameCount,
      substeps: spec.substeps,
      iterations: spec.iterations,
      obstacles: spec.obstacles,
      settleGravity: spec.settleGravity
    });
  }

  const result = {
    looseCurve: spec.looseCurve,
    trajectory,
    settledPoints: trajectory.settledPoints
  };
  subMap.set(cacheKey, result);
  return result;
}

function sliceNearbyCordSegments(cordPoints, targetCenter, radiusLimitMm) {
  const nearby = [];
  const limitSq = radiusLimitMm * radiusLimitMm;

  for (let i = 0; i < cordPoints.length; i++) {
    const pt = cordPoints[i];
    const dx = pt[0] - targetCenter[0];
    const dy = pt[1] - targetCenter[1];
    if (dx * dx + dy * dy <= limitSq) {
      nearby.push(pt);
    }
  }

  return nearby.length >= 2 ? nearby : null;
}

/**
 * Sequentially pre-solves XPBD settled thread geometry across a lesson's flat stitches
 * so adjacent stitches (chain links, lazy daisy ties, couching tacks, stem overlaps) collide accurately.
 */
export function computeLessonSettledCurves(flatStitches, handedness = Handedness.RIGHT) {
  const results = new Array(flatStitches.length);
  const laidCordsByStep = new Map();

  for (let i = 0; i < flatStitches.length; i++) {
    const item = flatStitches[i];
    const prev = i > 0 && flatStitches[i - 1].si === item.si ? flatStitches[i - 1] : null;
    const next = i + 1 < flatStitches.length && flatStitches[i + 1].si === item.si ? flatStitches[i + 1] : null;

    const context = {
      prevStitchPoints: prev && results[prev.idx] ? results[prev.idx].settledPoints : null,
      prevRadius: prev ? prev.r : item.r,
      nextStitchEntry: next ? next.st.front[0] : null,
      obstaclePolylines: null,
      cacheKey: `${item.idx}_${handedness}`
    };

    if (item.techniqueId === StitchTechnique.COUCHING && item.st.front.length <= 4) {
      const midPt = lerpPoint3(item.st.front[0], item.st.front[item.st.front.length - 1], 0.5);
      const cords = laidCordsByStep.get(item.si) || [];
      const localObstacles = [];
      for (const cord of cords) {
        const nearbyPts = sliceNearbyCordSegments(cord.points, midPt, COUCHING_OBSTACLE_RADIUS_MM);
        if (nearbyPts) {
          localObstacles.push({ points: nearbyPts, radius: cord.radius });
        }
      }
      context.obstaclePolylines = localObstacles;
    }

    const resolved = resolveTutorialStitchTrajectory(item, handedness, context);
    results[i] = {
      ...resolved,
      context
    };

    // Track laid cords (long polylines in the current step or step - 1) for couching tack collision.
    if (item.techniqueId === StitchTechnique.COUCHING && item.st.front.length > 4) {
      const list = laidCordsByStep.get(item.si) || [];
      list.push({ points: resolved.settledPoints, radius: item.r });
      laidCordsByStep.set(item.si, list);
    }
  }

  return results;
}

function resolvePhase(localT) {
  const t = clamp01(localT);
  if (t < KINEMATICS_EMERGE_END) {
    return {
      phase: KinematicsPhase.EMERGE,
      phaseIndex: 1,
      subT: t / KINEMATICS_EMERGE_END
    };
  }
  if (t < KINEMATICS_FORM_END) {
    return {
      phase: KinematicsPhase.FORM,
      phaseIndex: 2,
      subT: (t - KINEMATICS_EMERGE_END) / (KINEMATICS_FORM_END - KINEMATICS_EMERGE_END)
    };
  }
  if (t < KINEMATICS_PLUNGE_END) {
    return {
      phase: KinematicsPhase.PLUNGE,
      phaseIndex: 3,
      subT: (t - KINEMATICS_FORM_END) / (KINEMATICS_PLUNGE_END - KINEMATICS_FORM_END)
    };
  }
  return {
    phase: KinematicsPhase.CINCH,
    phaseIndex: 4,
    subT: (t - KINEMATICS_PLUNGE_END) / (1 - KINEMATICS_PLUNGE_END)
  };
}

function buildPhaseCue(technique, phase, handedness, stitchMeta) {
  const sideWord = handedness === Handedness.LEFT ? 'left' : 'right';

  if (technique === StitchTechnique.STEM) {
    if (phase === KinematicsPhase.EMERGE) return 'Bring the needle up halfway along the previous stitch.';
    if (phase === KinematicsPhase.FORM) return `Hold the working thread to the ${sideWord} side so the line twists evenly.`;
    if (phase === KinematicsPhase.PLUNGE) return 'Insert one full stitch length ahead along the drawn line.';
    return 'Pull gently until the thread lies snug without puckering.';
  }

  if (technique === StitchTechnique.BACKSTITCH) {
    if (phase === KinematicsPhase.EMERGE) return 'Come up one stitch length ahead on the pattern line.';
    if (phase === KinematicsPhase.FORM) return 'Carry the needle backward to meet the end of the last stitch.';
    if (phase === KinematicsPhase.PLUNGE) return 'Plunge down into the exact end hole of the previous stitch.';
    return 'Pull taut for a crisp, gap-free outline.';
  }

  if (technique === StitchTechnique.SATIN) {
    if (phase === KinematicsPhase.EMERGE) return 'Emerge right on the outer leaf outline edge.';
    if (phase === KinematicsPhase.FORM) return 'Lay the thread smoothly across the shape at a consistent slant.';
    if (phase === KinematicsPhase.PLUNGE) return 'Go down on the opposite outline edge, snugly beside the last stitch.';
    return 'Settle the strands flat without twisting.';
  }

  if (technique === StitchTechnique.CHAIN) {
    if (phase === KinematicsPhase.EMERGE) return 'Bring the needle up inside the previous chain link (hole 1).';
    if (phase === KinematicsPhase.FORM) return 'Form a relaxed teardrop loop ahead so the next stitch can emerge inside its tip.';
    if (phase === KinematicsPhase.PLUNGE) return 'Plunge straight down beside hole 1, leaving the loop open on top.';
    return 'Cinch gently until the loop hugs the catch point evenly.';
  }

  if (technique === StitchTechnique.LAZY_DAISY) {
    const isTie = stitchMeta && stitchMeta.note && /tie/i.test(stitchMeta.note);
    if (isTie) {
      if (phase === KinematicsPhase.EMERGE) return 'Come up inside the loop tip to catch the petal.';
      if (phase === KinematicsPhase.FORM) return 'Pass over the top edge of the petal loop.';
      if (phase === KinematicsPhase.PLUNGE) return 'Plunge just outside the loop tip to anchor it flat.';
      return 'Snug the tacking stitch over the loop without pinching.';
    }
    if (phase === KinematicsPhase.EMERGE) return 'Bring the needle up at the base of the petal.';
    if (phase === KinematicsPhase.FORM) return 'Loop the thread outward around the petal shape, returning to the base.';
    if (phase === KinematicsPhase.PLUNGE) return 'Go back down right beside your entry hole, leaving a loose loop.';
    return 'Shape the teardrop petal gently around the catch tip before anchoring.';
  }

  if (technique === StitchTechnique.FRENCH_KNOT || technique === StitchTechnique.SEED_KNOT) {
    const formulaK = stitchMeta && stitchMeta.formula && stitchMeta.formula.k;
    const wraps = formulaK || (technique === StitchTechnique.SEED_KNOT ? SEED_KNOT_DEFAULT_WRAPS : FRENCH_KNOT_DEFAULT_WRAPS);
    const wrapWord = wraps === 2 ? 'twice' : `${wraps} times`;
    if (phase === KinematicsPhase.EMERGE) return 'Bring the needle straight up through the knot center.';
    if (phase === KinematicsPhase.FORM) return `Wrap the working thread ${wrapWord} around the needle shaft.`;
    if (phase === KinematicsPhase.PLUNGE) return 'Hold wraps steady near the cloth and plunge just beside hole 1.';
    return `Cinch slowly as the ${wraps} coils lock tightly around the core into a silk bead.`;
  }

  if (technique === StitchTechnique.COUCHING) {
    if (phase === KinematicsPhase.EMERGE) return 'Come up on one side of the laid cord or metal thread.';
    if (phase === KinematicsPhase.FORM) return 'Cross cleanly over the laid thread at a 90° angle.';
    if (phase === KinematicsPhase.PLUNGE) return 'Go straight down on the opposite side of the laid thread.';
    return 'Pull firmly enough to seat the tack snugly over the laid gold cord.';
  }

  if (phase === KinematicsPhase.EMERGE) return 'Bring the needle up through hole 1 from the back.';
  if (phase === KinematicsPhase.FORM) return 'Carry the working thread smoothly toward the target hole.';
  if (phase === KinematicsPhase.PLUNGE) return 'Insert the needle down through hole 2.';
  return 'Pull the thread taut against the ground fabric.';
}

function evaluateStandardStitch(stitchRecord, phaseInfo, handedness, context) {
  const { phase, subT } = phaseInfo;
  const front = stitchRecord.st.front;
  const entry = to3DPoint(front[0], 0);
  const exit = to3DPoint(front[front.length - 1], 0);

  const dx = exit[0] - entry[0];
  const dy = exit[1] - entry[1];
  const len = Math.max(Math.hypot(dx, dy), 0.1);
  const perp = [-dy / len, dx / len];
  const sideSign = handedness === Handedness.LEFT ? -1 : 1;

  const isStem = stitchRecord.techniqueId === StitchTechnique.STEM;
  const sideVec = isStem
    ? [perp[0] * STEM_SIDE_BOW_MM * sideSign, perp[1] * STEM_SIDE_BOW_MM * sideSign]
    : [perp[0] * 0.25 * sideSign, perp[1] * 0.25 * sideSign];

  const focusPoint = [
    (entry[0] + exit[0]) * 0.5,
    (entry[1] + exit[1]) * 0.5,
    0.6
  ];

  const holes = [
    { label: '1', kind: HoleKind.UP, point: [entry[0], entry[1]], isActive: phase === KinematicsPhase.EMERGE },
    { label: '2', kind: HoleKind.DOWN, point: [exit[0], exit[1]], isActive: phase === KinematicsPhase.PLUNGE }
  ];

  if (phase === KinematicsPhase.EMERGE) {
    const k = smoothstep(subT);
    const tip = [entry[0], entry[1], lerp(NEEDLE_EMERGE_START_H, WORKING_LIFT_MM, k)];
    const eye = [tip[0], tip[1], tip[2] + 1.8];
    return {
      activeThreadPoints: [
        [entry[0], entry[1], Math.min(0, tip[2])],
        eye
      ],
      needle: { tip, axis: [0, 0, 1], visible: true },
      holes,
      focusPoint
    };
  }

  if (phase === KinematicsPhase.FORM) {
    const k = smoothstep(subT);
    const tip = [
      lerp(entry[0], exit[0], k),
      lerp(entry[1], exit[1], k),
      WORKING_LIFT_MM * (1 - 0.35 * k) + Math.sin(Math.PI * k) * 1.4
    ];
    const axis = normalizeVec3([dx * 0.35, dy * 0.35, 1.0 - 0.65 * k]);
    const eye = [tip[0] + axis[0] * 1.5, tip[1] + axis[1] * 1.5, tip[2] + axis[2] * 1.5];
    const threadPts = buildSlackArc(entry, eye, sideVec, 0.5);
    return {
      activeThreadPoints: threadPts,
      needle: { tip, axis, visible: true },
      holes,
      focusPoint
    };
  }

  const resolved = resolveTutorialStitchTrajectory(stitchRecord, handedness, context);

  if (phase === KinematicsPhase.PLUNGE) {
    const k = smoothstep(subT);
    const tip = [exit[0], exit[1], lerp(WORKING_LIFT_MM * 0.65, NEEDLE_PLUNGE_END_H, k)];
    const axis = normalizeVec3([-dx * 0.15, -dy * 0.15, 1]);
    const slackAnchor = [exit[0], exit[1], Math.max(0.15, tip[2] + 1.4)];
    const slackArc = buildSlackArc(
      entry,
      slackAnchor,
      [sideVec[0] * (1 - 0.55 * k), sideVec[1] * (1 - 0.55 * k)],
      (1 - k) * 0.55
    );
    const threadPts = blendPolylines(slackArc, resolved.looseCurve, k, CURVE_SAMPLE_COUNT);
    return {
      activeThreadPoints: threadPts,
      needle: { tip, axis, visible: true },
      holes,
      focusPoint
    };
  }

  const cinchPts = sampleTrajectoryAt(resolved.trajectory.frames, subT);
  return {
    activeThreadPoints: cinchPts,
    needle: { tip: [exit[0], exit[1], NEEDLE_PLUNGE_END_H], axis: [0, 0, 1], visible: false },
    holes,
    focusPoint
  };
}

function evaluateLoopStitch(stitchRecord, phaseInfo, handedness, context) {
  const { phase, subT } = phaseInfo;
  const front = stitchRecord.st.front;
  const entry = to3DPoint(front[0], 0);
  const exit = to3DPoint(front[front.length - 1], 0);
  const resolved = resolveTutorialStitchTrajectory(stitchRecord, handedness, context);
  const looseCurve = resolved.looseCurve;
  const tipApex = looseCurve[Math.floor(looseCurve.length / 2)] || entry;
  const sideSign = handedness === Handedness.LEFT ? -1 : 1;

  const focusPoint = [
    (entry[0] + tipApex[0]) * 0.5,
    (entry[1] + tipApex[1]) * 0.5,
    0.8
  ];

  const holes = [
    { label: '1', kind: HoleKind.UP, point: [entry[0], entry[1]], isActive: phase === KinematicsPhase.EMERGE },
    { label: '2', kind: HoleKind.DOWN, point: [exit[0], exit[1]], isActive: phase === KinematicsPhase.PLUNGE }
  ];

  if (phase === KinematicsPhase.EMERGE) {
    const k = smoothstep(subT);
    const tip = [entry[0], entry[1], lerp(NEEDLE_EMERGE_START_H, WORKING_LIFT_MM, k)];
    return {
      activeThreadPoints: [entry, [tip[0], tip[1], tip[2] + 1.5]],
      needle: { tip, axis: [0, 0, 1], visible: true },
      holes,
      focusPoint
    };
  }

  if (phase === KinematicsPhase.FORM) {
    const k = smoothstep(subT);
    const arcPt = samplePolylineAt(looseCurve, k);
    const tip = [arcPt[0], arcPt[1], Math.max(arcPt[2] + 0.8, WORKING_LIFT_MM * 0.65)];
    const loopPts = [entry];
    const steps = Math.max(3, Math.floor(LOOP_RESAMPLE_COUNT * k));

    for (let i = 1; i <= steps; i++) {
      const p = samplePolylineAt(looseCurve, (i / steps) * k);
      loopPts.push([p[0], p[1], p[2] + Math.sin(Math.PI * (i / steps)) * 0.65]);
    }
    loopPts.push(tip);

    return {
      activeThreadPoints: loopPts,
      needle: { tip, axis: normalizeVec3([0.2 * sideSign, 0, 1]), visible: true },
      holes,
      focusPoint
    };
  }

  if (phase === KinematicsPhase.PLUNGE) {
    const k = smoothstep(subT);
    const tip = [exit[0], exit[1], lerp(WORKING_LIFT_MM * 0.65, NEEDLE_PLUNGE_END_H, k)];
    const raisedLoop = looseCurve.map((pt, idx) => {
      const s = idx / Math.max(1, looseCurve.length - 1);
      return [pt[0], pt[1], pt[2] + (1 - k) * Math.sin(Math.PI * s) * 0.55];
    });
    return {
      activeThreadPoints: raisedLoop,
      needle: { tip, axis: [0, 0, 1], visible: true },
      holes,
      focusPoint
    };
  }

  const cinchPts = sampleTrajectoryAt(resolved.trajectory.frames, subT);
  return {
    activeThreadPoints: cinchPts,
    needle: { tip: [exit[0], exit[1], NEEDLE_PLUNGE_END_H], axis: [0, 0, 1], visible: false },
    holes,
    focusPoint
  };
}

function evaluateKnotStitch(stitchRecord, phaseInfo, handedness, context) {
  const { phase, subT } = phaseInfo;
  const front = stitchRecord.st.front;
  const entry = to3DPoint(front[0], 0);
  const exit = to3DPoint(front[front.length - 1], 0);
  const wraps = resolveKnotWraps(stitchRecord);
  const wrapDirection = handedness === Handedness.LEFT ? -1 : 1;
  const resolved = resolveTutorialStitchTrajectory(stitchRecord, handedness, context);

  const cx = (entry[0] + exit[0]) * 0.5;
  const cy = (entry[1] + exit[1]) * 0.5;
  const radius = Math.max(0.12, stitchRecord.r || 0.3);
  const looseRadius = Math.max(radius * 2.5, 0.78);
  const pitch = radius * 2.15;

  const focusPoint = [cx, cy, 0.9];
  const holes = [
    { label: '1', kind: HoleKind.UP, point: [entry[0], entry[1]], isActive: phase === KinematicsPhase.EMERGE },
    { label: '2', kind: HoleKind.DOWN, point: [exit[0], exit[1]], isActive: phase === KinematicsPhase.PLUNGE }
  ];

  if (phase === KinematicsPhase.EMERGE) {
    const k = smoothstep(subT);
    const tip = [entry[0], entry[1], lerp(NEEDLE_EMERGE_START_H, WORKING_LIFT_MM, k)];
    return {
      activeThreadPoints: [entry, [tip[0], tip[1], tip[2] + 1.4]],
      needle: { tip, axis: [0, 0, 1], visible: true },
      holes,
      focusPoint
    };
  }

  const buildFormCoils = progressK => {
    const totalSteps = wraps * KNOT_SEGMENTS_PER_WRAP;
    const activeSteps = Math.max(4, Math.floor(totalSteps * progressK));
    const coilPts = [entry];
    const baseZ = radius * 1.1;
    const topZ = baseZ + wraps * pitch;

    for (let i = 0; i <= activeSteps; i++) {
      const frac = (i / totalSteps) * progressK;
      const angle = wrapDirection * frac * Math.PI * 2 * wraps;
      coilPts.push([
        cx + Math.cos(angle) * looseRadius,
        cy + Math.sin(angle) * looseRadius,
        lerp(baseZ, topZ, frac)
      ]);
    }
    return coilPts;
  };

  if (phase === KinematicsPhase.FORM) {
    const k = smoothstep(subT);
    const needleTip = [cx, cy, radius * 0.7];
    const needleAxis = normalizeVec3([0.22 * wrapDirection, 0.12, 0.96]);
    return {
      activeThreadPoints: buildFormCoils(k),
      needle: { tip: needleTip, axis: needleAxis, visible: true },
      holes,
      focusPoint
    };
  }

  if (phase === KinematicsPhase.PLUNGE) {
    const k = smoothstep(subT);
    const topZ = radius * 1.1 + wraps * pitch;
    const tip = [
      lerp(cx, exit[0], k),
      lerp(cy, exit[1], k),
      lerp(topZ + 0.5, NEEDLE_PLUNGE_END_H, k)
    ];

    const formEndCoils = buildFormCoils(1);
    formEndCoils.push([cx, cy, Math.max(radius * 0.8, topZ * (1 - 0.5 * k))]);
    const threadPts = blendPolylines(
      formEndCoils,
      resolved.looseCurve,
      k,
      resolved.looseCurve.length - 1
    );

    return {
      activeThreadPoints: threadPts,
      needle: { tip, axis: [0, 0, 1], visible: true },
      holes,
      focusPoint
    };
  }

  const cinchPts = sampleTrajectoryAt(resolved.trajectory.frames, subT);
  return {
    activeThreadPoints: cinchPts,
    needle: { tip: [exit[0], exit[1], NEEDLE_PLUNGE_END_H], axis: [0, 0, 1], visible: false },
    holes,
    focusPoint
  };
}

/**
 * Evaluates the live 3D state of an active hand-embroidery stitch at normalized time `localT` in [0, 1].
 */
export function evaluateStitchKinematics(
  stitchRecord,
  localT,
  handedness = Handedness.RIGHT,
  context = null
) {
  const phaseInfo = resolvePhase(localT);
  const technique = stitchRecord.techniqueId || StitchTechnique.GENERIC;

  let motion;
  if (technique === StitchTechnique.FRENCH_KNOT || technique === StitchTechnique.SEED_KNOT) {
    motion = evaluateKnotStitch(stitchRecord, phaseInfo, handedness, context);
  } else if (
    technique === StitchTechnique.CHAIN ||
    (technique === StitchTechnique.LAZY_DAISY && stitchRecord.st.front.length > 3)
  ) {
    motion = evaluateLoopStitch(stitchRecord, phaseInfo, handedness, context);
  } else {
    motion = evaluateStandardStitch(stitchRecord, phaseInfo, handedness, context);
  }

  const cinchTension = phaseInfo.phase === KinematicsPhase.CINCH
    ? smoothstep(phaseInfo.subT)
    : 0;

  return {
    phase: phaseInfo.phase,
    phaseIndex: phaseInfo.phaseIndex,
    cinchTension,
    formulaLabel: formatFormulaLabel(stitchRecord.st && stitchRecord.st.formula),
    phaseCue: buildPhaseCue(technique, phaseInfo.phase, handedness, stitchRecord.st),
    activeThreadPoints: motion.activeThreadPoints,
    needle: motion.needle,
    holes: motion.holes,
    focusPoint: motion.focusPoint
  };
}
