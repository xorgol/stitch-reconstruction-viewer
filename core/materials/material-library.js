/**
 * Layer 2 (Three.js): Procedural woven linen textures, multi-scale micro-fiber
 * PBR thread maps (diffuse, normal, roughness), transfer overlays, and hole sprites.
 */

import * as THREE from 'three';
import {
  CLARITY_COMPLETED_DIM_FACTOR,
  HoleKind,
  LINEN_TEXTURE_SIZE,
  LINEN_WEAVE_YARNS,
  RenderStyle,
  THREAD_TEXTURE_SIZE,
  TRANSFER_LINE_COLOR,
  ThreadMaterial,
  UvScaleMode
} from '../constants.js';

const BADGE_SIZE_PX = 128;
const TRANSFER_TEXTURE_SIZE = 1024;
const holeBadgeCache = new Map();
const threadTextureCache = new Map();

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

/**
 * Generates paired procedural woven linen diffuse & tangent-space normal maps
 * with cylindrical warp/weft yarns and natural flax slubs.
 */
export function createLinenTextures(colorHex, maxAnisotropy) {
  const size = LINEN_TEXTURE_SIZE;
  const yarns = LINEN_WEAVE_YARNS;
  const heightField = new Float32Array(size * size);

  const baseColor = new THREE.Color(colorHex);
  const baseR = baseColor.r * 255;
  const baseG = baseColor.g * 255;
  const baseB = baseColor.b * 255;

  const diffuseCanvas = document.createElement('canvas');
  diffuseCanvas.width = size;
  diffuseCanvas.height = size;
  const ctx = diffuseCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const cellY = v * yarns;
    const rowIdx = Math.floor(cellY);
    const fy = cellY - rowIdx;

    for (let x = 0; x < size; x++) {
      const u = x / size;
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
      heightField[y * size + x] = h;

      const shade = (0.76 + 0.28 * h) * slubTint;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, Math.round(baseR * shade));
      img.data[idx + 1] = Math.min(255, Math.round(baseG * shade));
      img.data[idx + 2] = Math.min(255, Math.round(baseB * shade));
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(diffuseCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = buildNormalTextureFromHeightfield(heightField, size, 3.2, maxAnisotropy);
  return { map, normalMap };
}

/**
 * Renders water-soluble transfer guideline paths onto a transparent CanvasTexture
 * aligned to the fabric's mm bounds.
 */
export function createTransferOverlayTexture(transferPaths, fabricW, fabricH, maxAnisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = TRANSFER_TEXTURE_SIZE;
  canvas.height = TRANSFER_TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, TRANSFER_TEXTURE_SIZE, TRANSFER_TEXTURE_SIZE);
  ctx.strokeStyle = TRANSFER_LINE_COLOR;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([12, 8]);

  const toPx = ([x, y]) => [
    (0.5 + x / fabricW) * TRANSFER_TEXTURE_SIZE,
    (0.5 - y / fabricH) * TRANSFER_TEXTURE_SIZE
  ];

  transferPaths.forEach(path => {
    if (!path || !Array.isArray(path.points) || path.points.length < 2) {
      return;
    }

    ctx.beginPath();
    const [x0, y0] = toPx(path.points[0]);
    ctx.moveTo(x0, y0);

    for (let i = 1; i < path.points.length; i++) {
      const [px, py] = toPx(path.points[i]);
      ctx.lineTo(px, py);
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
