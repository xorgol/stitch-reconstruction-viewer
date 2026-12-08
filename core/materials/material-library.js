/**
 * Layer 2 (Three.js): Procedural woven linen textures, multi-scale micro-fiber
 * PBR thread maps (diffuse, normal, roughness), transfer overlays, and hole sprites.
 */

import * as THREE from 'three';
import {
  CLARITY_COMPLETED_DIM_FACTOR,
  CLOTH_CATALOG,
  ClothPreset,
  ClothWeavePattern,
  HoleKind,
  LINEN_TEXTURE_SIZE,
  LINEN_WEAVE_YARNS,
  RenderStyle,
  THREAD_TEXTURE_SIZE,
  TRANSFER_LINE_COLOR,
  TRANSFER_LINE_WIDTH_PX,
  ThreadMaterial,
  UvScaleMode
} from '../constants.js';

const BADGE_SIZE_PX = 128;
const TRANSFER_TEXTURE_SIZE = 1024;
const TWILL_WEFT_TINT_HEX = '#d4d8df';
const TWILL_WEFT_BLEND = 0.56;
const AIDA_STRANDS_PER_BLOCK = 4;
const AIDA_PINHOLE_EDGE = 0.14;
const ORGANZA_YARN_HALF_WIDTH = 0.31;
const ORGANZA_PORE_ALPHA = 115;

const holeBadgeCache = new Map();
const threadTextureCache = new Map();
const clothTextureCache = new Map();

function hash1D(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function hash2D(ix, iy) {
  const x = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function periodicSmoothNoise(u, v, freqU, freqV) {
  const x = u * freqU;
  const y = v * freqV;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const ix0 = ((ix % freqU) + freqU) % freqU;
  const iy0 = ((iy % freqV) + freqV) % freqV;
  const ix1 = (ix0 + 1) % freqU;
  const iy1 = (iy0 + 1) % freqV;

  const n00 = hash2D(ix0, iy0);
  const n10 = hash2D(ix1, iy0);
  const n01 = hash2D(ix0, iy1);
  const n11 = hash2D(ix1, iy1);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function buildNormalTextureFromHeightfield(heightField, size, strength, maxAnisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;

    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;

      const dX = (heightField[y * size + xNext] - heightField[y * size + xPrev]) * strength;
      const dY = (heightField[yNext * size + x] - heightField[yPrev * size + x]) * strength;

      let nx = -dX;
      let ny = -dY;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates seamless tileable diffuse, normal, and roughness maps for a thread material
 * so individual micro-filaments ("tiny wires") and ply twists catch real light.
 */
export function getThreadTextureSet(materialType, maxAnisotropy = 4) {
  if (threadTextureCache.has(materialType)) {
    return threadTextureCache.get(materialType);
  }

  const size = THREAD_TEXTURE_SIZE;
  const heightField = new Float32Array(size * size);

  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = size;
  mapCanvas.height = size;
  const mapCtx = mapCanvas.getContext('2d');
  const mapImg = mapCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d');
  const roughImg = roughCtx.createImageData(size, size);

  // Periodic integer twist slopes guarantee seamless tiling across [0, 1] x [0, 1].
  let plyCount = 3;
  let twistSlope = 2;
  let fiberCount = 32;
  let fiberSlope = 20;
  let normalStrength = 4.2;
  let roughMin = 0.72;
  let roughMax = 0.98;
  let plyWeight = 0.42;
  let fiberWeight = 0.45;
  let fuzzWeight = 0.13;

  if (materialType === ThreadMaterial.SILK) {
    plyCount = 2;
    twistSlope = 1;
    fiberCount = 46;
    fiberSlope = 23;
    normalStrength = 3.4;
    roughMin = 0.30;
    roughMax = 0.68;
    plyWeight = 0.24;
    fiberWeight = 0.64;
    fuzzWeight = 0.05;
  } else if (materialType === ThreadMaterial.WOOL) {
    plyCount = 2;
    twistSlope = 2;
    fiberCount = 24;
    fiberSlope = 24;
    normalStrength = 4.8;
    roughMin = 0.86;
    roughMax = 1.0;
    plyWeight = 0.48;
    fiberWeight = 0.28;
    fuzzWeight = 0.24;
  } else if (materialType === ThreadMaterial.METAL) {
    plyCount = 1;
    twistSlope = 10;
    fiberCount = 4;
    fiberSlope = 40;
    normalStrength = 5.4;
    roughMin = 0.16;
    roughMax = 0.58;
    plyWeight = 0.72;
    fiberWeight = 0.22;
    fuzzWeight = 0.06;
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;

    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Macro ply or metallic coil ridge profile.
      const plyPhase = (plyCount * u + twistSlope * v) * Math.PI * 2;
      const plyRidge = Math.pow(0.5 + 0.5 * Math.cos(plyPhase), 0.65);

      // High-frequency individual micro-filament ("tiny wire") strands aligned to the twist.
      const fiberCoord = fiberCount * u + fiberSlope * v;
      const fiberIdx = Math.floor(fiberCoord);
      const fiberFrac = fiberCoord - fiberIdx;
      const fiberCross = Math.sin(fiberFrac * Math.PI);
      const fiberJitter = 0.78 + 0.44 * hash1D(fiberIdx);
      const microStrand = Math.pow(Math.max(0, fiberCross), 0.55) * fiberJitter;

      const fineFuzz = periodicSmoothNoise(u, v, 24, 48);
      const height = plyWeight * plyRidge + fiberWeight * microStrand + fuzzWeight * fineFuzz;
      heightField[y * size + x] = height;

      // Neutral-white tinted albedo with crevice ambient occlusion so vertex/material color tints cleanly.
      const ao = 0.64 + 0.36 * Math.min(1, height);
      const fiberHighlight = 0.90 + 0.12 * microStrand;
      const lum = Math.max(0, Math.min(255, Math.round(255 * ao * fiberHighlight)));

      const roughNorm = 1 - Math.min(1, 0.58 * plyRidge + 0.42 * microStrand);
      const roughVal = Math.round((roughMin + (roughMax - roughMin) * roughNorm) * 255);

      const pIdx = (y * size + x) * 4;
      mapImg.data[pIdx] = lum;
      mapImg.data[pIdx + 1] = lum;
      mapImg.data[pIdx + 2] = lum;
      mapImg.data[pIdx + 3] = 255;

      roughImg.data[pIdx] = roughVal;
      roughImg.data[pIdx + 1] = roughVal;
      roughImg.data[pIdx + 2] = roughVal;
      roughImg.data[pIdx + 3] = 255;
    }
  }

  mapCtx.putImageData(mapImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const map = new THREE.CanvasTexture(mapCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;
  map.userData.sharedCache = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.userData.sharedCache = true;

  const normalMap = buildNormalTextureFromHeightfield(heightField, size, normalStrength, maxAnisotropy);
  normalMap.userData.sharedCache = true;

  const set = { map, normalMap, roughnessMap };
  threadTextureCache.set(materialType, set);
  return set;
}

function evaluatePlainWeaveSample(u, v, yarns, baseR, baseG, baseB) {
  const cellY = v * yarns;
  const rowIdx = Math.floor(cellY);
  const fy = cellY - rowIdx;

  const cellX = u * yarns;
  const colIdx = Math.floor(cellX);
  const fx = cellX - colIdx;

  const warpOnTop = (rowIdx + colIdx) % 2 === 0;
  const warpCross = Math.sin(fx * Math.PI);
  const weftCross = Math.sin(fy * Math.PI);

  const warpOverArch = warpOnTop ? 0.62 + 0.38 * Math.sin(fy * Math.PI) : 0.22;
  const weftOverArch = !warpOnTop ? 0.62 + 0.38 * Math.sin(fx * Math.PI) : 0.22;

  const warpH = Math.pow(Math.max(0, warpCross), 0.55) * warpOverArch;
  const weftH = Math.pow(Math.max(0, weftCross), 0.55) * weftOverArch;
  const yarnGrain = 0.88 + 0.22 * periodicSmoothNoise(u, v, yarns * 3, yarns * 3);
  const slubTint = 0.94 + 0.12 * hash1D(warpOnTop ? colIdx : rowIdx + 97);

  const h = Math.max(warpH, weftH) * yarnGrain;
  const shade = (0.76 + 0.28 * h) * slubTint;
  return {
    height: h,
    r: Math.min(255, Math.round(baseR * shade)),
    g: Math.min(255, Math.round(baseG * shade)),
    b: Math.min(255, Math.round(baseB * shade)),
    a: 255
  };
}

function evaluateTwillWeaveSample(u, v, yarns, baseR, baseG, baseB, weftR, weftG, weftB) {
  const cellY = v * yarns;
  const rowIdx = Math.floor(cellY);
  const fy = cellY - rowIdx;

  const cellX = u * yarns;
  const colIdx = Math.floor(cellX);
  const fx = cellX - colIdx;

  const warpOnTop = ((colIdx + rowIdx) % 4) < 2;
  const warpCross = Math.sin(fx * Math.PI);
  const weftCross = Math.sin(fy * Math.PI);

  const warpH = Math.pow(Math.max(0, warpCross), 0.55) * (warpOnTop ? 0.86 : 0.24);
  const weftH = Math.pow(Math.max(0, weftCross), 0.55) * (!warpOnTop ? 0.86 : 0.24);
  const h = Math.max(warpH, weftH) * (0.9 + 0.18 * periodicSmoothNoise(u, v, yarns * 2, yarns * 2));

  const shade = 0.72 + 0.34 * h;
  const useWeft = !warpOnTop && weftH >= warpH;
  const srcR = useWeft ? baseR * (1 - TWILL_WEFT_BLEND) + weftR * TWILL_WEFT_BLEND : baseR;
  const srcG = useWeft ? baseG * (1 - TWILL_WEFT_BLEND) + weftG * TWILL_WEFT_BLEND : baseG;
  const srcB = useWeft ? baseB * (1 - TWILL_WEFT_BLEND) + weftB * TWILL_WEFT_BLEND : baseB;

  return {
    height: h,
    r: Math.min(255, Math.round(srcR * shade)),
    g: Math.min(255, Math.round(srcG * shade)),
    b: Math.min(255, Math.round(srcB * shade)),
    a: 255
  };
}

function evaluateSatinWeaveSample(u, v, yarns, baseR, baseG, baseB) {
  const cellY = v * yarns;
  const rowIdx = Math.floor(cellY);
  const fy = cellY - rowIdx;

  const cellX = u * yarns;
  const colIdx = Math.floor(cellX);
  const fx = cellX - colIdx;

  // 5-harness satin: long smooth warp floats broken only once every 5 crossings.
  const warpOnTop = (colIdx + rowIdx * 2) % 5 !== 0;
  const warpCross = Math.sin(fx * Math.PI);
  const weftCross = Math.sin(fy * Math.PI);

  const warpH = Math.pow(Math.max(0, warpCross), 0.45) * (warpOnTop ? 0.92 : 0.34);
  const weftH = Math.pow(Math.max(0, weftCross), 0.45) * (!warpOnTop ? 0.84 : 0.3);
  const lusterGrain = 0.94 + 0.1 * periodicSmoothNoise(u, v, yarns, yarns * 4);
  const h = Math.max(warpH, weftH) * lusterGrain;

  const shade = 0.88 + 0.15 * h;
  return {
    height: h,
    r: Math.min(255, Math.round(baseR * shade)),
    g: Math.min(255, Math.round(baseG * shade)),
    b: Math.min(255, Math.round(baseB * shade)),
    a: 255
  };
}

function evaluateAidaWeaveSample(u, v, yarns, baseR, baseG, baseB) {
  const blocks = Math.max(2, Math.round(yarns / AIDA_STRANDS_PER_BLOCK));
  const blockX = u * blocks;
  const blockY = v * blocks;
  const bxIdx = Math.floor(blockX);
  const byIdx = Math.floor(blockY);
  const bxFrac = blockX - bxIdx;
  const byFrac = blockY - byIdx;

  const inCornerHole =
    (bxFrac < AIDA_PINHOLE_EDGE || bxFrac > 1 - AIDA_PINHOLE_EDGE) &&
    (byFrac < AIDA_PINHOLE_EDGE || byFrac > 1 - AIDA_PINHOLE_EDGE);

  const subX = (bxFrac * AIDA_STRANDS_PER_BLOCK) % 1;
  const subY = (byFrac * AIDA_STRANDS_PER_BLOCK) % 1;
  const warpOnTop = (bxIdx + byIdx) % 2 === 0;

  let h = 0.08;
  let shade = 0.36;
  if (!inCornerHole) {
    const warpRib = Math.pow(Math.max(0, Math.sin(subX * Math.PI)), 0.55);
    const weftRib = Math.pow(Math.max(0, Math.sin(subY * Math.PI)), 0.55);
    const arch = warpOnTop ? warpRib * (0.68 + 0.32 * Math.sin(byFrac * Math.PI)) : weftRib * (0.68 + 0.32 * Math.sin(bxFrac * Math.PI));
    h = arch * (0.9 + 0.14 * periodicSmoothNoise(u, v, yarns * 2, yarns * 2));
    shade = 0.72 + 0.32 * h;
  }

  return {
    height: h,
    r: Math.min(255, Math.round(baseR * shade)),
    g: Math.min(255, Math.round(baseG * shade)),
    b: Math.min(255, Math.round(baseB * shade)),
    a: 255
  };
}

function evaluateVelvetWeaveSample(u, v, yarns, baseR, baseG, baseB) {
  const pileCoarse = periodicSmoothNoise(u, v, yarns, yarns);
  const pileFine = periodicSmoothNoise(u, v, yarns * 3, yarns * 3);
  const directionalNap = periodicSmoothNoise(u, v, Math.round(yarns * 0.5), yarns * 2);

  const h = 0.45 * pileCoarse + 0.35 * pileFine + 0.2 * directionalNap;
  const shade = 0.62 + 0.46 * h;

  return {
    height: h,
    r: Math.min(255, Math.round(baseR * shade)),
    g: Math.min(255, Math.round(baseG * shade)),
    b: Math.min(255, Math.round(baseB * shade)),
    a: 255
  };
}

function evaluateOrganzaWeaveSample(u, v, yarns, baseR, baseG, baseB) {
  const cellY = v * yarns;
  const rowIdx = Math.floor(cellY);
  const fy = cellY - rowIdx;

  const cellX = u * yarns;
  const colIdx = Math.floor(cellX);
  const fx = cellX - colIdx;

  const warpDist = Math.abs(fx - 0.5);
  const weftDist = Math.abs(fy - 0.5);
  const onWarp = warpDist <= ORGANZA_YARN_HALF_WIDTH;
  const onWeft = weftDist <= ORGANZA_YARN_HALF_WIDTH;
  const warpOnTop = (rowIdx + colIdx) % 2 === 0;

  let h = 0.05;
  let shade = 0.78;
  let alpha = ORGANZA_PORE_ALPHA;

  if (onWarp || onWeft) {
    const warpProfile = onWarp ? Math.cos((warpDist / ORGANZA_YARN_HALF_WIDTH) * (Math.PI * 0.5)) : 0;
    const weftProfile = onWeft ? Math.cos((weftDist / ORGANZA_YARN_HALF_WIDTH) * (Math.PI * 0.5)) : 0;
    h = warpOnTop ? Math.max(warpProfile, weftProfile * 0.55) : Math.max(weftProfile, warpProfile * 0.55);
    shade = 0.85 + 0.18 * h;
    alpha = onWarp && onWeft ? 255 : Math.round(185 + 70 * h);
  }

  return {
    height: h,
    r: Math.min(255, Math.round(baseR * shade)),
    g: Math.min(255, Math.round(baseG * shade)),
    b: Math.min(255, Math.round(baseB * shade)),
    a: alpha
  };
}

/**
 * Generates (and caches) procedural paired diffuse & tangent-space normal textures
 * for any ClothPreset weave pattern, falling back to `fallbackColorHex` when the preset
 * specifies `color: null`.
 */
export function getClothTextureSet(clothPreset, fallbackColorHex, maxAnisotropy = 4) {
  const spec = CLOTH_CATALOG[clothPreset] || CLOTH_CATALOG[ClothPreset.DESIGN_DEFAULT];
  const resolvedColor = spec.color || fallbackColorHex;
  const cacheKey = `${clothPreset}|${resolvedColor}`;

  if (clothTextureCache.has(cacheKey)) {
    return clothTextureCache.get(cacheKey);
  }

  const size = LINEN_TEXTURE_SIZE;
  const yarns = spec.yarns || LINEN_WEAVE_YARNS;
  const heightField = new Float32Array(size * size);

  const baseColor = new THREE.Color(resolvedColor);
  const baseR = baseColor.r * 255;
  const baseG = baseColor.g * 255;
  const baseB = baseColor.b * 255;

  const weftColor = new THREE.Color(TWILL_WEFT_TINT_HEX);
  const weftR = weftColor.r * 255;
  const weftG = weftColor.g * 255;
  const weftB = weftColor.b * 255;

  const diffuseCanvas = document.createElement('canvas');
  diffuseCanvas.width = size;
  diffuseCanvas.height = size;
  const ctx = diffuseCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      let sample;

      if (spec.weave === ClothWeavePattern.TWILL) {
        sample = evaluateTwillWeaveSample(u, v, yarns, baseR, baseG, baseB, weftR, weftG, weftB);
      } else if (spec.weave === ClothWeavePattern.SATIN) {
        sample = evaluateSatinWeaveSample(u, v, yarns, baseR, baseG, baseB);
      } else if (spec.weave === ClothWeavePattern.AIDA) {
        sample = evaluateAidaWeaveSample(u, v, yarns, baseR, baseG, baseB);
      } else if (spec.weave === ClothWeavePattern.VELVET) {
        sample = evaluateVelvetWeaveSample(u, v, yarns, baseR, baseG, baseB);
      } else if (spec.weave === ClothWeavePattern.ORGANZA) {
        sample = evaluateOrganzaWeaveSample(u, v, yarns, baseR, baseG, baseB);
      } else {
        sample = evaluatePlainWeaveSample(u, v, yarns, baseR, baseG, baseB);
      }

      heightField[y * size + x] = sample.height;
      const idx = (y * size + x) * 4;
      img.data[idx] = sample.r;
      img.data[idx + 1] = sample.g;
      img.data[idx + 2] = sample.b;
      img.data[idx + 3] = sample.a;
    }
  }

  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(diffuseCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;
  map.userData.sharedCache = true;

  const normalMap = buildNormalTextureFromHeightfield(
    heightField,
    size,
    spec.normalStrength || 3.2,
    maxAnisotropy
  );
  normalMap.userData.sharedCache = true;

  const set = { map, normalMap, spec };
  clothTextureCache.set(cacheKey, set);
  return set;
}

/**
 * Generates paired procedural woven linen diffuse & tangent-space normal maps
 * (backward-compatible wrapper around `getClothTextureSet`).
 */
export function createLinenTextures(colorHex, maxAnisotropy) {
  return getClothTextureSet(ClothPreset.DESIGN_DEFAULT, colorHex, maxAnisotropy);
}

function catmullRomValue(p0, p1, p2, p3, t) {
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
 * Renders water-soluble transfer guideline paths onto a transparent CanvasTexture
 * aligned to the fabric's mm bounds using smooth Catmull-Rom curves.
 */
export function createTransferOverlayTexture(transferPaths, fabricW, fabricH, maxAnisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = TRANSFER_TEXTURE_SIZE;
  canvas.height = TRANSFER_TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, TRANSFER_TEXTURE_SIZE, TRANSFER_TEXTURE_SIZE);
  ctx.strokeStyle = TRANSFER_LINE_COLOR;
  ctx.lineWidth = TRANSFER_LINE_WIDTH_PX;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  const toPx = ([x, y]) => [
    (0.5 + x / fabricW) * TRANSFER_TEXTURE_SIZE,
    (0.5 - y / fabricH) * TRANSFER_TEXTURE_SIZE
  ];

  const subStepsPerSpan = 8;

  transferPaths.forEach(path => {
    if (!path || !Array.isArray(path.points) || path.points.length < 2) {
      return;
    }

    const pxPts = path.points.map(toPx);
    ctx.beginPath();
    ctx.moveTo(pxPts[0][0], pxPts[0][1]);

    if (pxPts.length >= 4) {
      const lastIdx = pxPts.length - 1;
      for (let i = 0; i < lastIdx; i++) {
        const p0 = pxPts[Math.max(0, i - 1)];
        const p1 = pxPts[i];
        const p2 = pxPts[i + 1];
        const p3 = pxPts[Math.min(lastIdx, i + 2)];
        for (let step = 1; step <= subStepsPerSpan; step++) {
          const t = step / subStepsPerSpan;
          ctx.lineTo(
            catmullRomValue(p0[0], p1[0], p2[0], p3[0], t),
            catmullRomValue(p0[1], p1[1], p2[1], p3[1], t)
          );
        }
      }
    } else {
      for (let i = 1; i < pxPts.length; i++) {
        ctx.lineTo(pxPts[i][0], pxPts[i][1]);
      }
    }

    if (path.closed) {
      ctx.closePath();
    }
    ctx.stroke();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

/**
 * Returns physical material tuning properties for a given thread material & render style.
 */
export function getThreadMaterialParams(materialType, renderStyle) {
  const isClarity = renderStyle === RenderStyle.CLARITY;

  if (materialType === ThreadMaterial.METAL) {
    return {
      metalness: isClarity ? 0.72 : 0.92,
      roughness: 1.0,
      envMapIntensity: isClarity ? 0.95 : 1.3,
      sheen: 0,
      sheenRoughness: 0.5,
      normalScale: isClarity ? 1.2 : 1.45
    };
  }

  if (materialType === ThreadMaterial.COTTON) {
    return {
      metalness: 0,
      roughness: 1.0,
      envMapIntensity: isClarity ? 0.16 : 0.22,
      sheen: isClarity ? 0.25 : 0.45,
      sheenRoughness: 0.82,
      normalScale: isClarity ? 1.05 : 1.2
    };
  }

  if (materialType === ThreadMaterial.WOOL) {
    return {
      metalness: 0,
      roughness: 1.0,
      envMapIntensity: 0.16,
      sheen: isClarity ? 0.45 : 0.85,
      sheenRoughness: 0.92,
      normalScale: 1.25
    };
  }

  // Default: SILK
  return {
    metalness: 0,
    roughness: 1.0,
    envMapIntensity: isClarity ? 0.28 : 0.48,
    sheen: isClarity ? 0.35 : 0.68,
    sheenRoughness: 0.34,
    normalScale: isClarity ? 0.95 : 1.1
  };
}

function attachPerInstanceUvShader(material) {
  material.customProgramCacheKey = () => 'stitch_per_instance_uv_v1';
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        #ifdef USE_INSTANCING
          attribute float aStitchLen;
          attribute float aStitchSeed;
        #endif`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        #ifdef USE_INSTANCING
          #ifdef USE_MAP
            vMapUv.y = vMapUv.y * aStitchLen + aStitchSeed;
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv.y = vNormalMapUv.y * aStitchLen + aStitchSeed;
          #endif
          #ifdef USE_ROUGHNESSMAP
            vRoughnessMapUv.y = vRoughnessMapUv.y * aStitchLen + aStitchSeed;
          #endif
        #endif`
      );
  };
}

export function createThreadMaterial(
  materialType,
  renderStyle,
  uvScaleMode = UvScaleMode.BAKED_MM,
  maxAnisotropy = 4
) {
  const params = getThreadMaterialParams(materialType, renderStyle);
  const texSet = getThreadTextureSet(materialType, maxAnisotropy);

  const material = new THREE.MeshPhysicalMaterial({
    map: texSet.map,
    normalMap: texSet.normalMap,
    normalScale: new THREE.Vector2(params.normalScale, params.normalScale),
    roughnessMap: texSet.roughnessMap,
    metalness: params.metalness,
    roughness: params.roughness,
    envMapIntensity: params.envMapIntensity,
    sheen: params.sheen,
    sheenRoughness: params.sheenRoughness,
    sheenColor: new THREE.Color(0xffffff)
  });

  if (uvScaleMode === UvScaleMode.PER_INSTANCE) {
    attachPerInstanceUvShader(material);
  }

  return material;
}

export function applyThreadMaterialStyle(material, materialType, renderStyle, targetColorHex, maxAnisotropy = 4) {
  const params = getThreadMaterialParams(materialType, renderStyle);
  const texSet = getThreadTextureSet(materialType, maxAnisotropy);

  if (material.map !== texSet.map) {
    material.map = texSet.map;
    material.normalMap = texSet.normalMap;
    material.roughnessMap = texSet.roughnessMap;
    material.needsUpdate = true;
  }

  material.metalness = params.metalness;
  material.roughness = params.roughness;
  material.envMapIntensity = params.envMapIntensity;
  if (material.normalScale) {
    material.normalScale.set(params.normalScale, params.normalScale);
  }
  if ('sheen' in material) {
    material.sheen = params.sheen;
    material.sheenRoughness = params.sheenRoughness;
  }

  if (targetColorHex) {
    const c = new THREE.Color(targetColorHex);
    if (renderStyle === RenderStyle.CLARITY) {
      c.multiplyScalar(CLARITY_COMPLETED_DIM_FACTOR);
    }
    material.color.copy(c);
  }
}

/**
 * Returns a cached crisp CanvasTexture badge for numbered entry/exit hole sprites.
 */
export function getHoleBadgeTexture(label, holeKind, isActiveText) {
  const cacheKey = `${label}|${holeKind}|${isActiveText}`;
  if (holeBadgeCache.has(cacheKey)) {
    return holeBadgeCache.get(cacheKey);
  }

  const canvas = document.createElement('canvas');
  canvas.width = BADGE_SIZE_PX;
  canvas.height = BADGE_SIZE_PX;
  const ctx = canvas.getContext('2d');

  const cx = BADGE_SIZE_PX / 2;
  const cy = BADGE_SIZE_PX / 2;
  const radius = BADGE_SIZE_PX * 0.4;
  const isUp = holeKind === HoleKind.UP;

  ctx.clearRect(0, 0, BADGE_SIZE_PX, BADGE_SIZE_PX);

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = isUp ? '#059669' : '#d97706';
  ctx.fill();

  ctx.lineWidth = isActiveText === 'active' ? 8 : 5;
  ctx.strokeStyle = isActiveText === 'active' ? '#ffffff' : 'rgba(255,255,255,0.72)';
  ctx.stroke();

  const arrow = isUp ? '↑' : '↓';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${label}${arrow}`, cx, cy + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.userData.sharedCache = true;
  holeBadgeCache.set(cacheKey, texture);
  return texture;
}
