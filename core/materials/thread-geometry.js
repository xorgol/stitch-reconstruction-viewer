/**
 * Layer 2 (Three.js): Procedural 3D multi-strand twisted thread geometry
 * and arched instanced stitch geometry for mobile Display rendering.
 */

import * as THREE from 'three';
import {
  ARCH_STITCH_FLATTEN_RATIO,
  ARCH_STITCH_HEIGHT_FACTOR,
  ARCH_STITCH_PLUNGE_FACTOR,
  DEFAULT_FABRIC_THICKNESS_MM,
  DEFAULT_STRAND_BUNDLE_COUNT,
  FabricFace,
  GeometryDetail,
  MULTI_STRAND_PLUNGE_MIN_DEPTH_MM,
  MULTI_STRAND_PLUNGE_RADIUS_FACTOR,
  PlungeMode,
  THREAD_TILE_LENGTH_MM,
  THREAD_TWIST_PITCH_MM,
  ThreadMaterial
} from '../constants.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const WORLD_DOWN = new THREE.Vector3(0, -1, 0);
const FALLBACK_X = new THREE.Vector3(1, 0, 0);
const SUB_STRAND_RADIUS_RATIO = 0.46;
const SUB_STRAND_ORBIT_RATIO = 0.48;
const PLY_RIB_AMPLITUDE = 0.14;
const PLUNGE_SHOULDER_T = 0.14;
const PLUNGE_SHOULDER_HEIGHT_SCALE = 0.6;
const PLUNGE_MIN_SHOULDER_FACTOR = 0.38;

const basisX = new THREE.Vector3();
const basisY = new THREE.Vector3();
const basisZ = new THREE.Vector3();
const rotMatrix = new THREE.Matrix4();
const scaleVec = new THREE.Vector3();
const midVec = new THREE.Vector3();
const stepQuat = new THREE.Quaternion();

const toWorldVec = (x, y, h) => new THREE.Vector3(x, h, -y);

/**
 * Resolves how many distinct twisted sub-strands should form a thread's 3D bundle.
 */
export function resolveStrandBundleCount(threadMeta) {
  if (!threadMeta) {
    return DEFAULT_STRAND_BUNDLE_COUNT;
  }

  if (threadMeta.material === ThreadMaterial.METAL) {
    return 1;
  }

  if (threadMeta.material === ThreadMaterial.WOOL) {
    return 2;
  }

  if (typeof threadMeta.strands === 'number' && Number.isFinite(threadMeta.strands)) {
    return Math.max(2, Math.min(4, Math.round(threadMeta.strands)));
  }

  return DEFAULT_STRAND_BUNDLE_COUNT;
}

function buildWorldControlVectors(points3D, radius, plungeMode) {
  if (plungeMode === PlungeMode.FREE || points3D.length < 2) {
    return points3D.map(pt => toWorldVec(pt[0], pt[1], pt[2] ?? 0));
  }

  // Bury plunged cut ends well below the cloth top so multi-strand bundles disappear into the weave.
  const deepPlungeH = -Math.max(
    MULTI_STRAND_PLUNGE_MIN_DEPTH_MM,
    DEFAULT_FABRIC_THICKNESS_MM + radius * 0.45,
    radius * MULTI_STRAND_PLUNGE_RADIUS_FACTOR
  );

  if (points3D.length === 2) {
    const p0 = points3D[0];
    const p1 = points3D[1];
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const liftH = radius * 0.72;
    const crestH = radius * (ARCH_STITCH_HEIGHT_FACTOR + 0.15);

    return [
      toWorldVec(p0[0], p0[1], deepPlungeH),
      toWorldVec(p0[0] + dx * 0.08, p0[1] + dy * 0.08, liftH),
      toWorldVec(p0[0] + dx * 0.5, p0[1] + dy * 0.5, crestH),
      toWorldVec(p0[0] + dx * 0.92, p0[1] + dy * 0.92, liftH),
      toWorldVec(p1[0], p1[1], deepPlungeH)
    ];
  }

  const vectors = [];
  const lastIdx = points3D.length - 1;
  const maxEndLift = radius * 1.15;

  const p0 = points3D[0];
  const p1 = points3D[1];
  vectors.push(toWorldVec(p0[0], p0[1], deepPlungeH));
  vectors.push(toWorldVec(
    p0[0] + (p1[0] - p0[0]) * PLUNGE_SHOULDER_T,
    p0[1] + (p1[1] - p0[1]) * PLUNGE_SHOULDER_T,
    Math.max(radius * PLUNGE_MIN_SHOULDER_FACTOR, (p1[2] ?? radius * 0.8) * PLUNGE_SHOULDER_HEIGHT_SCALE)
  ));

  for (let idx = 1; idx < lastIdx; idx++) {
    const pt = points3D[idx];
    const h = pt[2] != null ? pt[2] : maxEndLift;
    vectors.push(toWorldVec(pt[0], pt[1], h));
  }

  const pPrev = points3D[lastIdx - 1];
  const pLast = points3D[lastIdx];
  vectors.push(toWorldVec(
    pLast[0] + (pPrev[0] - pLast[0]) * PLUNGE_SHOULDER_T,
    pLast[1] + (pPrev[1] - pLast[1]) * PLUNGE_SHOULDER_T,
    Math.max(radius * PLUNGE_MIN_SHOULDER_FACTOR, (pPrev[2] ?? radius * 0.8) * PLUNGE_SHOULDER_HEIGHT_SCALE)
  ));
  vectors.push(toWorldVec(pLast[0], pLast[1], deepPlungeH));

  return vectors;
}

function computeParallelTransportFrames(samples) {
  const count = samples.length;
  const tangents = new Array(count);
  const normals = new Array(count);
  const binormals = new Array(count);

  for (let i = 0; i < count; i++) {
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(count - 1, i + 1)];
    const t = new THREE.Vector3().subVectors(next, prev);
    if (t.lengthSq() < 1e-10) {
      t.set(1, 0, 0);
    } else {
      t.normalize();
    }
    tangents[i] = t;
  }

  // Initialize first normal perpendicular to initial tangent without gimbal lock.
  const refAxis = Math.abs(tangents[0].y) > 0.9 ? FALLBACK_X : WORLD_UP;
  normals[0] = new THREE.Vector3().crossVectors(refAxis, tangents[0]).normalize();
  binormals[0] = new THREE.Vector3().crossVectors(tangents[0], normals[0]).normalize();

  for (let i = 1; i < count; i++) {
    stepQuat.setFromUnitVectors(tangents[i - 1], tangents[i]);
    normals[i] = normals[i - 1].clone().applyQuaternion(stepQuat);
    // Re-orthogonalize to suppress floating-point drift across many segments.
    normals[i].addScaledVector(tangents[i], -normals[i].dot(tangents[i])).normalize();
    binormals[i] = new THREE.Vector3().crossVectors(tangents[i], normals[i]).normalize();
  }

  return { tangents, normals, binormals };
}

/**
 * Generates a 3D multi-strand twisted thread BufferGeometry along `points3D`
 * with physical-mm UVs and lengthwise-ordered indices for progressive drawRange.
 */
export function createMultiStrandThreadGeometry(points3D, radius, options = {}) {
  const strandCount = options.strandCount || DEFAULT_STRAND_BUNDLE_COUNT;
  const twistPitchMm = options.twistPitchMm || THREAD_TWIST_PITCH_MM;
  const radialSegments = options.radialSegments || 6;
  const plungeMode = options.plungeMode || PlungeMode.PLUNGED;

  const vectors = buildWorldControlVectors(points3D, radius, plungeMode);
  const curve = new THREE.CatmullRomCurve3(vectors, false, 'centripetal');
  const curveLen = Math.max(0.2, curve.getLength());
  const tubularSegments = options.tubularSegments || Math.max(10, Math.min(200, Math.ceil(curveLen / 0.24)));

  const samples = [];
  const cumLengths = new Float32Array(tubularSegments + 1);
  for (let i = 0; i <= tubularSegments; i++) {
    const pt = curve.getPointAt(i / tubularSegments);
    samples.push(pt);
    if (i > 0) {
      cumLengths[i] = cumLengths[i - 1] + pt.distanceTo(samples[i - 1]);
    }
  }

  const { normals, binormals } = computeParallelTransportFrames(samples);
  const isSingleCord = strandCount <= 1;
  const subRadius = isSingleCord ? radius : radius * SUB_STRAND_RADIUS_RATIO;
  const orbitRadius = isSingleCord ? 0 : radius * SUB_STRAND_ORBIT_RATIO;
  const flattenY = plungeMode === PlungeMode.PLUNGED ? ARCH_STITCH_FLATTEN_RATIO : 1.0;

  const vertsPerStrand = (tubularSegments + 1) * (radialSegments + 1);
  const totalVerts = strandCount * vertsPerStrand;
  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let posCursor = 0;
  let uvCursor = 0;

  for (let strandIdx = 0; strandIdx < strandCount; strandIdx++) {
    const phaseAngle = (strandIdx * Math.PI * 2) / strandCount;
    const strandVOffset = strandIdx * 0.27;

    for (let i = 0; i <= tubularSegments; i++) {
      const distMm = cumLengths[i];
      const twistAngle = isSingleCord ? 0 : (Math.PI * 2 * distMm) / twistPitchMm + phaseAngle;
      const center = samples[i];
      const nVec = normals[i];
      const bVec = binormals[i];

      const ox = Math.cos(twistAngle) * orbitRadius;
      const oz = Math.sin(twistAngle) * orbitRadius;
      const strandCx = center.x + nVec.x * ox + bVec.x * oz;
      const strandCy = center.y + (nVec.y * ox + bVec.y * oz) * flattenY;
      const strandCz = center.z + nVec.z * ox + bVec.z * oz;

      const vCoord = distMm / THREAD_TILE_LENGTH_MM + strandVOffset;

      for (let j = 0; j <= radialSegments; j++) {
        const uCoord = j / radialSegments;
        const theta = uCoord * Math.PI * 2;
        const cosT = Math.cos(theta) * subRadius;
        const sinT = Math.sin(theta) * subRadius;

        positions[posCursor++] = strandCx + nVec.x * cosT + bVec.x * sinT;
        positions[posCursor++] = strandCy + (nVec.y * cosT + bVec.y * sinT) * flattenY;
        positions[posCursor++] = strandCz + nVec.z * cosT + bVec.z * sinT;

        uvs[uvCursor++] = uCoord;
        uvs[uvCursor++] = vCoord;
      }
    }
  }

  // Order indices by segment first so drawRange animates all strands simultaneously.
  const indicesPerSegment = strandCount * radialSegments * 6;
  const indices = new Uint32Array(tubularSegments * indicesPerSegment);
  let idxCursor = 0;
  const ringStride = radialSegments + 1;

  for (let i = 0; i < tubularSegments; i++) {
    for (let strandIdx = 0; strandIdx < strandCount; strandIdx++) {
      const strandBase = strandIdx * vertsPerStrand;
      const rowA = strandBase + i * ringStride;
      const rowB = strandBase + (i + 1) * ringStride;

      for (let j = 0; j < radialSegments; j++) {
        const a = rowA + j;
        const b = rowB + j;
        const c = rowB + j + 1;
        const d = rowA + j + 1;

        indices[idxCursor++] = a;
        indices[idxCursor++] = d;
        indices[idxCursor++] = b;

        indices[idxCursor++] = d;
        indices[idxCursor++] = c;
        indices[idxCursor++] = b;
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  return { geometry, tubularSegments, indicesPerSegment, curve };
}

/**
 * Generates an arched, plunged stitch mesh in unit space (Y in [-0.5, 0.5], +Z = out of fabric)
 * for high-count InstancedMesh rendering.
 */
export function createArchedStitchGeometry(detailLevel = GeometryDetail.MOBILE_LOD) {
  const isHigh = detailLevel === GeometryDetail.HIGH;
  const lengthSegments = isHigh ? 14 : 7;
  const radialSegments = isHigh ? 10 : 8;

  const vertCount = (lengthSegments + 1) * (radialSegments + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  let pCursor = 0;
  let uCursor = 0;

  for (let i = 0; i <= lengthSegments; i++) {
    const s = i / lengthSegments;
    const y = s - 0.5;
    const archFactor = Math.pow(Math.sin(Math.PI * s), 0.55);
    const zCenter = -ARCH_STITCH_PLUNGE_FACTOR + (ARCH_STITCH_PLUNGE_FACTOR + ARCH_STITCH_HEIGHT_FACTOR) * archFactor;

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const plyProfile = isHigh ? 1 + PLY_RIB_AMPLITUDE * Math.sin(3 * theta + s * Math.PI * 6) : 1;

      positions[pCursor++] = Math.cos(theta) * plyProfile;
      positions[pCursor++] = y;
      positions[pCursor++] = zCenter + Math.sin(theta) * plyProfile * ARCH_STITCH_FLATTEN_RATIO;

      uvs[uCursor++] = u;
      uvs[uCursor++] = s;
    }
  }

  const ringStride = radialSegments + 1;
  const indices = new Uint16Array(lengthSegments * radialSegments * 6);
  let iCursor = 0;

  for (let i = 0; i < lengthSegments; i++) {
    const rowA = i * ringStride;
    const rowB = (i + 1) * ringStride;

    for (let j = 0; j < radialSegments; j++) {
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + j + 1;
      const d = rowA + j + 1;

      indices[iCursor++] = a;
      indices[iCursor++] = d;
      indices[iCursor++] = b;

      indices[iCursor++] = d;
      indices[iCursor++] = c;
      indices[iCursor++] = b;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Composes an instance matrix orienting an arched stitch from world point `a` to `b`,
 * with local +Z consistently pointing outward from `faceSide` of the fabric.
 */
export function composeArchedSegmentMatrix(a, b, radius, faceSide, outMatrix) {
  basisY.subVectors(b, a);
  const len = Math.max(basisY.length(), 1e-4);
  basisY.divideScalar(len);

  const upRef = faceSide === FabricFace.BACK ? WORLD_DOWN : WORLD_UP;
  basisX.crossVectors(basisY, upRef);
  if (basisX.lengthSq() < 1e-8) {
    basisX.copy(FALLBACK_X);
  } else {
    basisX.normalize();
  }

  basisZ.crossVectors(basisX, basisY).normalize();
  rotMatrix.makeBasis(basisX, basisY, basisZ);

  midVec.addVectors(a, b).multiplyScalar(0.5);
  scaleVec.set(radius, len, radius);
  outMatrix.copy(rotMatrix).scale(scaleVec);
  outMatrix.setPosition(midVec);
  return outMatrix;
}
