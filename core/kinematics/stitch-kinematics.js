/**
 * Layer 1 (pure JS): Parametric hand-stitch kinematics evaluator for human learners.
 * Computes needle trajectory, working thread slack/loop/wrap curves, hole markers,
 * and phase cues across EMERGE -> FORM -> PLUNGE -> CINCH.
 */

import {
  Handedness,
  HoleKind,
  KINEMATICS_EMERGE_END,
  KINEMATICS_FORM_END,
  KINEMATICS_PLUNGE_END,
  KinematicsPhase,
  StitchTechnique
} from '../constants.js';

const WORKING_LIFT_MM = 3.6;
const NEEDLE_EMERGE_START_H = -4.2;
const NEEDLE_PLUNGE_END_H = -4.4;
const SLACK_BOW_SCALE = 0.28;
const STEM_SIDE_BOW_MM = 1.9;
const FRENCH_KNOT_WRAPS = 2;
const FRENCH_KNOT_RADIUS_MM = 0.48;
const CURVE_SAMPLE_COUNT = 12;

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

function getSeatedCurvePoints(frontPoints, radius) {
  const lift = radius * 1.15;
  if (frontPoints.length === 2) {
    const a = to3DPoint(frontPoints[0], 0);
    const b = to3DPoint(frontPoints[1], 0);
    const mid = lerpPoint3(a, b, 0.5);
    mid[2] = Math.max(mid[2], radius * 0.9);
    return [a, mid, b];
  }

  return frontPoints.map((pt, idx) => {
    const isEnd = idx === 0 || idx === frontPoints.length - 1;
    return to3DPoint(pt, isEnd ? radius * 0.2 : lift);
  });
}

function samplePolylineAt(points, t) {
  if (points.length === 0) return [0, 0, 0];
  if (points.length === 1) return points[0];

  const scaled = clamp01(t) * (points.length - 1);
  const idx = Math.min(points.length - 2, Math.floor(scaled));
  const local = scaled - idx;
  return lerpPoint3(points[idx], points[idx + 1], local);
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

  if (technique === StitchTechnique.LAZY_DAISY) {
    const isTie = stitchMeta && stitchMeta.note && /tie/i.test(stitchMeta.note);
    if (isTie) {
      if (phase === KinematicsPhase.EMERGE) return 'Come up inside the loop tip to catch the petal.';
      if (phase === KinematicsPhase.FORM) return 'Pass over the top edge of the petal loop.';
      if (phase === KinematicsPhase.PLUNGE) return 'Plunge just outside the loop tip to anchor it flat.';
      return 'Snug the tacking stitch so the loop stays open and rounded.';
    }
    if (phase === KinematicsPhase.EMERGE) return 'Bring the needle up at the base of the petal.';
    if (phase === KinematicsPhase.FORM) return 'Loop the thread outward around the petal shape, returning to the base.';
    if (phase === KinematicsPhase.PLUNGE) return 'Go back down right beside your entry hole, leaving a loose loop.';
    return 'Shape the teardrop petal gently before anchoring its tip.';
  }

  if (technique === StitchTechnique.FRENCH_KNOT) {
    if (phase === KinematicsPhase.EMERGE) return 'Bring the needle straight up through the knot center.';
    if (phase === KinematicsPhase.FORM) return 'Wrap the working thread around the needle shaft twice.';
    if (phase === KinematicsPhase.PLUNGE) return 'Hold wraps taut near the fabric and insert just beside the entry hole.';
    return 'Pull the needle slowly through the coils until a crisp bead forms.';
  }

  if (technique === StitchTechnique.COUCHING) {
    if (phase === KinematicsPhase.EMERGE) return 'Come up on one side of the laid cord or metal thread.';
    if (phase === KinematicsPhase.FORM) return 'Cross cleanly over the laid thread at a 90° angle.';
    if (phase === KinematicsPhase.PLUNGE) return 'Go straight down on the opposite side of the laid thread.';
    return 'Pull firmly enough to seat the laid thread without pinching.';
  }

  if (phase === KinematicsPhase.EMERGE) return 'Bring the needle up through hole 1 from the back.';
  if (phase === KinematicsPhase.FORM) return 'Carry the working thread smoothly toward the target hole.';
  if (phase === KinematicsPhase.PLUNGE) return 'Insert the needle down through hole 2.';
  return 'Pull the thread taut against the ground fabric.';
}

function evaluateStandardStitch(stitchRecord, phaseInfo, handedness) {
  const { phase, subT } = phaseInfo;
  const front = stitchRecord.st.front;
  const entry = to3DPoint(front[0], 0);
  const exit = to3DPoint(front[front.length - 1], 0);
  const seated = getSeatedCurvePoints(front, stitchRecord.r);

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

  if (phase === KinematicsPhase.PLUNGE) {
    const k = smoothstep(subT);
    const tip = [exit[0], exit[1], lerp(WORKING_LIFT_MM * 0.65, NEEDLE_PLUNGE_END_H, k)];
    const axis = normalizeVec3([-dx * 0.15, -dy * 0.15, 1]);
    const slackAnchor = [exit[0], exit[1], Math.max(0.2, tip[2] + 1.4)];
    const threadPts = buildSlackArc(
      entry,
      slackAnchor,
      [sideVec[0] * (1 - 0.6 * k), sideVec[1] * (1 - 0.6 * k)],
      (1 - k) * 0.6
    );
    return {
      activeThreadPoints: threadPts,
      needle: { tip, axis, visible: true },
      holes,
      focusPoint
    };
  }

  const k = smoothstep(subT);
  const looseArc = buildSlackArc(entry, exit, [sideVec[0] * 0.35, sideVec[1] * 0.35], 0.3);
  const cinchPts = [];
  for (let i = 0; i <= CURVE_SAMPLE_COUNT; i++) {
    const s = i / CURVE_SAMPLE_COUNT;
    const a = samplePolylineAt(looseArc, s);
    const b = samplePolylineAt(seated, s);
    cinchPts.push(lerpPoint3(a, b, k));
  }

  return {
    activeThreadPoints: cinchPts,
    needle: { tip: [exit[0], exit[1], NEEDLE_PLUNGE_END_H], axis: [0, 0, 1], visible: false },
    holes,
    focusPoint
  };
}

function evaluateLazyDaisyLoop(stitchRecord, phaseInfo, handedness) {
  const { phase, subT } = phaseInfo;
  const front = stitchRecord.st.front;
  const entry = to3DPoint(front[0], 0);
  const exit = to3DPoint(front[front.length - 1], 0);
  const seated = getSeatedCurvePoints(front, stitchRecord.r);
  const tipApex = seated[Math.floor(seated.length / 2)] || entry;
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
    const arcPt = samplePolylineAt(seated, k);
    const tip = [arcPt[0], arcPt[1], WORKING_LIFT_MM * 0.75 + Math.sin(Math.PI * k) * 1.4];
    const loopPts = [entry];
    const steps = Math.max(3, Math.floor(CURVE_SAMPLE_COUNT * k));
    for (let i = 1; i <= steps; i++) {
      const p = samplePolylineAt(seated, (i / steps) * k);
      loopPts.push([p[0], p[1], p[2] + Math.sin(Math.PI * (i / steps)) * 1.1]);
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
    const tip = [exit[0], exit[1], lerp(WORKING_LIFT_MM * 0.7, NEEDLE_PLUNGE_END_H, k)];
    const liftedSeated = seated.map((pt, idx) => {
      const s = idx / Math.max(1, seated.length - 1);
      return [pt[0], pt[1], pt[2] + (1 - k) * Math.sin(Math.PI * s) * 1.0];
    });
    return {
      activeThreadPoints: liftedSeated,
      needle: { tip, axis: [0, 0, 1], visible: true },
      holes,
      focusPoint
    };
  }

  const k = smoothstep(subT);
  const cinchPts = seated.map((pt, idx) => {
    const s = idx / Math.max(1, seated.length - 1);
    return [pt[0], pt[1], pt[2] + (1 - k) * Math.sin(Math.PI * s) * 0.35];
  });
  return {
    activeThreadPoints: cinchPts,
    needle: { tip: [exit[0], exit[1], NEEDLE_PLUNGE_END_H], axis: [0, 0, 1], visible: false },
    holes,
    focusPoint
  };
}

function evaluateFrenchKnot(stitchRecord, phaseInfo, handedness) {
  const { phase, subT } = phaseInfo;
  const front = stitchRecord.st.front;
  const entry = to3DPoint(front[0], 0);
  const exit = to3DPoint(front[front.length - 1], 0);
  const seated = getSeatedCurvePoints(front, stitchRecord.r);
  const wrapDirection = handedness === Handedness.LEFT ? -1 : 1;

  const focusPoint = [entry[0], entry[1], 0.8];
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

  if (phase === KinematicsPhase.FORM) {
    const k = smoothstep(subT);
    const needleBase = [entry[0] + 0.35 * wrapDirection, entry[1] + 0.1, 1.3];
    const needleAxis = normalizeVec3([0.35 * wrapDirection, 0.15, 0.92]);
    const wrapCount = Math.max(4, Math.floor(18 * k));
    const coilPts = [entry];

    for (let i = 0; i <= wrapCount; i++) {
      const s = (i / 18) * k;
      const angle = wrapDirection * s * Math.PI * 2 * FRENCH_KNOT_WRAPS;
      const h = 0.65 + s * 1.45;
      coilPts.push([
        needleBase[0] + Math.cos(angle) * FRENCH_KNOT_RADIUS_MM,
        needleBase[1] + Math.sin(angle) * FRENCH_KNOT_RADIUS_MM,
        h
      ]);
    }

    return {
      activeThreadPoints: coilPts,
      needle: { tip: needleBase, axis: needleAxis, visible: true },
      holes,
      focusPoint
    };
  }

  if (phase === KinematicsPhase.PLUNGE) {
    const k = smoothstep(subT);
    const tip = [exit[0], exit[1], lerp(2.2, NEEDLE_PLUNGE_END_H, k)];
    const coilPts = [entry];
    for (let i = 0; i <= 14; i++) {
      const s = i / 14;
      const angle = wrapDirection * s * Math.PI * 2 * FRENCH_KNOT_WRAPS;
      const center = lerpPoint3([entry[0], entry[1], 0.6], [exit[0], exit[1], 0.55], 0.5);
      coilPts.push([
        center[0] + Math.cos(angle) * FRENCH_KNOT_RADIUS_MM * (1 - 0.15 * k),
        center[1] + Math.sin(angle) * FRENCH_KNOT_RADIUS_MM * (1 - 0.15 * k),
        lerp(0.6 + s * 1.2, 0.3 + s * 0.55, k)
      ]);
    }
    coilPts.push(exit);
    return {
      activeThreadPoints: coilPts,
      needle: { tip, axis: [0, 0, 1], visible: true },
      holes,
      focusPoint
    };
  }

  const k = smoothstep(subT);
  const cinchPts = seated.map(pt => [pt[0], pt[1], pt[2] * (1.25 - 0.25 * k)]);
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
export function evaluateStitchKinematics(stitchRecord, localT, handedness = Handedness.RIGHT) {
  const phaseInfo = resolvePhase(localT);
  const technique = stitchRecord.techniqueId || StitchTechnique.GENERIC;

  let motion;
  if (technique === StitchTechnique.FRENCH_KNOT) {
    motion = evaluateFrenchKnot(stitchRecord, phaseInfo, handedness);
  } else if (technique === StitchTechnique.LAZY_DAISY && stitchRecord.st.front.length > 3) {
    motion = evaluateLazyDaisyLoop(stitchRecord, phaseInfo, handedness);
  } else {
    motion = evaluateStandardStitch(stitchRecord, phaseInfo, handedness);
  }

  return {
    phase: phaseInfo.phase,
    phaseIndex: phaseInfo.phaseIndex,
    phaseCue: buildPhaseCue(technique, phaseInfo.phase, handedness, stitchRecord.st),
    activeThreadPoints: motion.activeThreadPoints,
    needle: motion.needle,
    holes: motion.holes,
    focusPoint: motion.focusPoint
  };
}
