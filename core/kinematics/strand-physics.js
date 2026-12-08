/**
 * Layer 1 (pure JS): Real-time XPBD (Extended Position Based Dynamics) inextensible
 * strand tightening solver for knotted, interlaced, and couched hand-embroidery stitches.
 * Zero dependencies on DOM, Three.js, or application state.
 */

import {
  ObstacleKind,
  XPBD_BEND_COMPLIANCE,
  XPBD_COLLISION_STIFFNESS,
  XPBD_DEFAULT_FRAMES,
  XPBD_DEFAULT_ITERATIONS,
  XPBD_DEFAULT_SUBSTEPS,
  XPBD_END_CLEARANCE_FACTOR,
  XPBD_FABRIC_CLEARANCE_FACTOR,
  XPBD_MAX_STEP_DISP_FACTOR,
  XPBD_SELF_COLLISION_ARC_FACTOR,
  XPBD_STRETCH_COMPLIANCE,
  XPBD_VELOCITY_DAMPING
} from '../constants.js';

const MIN_SANITIZE_DIST_MM = 1e-4;
const EPSILON_SQ = 1e-12;
const MIN_SEG_LEN_FACTOR = 0.42;
const BEND_CHORD_SPAN_FACTOR = 0.72;
const DEFAULT_SETTLE_GRAVITY = 0.004;
const DEFAULT_SHRINK_RATIO = 0.85;
const CollisionPairMode = Object.freeze({
  BOTH_MOBILE: 'both_mobile',
  FIXED_SECOND: 'fixed_second'
});

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(t) {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

/**
 * Computes the closest points between two 3D line segments A (a0->a1) and B (b0->b1),
 * writing `{ s, t, dx, dy, dz, distSq }` into `out` to avoid per-call allocations.
 * Uses the clamped analytic algorithm from Ericson (Real-Time Collision Detection §5.1.9).
 */
export function closestPointsOnSegments(
  ax0, ay0, az0, ax1, ay1, az1,
  bx0, by0, bz0, bx1, by1, bz1,
  out
) {
  const ux = ax1 - ax0;
  const uy = ay1 - ay0;
  const uz = az1 - az0;

  const vx = bx1 - bx0;
  const vy = by1 - by0;
  const vz = bz1 - bz0;

  const wx = ax0 - bx0;
  const wy = ay0 - by0;
  const wz = az0 - bz0;

  const a = ux * ux + uy * uy + uz * uz;
  const b = ux * vx + uy * vy + uz * vz;
  const c = vx * vx + vy * vy + vz * vz;
  const d = ux * wx + uy * wy + uz * wz;
  const e = vx * wx + vy * wy + vz * wz;

  let s = 0;
  let t = 0;

  // Handle degenerate zero-length segments before solving the 2x2 system.
  if (a <= EPSILON_SQ && c <= EPSILON_SQ) {
    out.s = 0;
    out.t = 0;
    out.dx = wx;
    out.dy = wy;
    out.dz = wz;
    out.distSq = wx * wx + wy * wy + wz * wz;
    return out;
  }

  if (a <= EPSILON_SQ) {
    s = 0;
    t = clamp01(e / c);
  } else if (c <= EPSILON_SQ) {
    t = 0;
    s = clamp01(-d / a);
  } else {
    const denom = a * c - b * b;
    s = denom > EPSILON_SQ ? clamp01((b * e - c * d) / denom) : 0;
    t = (b * s + e) / c;

    if (t < 0) {
      t = 0;
      s = clamp01(-d / a);
    } else if (t > 1) {
      t = 1;
      s = clamp01((b - d) / a);
    }
  }

  const dx = (ax0 + ux * s) - (bx0 + vx * t);
  const dy = (ay0 + uy * s) - (by0 + vy * t);
  const dz = (az0 + uz * s) - (bz0 + vz * t);

  out.s = s;
  out.t = t;
  out.dx = dx;
  out.dy = dy;
  out.dz = dz;
  out.distSq = dx * dx + dy * dy + dz * dz;
  return out;
}

/**
 * Removes consecutive near-duplicate points while preserving the exact start and end points
 * so curve tangents remain numerically well-conditioned.
 */
export function sanitizePolyline(points, minDist = MIN_SANITIZE_DIST_MM) {
  if (!Array.isArray(points) || points.length <= 2) {
    return Array.isArray(points) ? points.map(pt => [pt[0], pt[1], pt[2] ?? 0]) : [];
  }

  const minSq = minDist * minDist;
  const clean = [[points[0][0], points[0][1], points[0][2] ?? 0]];

  for (let i = 1; i < points.length - 1; i++) {
    const pt = points[i];
    const last = clean[clean.length - 1];
    const dx = pt[0] - last[0];
    const dy = pt[1] - last[1];
    const dz = (pt[2] ?? 0) - last[2];
    if (dx * dx + dy * dy + dz * dz >= minSq) {
      clean.push([pt[0], pt[1], pt[2] ?? 0]);
    }
  }

  const end = points[points.length - 1];
  const endPt = [end[0], end[1], end[2] ?? 0];

  // Drop interior points too close to the pinned end so the final segment stays valid.
  while (clean.length > 1) {
    const tail = clean[clean.length - 1];
    const dx = endPt[0] - tail[0];
    const dy = endPt[1] - tail[1];
    const dz = endPt[2] - tail[2];
    if (dx * dx + dy * dy + dz * dz >= minSq) {
      break;
    }
    clean.pop();
  }

  clean.push(endPt);
  return clean;
}

function extractPoints(pos, count) {
  const out = new Array(count);
  for (let i = 0; i < count; i++) {
    const p = i * 3;
    out[i] = [pos[p], pos[p + 1], pos[p + 2]];
  }
  return out;
}

function computePolylineLength(points) {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    total += Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] ?? 0) - (a[2] ?? 0));
  }
  return total;
}

function flattenObstacles(obstacles) {
  if (!Array.isArray(obstacles) || obstacles.length === 0) {
    return new Float64Array(0);
  }

  const raw = [];
  for (const obs of obstacles) {
    if (!obs || !(obs.radius > 0)) {
      continue;
    }

    if (obs.kind === ObstacleKind.PIN && obs.start && obs.end) {
      raw.push(
        obs.start[0], obs.start[1], obs.start[2] ?? 0,
        obs.end[0], obs.end[1], obs.end[2] ?? 0,
        obs.radius
      );
      continue;
    }

    if (obs.kind === ObstacleKind.THREAD && Array.isArray(obs.points) && obs.points.length >= 2) {
      for (let i = 0; i < obs.points.length - 1; i++) {
        const a = obs.points[i];
        const b = obs.points[i + 1];
        raw.push(
          a[0], a[1], a[2] ?? 0,
          b[0], b[1], b[2] ?? 0,
          obs.radius
        );
      }
    }
  }

  return Float64Array.from(raw);
}

function applySegmentPairCorrection(
  pos, invMass,
  idxA0, idxA1, s,
  idxB0, idxB1, t,
  nx, ny, nz,
  penetration, stiffness, maxDisp,
  pairMode
) {
  const isBothMobile = pairMode === CollisionPairMode.BOTH_MOBILE;
  const wA0 = invMass[idxA0] * (1 - s);
  const wA1 = invMass[idxA1] * s;
  const wB0 = isBothMobile ? invMass[idxB0] * (1 - t) : 0;
  const wB1 = isBothMobile ? invMass[idxB1] * t : 0;

  const denom =
    invMass[idxA0] * (1 - s) * (1 - s) +
    invMass[idxA1] * s * s +
    (isBothMobile ? invMass[idxB0] * (1 - t) * (1 - t) + invMass[idxB1] * t * t : 0);

  if (denom <= EPSILON_SQ) {
    return;
  }

  const lambda = (penetration * stiffness) / denom;

  const applyDelta = (idx, weight) => {
    if (weight === 0) {
      return;
    }
    let dx = nx * lambda * weight;
    let dy = ny * lambda * weight;
    let dz = nz * lambda * weight;
    const mag = Math.hypot(dx, dy, dz);
    if (mag > maxDisp) {
      const cap = maxDisp / mag;
      dx *= cap;
      dy *= cap;
      dz *= cap;
    }
    const p = idx * 3;
    pos[p] += dx;
    pos[p + 1] += dy;
    pos[p + 2] += dz;
  };

  applyDelta(idxA0, wA0);
  applyDelta(idxA1, wA1);
  if (isBothMobile) {
    applyDelta(idxB0, -wB0);
    applyDelta(idxB1, -wB1);
  }
}

/**
 * Simulates progressive rest-length tightening of a 3D thread polyline using XPBD
 * with pinned endpoints, inextensible segment constraints, anti-kink bending stiffness,
 * fabric floor clearance, self-collision, and static thread/pin obstacle collision.
 */
export function simulateStrandTightening(config) {
  const initialPoints = config && config.initialPoints;
  if (!Array.isArray(initialPoints) || initialPoints.length < 3) {
    const clean = sanitizePolyline(initialPoints || []);
    const len = computePolylineLength(clean);
    return {
      frames: [clean],
      settledPoints: clean,
      metrics: { initialLength: len, finalLength: len, contactCount: 0 }
    };
  }

  const radius = Math.max(0.05, config.radius || 0.3);
  const shrinkTargetRatio = config.shrinkTargetRatio ?? DEFAULT_SHRINK_RATIO;
  const frameCount = Math.max(1, config.frameCount || XPBD_DEFAULT_FRAMES);
  const substeps = Math.max(1, config.substeps || XPBD_DEFAULT_SUBSTEPS);
  const iterations = Math.max(1, config.iterations || XPBD_DEFAULT_ITERATIONS);
  const stretchCompliance = config.stretchCompliance ?? XPBD_STRETCH_COMPLIANCE;
  const bendCompliance = config.bendCompliance ?? XPBD_BEND_COMPLIANCE;
  const settleGravity = config.settleGravity ?? DEFAULT_SETTLE_GRAVITY;

  const n = initialPoints.length;
  const pos = new Float64Array(n * 3);
  const prev = new Float64Array(n * 3);
  const invMass = new Float64Array(n);
  const restLen = new Float64Array(n - 1);
  const arcLen = new Float64Array(n);
  const bendRestLen = new Float64Array(Math.max(0, n - 2));

  for (let i = 0; i < n; i++) {
    const p = i * 3;
    pos[p] = initialPoints[i][0];
    pos[p + 1] = initialPoints[i][1];
    pos[p + 2] = initialPoints[i][2] ?? 0;
    prev[p] = pos[p];
    prev[p + 1] = pos[p + 1];
    prev[p + 2] = pos[p + 2];
    invMass[i] = i === 0 || i === n - 1 ? 0 : 1;
  }

  for (let i = 0; i < n - 1; i++) {
    const a = i * 3;
    const b = (i + 1) * 3;
    const segLen = Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]);
    restLen[i] = segLen;
    arcLen[i + 1] = arcLen[i] + segLen;
  }

  for (let i = 0; i < n - 2; i++) {
    const a = i * 3;
    const c = (i + 2) * 3;
    bendRestLen[i] = Math.hypot(pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]);
  }

  const obsSegs = flattenObstacles(config.obstacles);
  const obsCount = obsSegs.length / 7;

  // Skip nearby segments along the curve so adjacent bends do not falsely repel each other.
  const minArcGap = XPBD_SELF_COLLISION_ARC_FACTOR * radius;
  const selfPairs = [];
  for (let i = 0; i < n - 4; i++) {
    for (let j = i + 3; j < n - 1; j++) {
      if (arcLen[j] - arcLen[i + 1] >= minArcGap) {
        selfPairs.push(i, j);
      }
    }
  }

  const frames = [sanitizePolyline(extractPoints(pos, n))];
  const dt = 1 / substeps;
  const dtSq = dt * dt;
  const alphaStretch = stretchCompliance / dtSq;
  const alphaBend = bendCompliance / dtSq;
  const minSegLen = radius * MIN_SEG_LEN_FACTOR;
  const selfMinDist = radius * 2;
  const selfMinDistSq = selfMinDist * selfMinDist;
  const maxDisp = radius * XPBD_MAX_STEP_DISP_FACTOR;
  const closest = { s: 0, t: 0, dx: 0, dy: 0, dz: 0, distSq: 0 };

  let lastFrameContacts = 0;

  for (let frame = 1; frame <= frameCount; frame++) {
    const alpha = frame / frameCount;
    const lengthScale = 1 - (1 - shrinkTargetRatio) * smoothstep(alpha);

    for (let sub = 0; sub < substeps; sub++) {
      for (let i = 1; i < n - 1; i++) {
        const p = i * 3;
        const vx = (pos[p] - prev[p]) * XPBD_VELOCITY_DAMPING;
        const vy = (pos[p + 1] - prev[p + 1]) * XPBD_VELOCITY_DAMPING;
        const vz = (pos[p + 2] - prev[p + 2]) * XPBD_VELOCITY_DAMPING - settleGravity * dt;

        prev[p] = pos[p];
        prev[p + 1] = pos[p + 1];
        prev[p + 2] = pos[p + 2];

        pos[p] += vx;
        pos[p + 1] += vy;
        pos[p + 2] += vz;
      }

      let iterContacts = 0;

      for (let iter = 0; iter < iterations; iter++) {
        iterContacts = 0;

        // 1. Inextensible distance constraints with progressive rest-length tightening.
        for (let i = 0; i < n - 1; i++) {
          const w0 = invMass[i];
          const w1 = invMass[i + 1];
          const wSum = w0 + w1;
          if (wSum === 0) {
            continue;
          }

          const a = i * 3;
          const b = (i + 1) * 3;
          const dx = pos[b] - pos[a];
          const dy = pos[b + 1] - pos[a + 1];
          const dz = pos[b + 2] - pos[a + 2];
          const dist = Math.hypot(dx, dy, dz);
          if (dist < EPSILON_SQ) {
            continue;
          }

          const targetLen = Math.max(minSegLen, restLen[i] * lengthScale);
          const err = dist - targetLen;
          const corr = err / ((wSum + alphaStretch) * dist);

          if (w0 > 0) {
            pos[a] += dx * corr * w0;
            pos[a + 1] += dy * corr * w0;
            pos[a + 2] += dz * corr * w0;
          }
          if (w1 > 0) {
            pos[b] -= dx * corr * w1;
            pos[b + 1] -= dy * corr * w1;
            pos[b + 2] -= dz * corr * w1;
          }
        }

        // 2. Anti-kink bending resistance across vertices i-1 and i+1.
        for (let i = 0; i < n - 2; i++) {
          const w0 = invMass[i];
          const w2 = invMass[i + 2];
          const wSum = w0 + w2;
          if (wSum === 0) {
            continue;
          }

          const a = i * 3;
          const c = (i + 2) * 3;
          const dx = pos[c] - pos[a];
          const dy = pos[c + 1] - pos[a + 1];
          const dz = pos[c + 2] - pos[a + 2];
          const dist = Math.hypot(dx, dy, dz);
          if (dist < EPSILON_SQ) {
            continue;
          }

          const minBendChord = Math.min(
            bendRestLen[i] * lengthScale,
            (restLen[i] + restLen[i + 1]) * lengthScale * BEND_CHORD_SPAN_FACTOR
          );
          if (dist >= minBendChord) {
            continue;
          }

          const corr = (dist - minBendChord) / ((wSum + alphaBend) * dist);
          if (w0 > 0) {
            pos[a] += dx * corr * w0;
            pos[a + 1] += dy * corr * w0;
            pos[a + 2] += dz * corr * w0;
          }
          if (w2 > 0) {
            pos[c] -= dx * corr * w2;
            pos[c + 1] -= dy * corr * w2;
            pos[c + 2] -= dz * corr * w2;
          }
        }

        // 3. Capsule-capsule self-collision so coils cinch around the axial core without intersecting.
        for (let pIdx = 0; pIdx < selfPairs.length; pIdx += 2) {
          const i = selfPairs[pIdx];
          const j = selfPairs[pIdx + 1];
          const a = i * 3;
          const a1 = (i + 1) * 3;
          const b = j * 3;
          const b1 = (j + 1) * 3;

          closestPointsOnSegments(
            pos[a], pos[a + 1], pos[a + 2], pos[a1], pos[a1 + 1], pos[a1 + 2],
            pos[b], pos[b + 1], pos[b + 2], pos[b1], pos[b1 + 1], pos[b1 + 2],
            closest
          );

          if (closest.distSq >= selfMinDistSq || closest.distSq <= EPSILON_SQ) {
            continue;
          }

          iterContacts++;
          const dist = Math.sqrt(closest.distSq);
          const invDist = 1 / dist;
          applySegmentPairCorrection(
            pos, invMass,
            i, i + 1, closest.s,
            j, j + 1, closest.t,
            closest.dx * invDist, closest.dy * invDist, closest.dz * invDist,
            selfMinDist - dist, XPBD_COLLISION_STIFFNESS, maxDisp,
            CollisionPairMode.BOTH_MOBILE
          );
        }

        // 4. Static obstacle collision (laid cords, previous stitches, or chain catch pins).
        for (let i = 0; i < n - 1; i++) {
          const a = i * 3;
          const a1 = (i + 1) * 3;

          for (let o = 0; o < obsCount; o++) {
            const oOff = o * 7;
            const minDist = radius + obsSegs[oOff + 6];
            closestPointsOnSegments(
              pos[a], pos[a + 1], pos[a + 2], pos[a1], pos[a1 + 1], pos[a1 + 2],
              obsSegs[oOff], obsSegs[oOff + 1], obsSegs[oOff + 2],
              obsSegs[oOff + 3], obsSegs[oOff + 4], obsSegs[oOff + 5],
              closest
            );

            if (closest.distSq >= minDist * minDist || closest.distSq <= EPSILON_SQ) {
              continue;
            }

            iterContacts++;
            const dist = Math.sqrt(closest.distSq);
            const invDist = 1 / dist;
            applySegmentPairCorrection(
              pos, invMass,
              i, i + 1, closest.s,
              0, 0, closest.t,
              closest.dx * invDist, closest.dy * invDist, closest.dz * invDist,
              minDist - dist, XPBD_COLLISION_STIFFNESS, maxDisp,
              CollisionPairMode.FIXED_SECOND
            );
          }
        }

        // 5. Unilateral fabric plane constraint keeping interior thread above the linen face.
        for (let i = 1; i < n - 1; i++) {
          const p = i * 3;
          const clearanceFactor = i === 1 || i === n - 2
            ? XPBD_END_CLEARANCE_FACTOR
            : XPBD_FABRIC_CLEARANCE_FACTOR;
          const minZ = radius * clearanceFactor;
          if (pos[p + 2] < minZ) {
            pos[p + 2] = minZ;
          }
        }
      }

      lastFrameContacts = Math.max(lastFrameContacts, iterContacts);
    }

    frames.push(sanitizePolyline(extractPoints(pos, n)));
  }

  const settledPoints = frames[frames.length - 1];
  return {
    frames,
    settledPoints,
    metrics: {
      initialLength: arcLen[n - 1],
      finalLength: computePolylineLength(settledPoints),
      contactCount: lastFrameContacts
    }
  };
}

/**
 * Samples a simulated frame trajectory at normalized cinch progress `t` in [0, 1],
 * linearly interpolating vertex positions between adjacent simulation frames.
 */
export function sampleTrajectoryAt(frames, t) {
  if (!Array.isArray(frames) || frames.length === 0) {
    return [];
  }

  if (frames.length === 1) {
    return frames[0];
  }

  const scaled = clamp01(t) * (frames.length - 1);
  const idx = Math.min(frames.length - 2, Math.floor(scaled));
  const local = scaled - idx;
  const frameA = frames[idx];
  const frameB = frames[idx + 1];

  if (frameA.length !== frameB.length || local <= 1e-4) {
    return frameA;
  }

  if (local >= 0.9999) {
    return frameB;
  }

  const blended = new Array(frameA.length);
  for (let i = 0; i < frameA.length; i++) {
    const a = frameA[i];
    const b = frameB[i];
    blended[i] = [
      a[0] + (b[0] - a[0]) * local,
      a[1] + (b[1] - a[1]) * local,
      a[2] + (b[2] - a[2]) * local
    ];
  }
  return blended;
}
