/**
 * Layer 2 (Three.js): Reusable 3D StitchStage engine shared by the Display Viewer
 * and the Direction B Interactive Embroidery Tutorial.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  BuildMode,
  CAMERA_FOV_DEG,
  CAMERA_LERP_SPEED,
  CERTAINTY_META,
  CLOTH_HIDE_OPACITY_EPSILON,
  CLOTH_PICK_MIN_OPACITY,
  CLOTH_SHADOW_MIN_OPACITY,
  CameraFollowMode,
  CameraMotion,
  CameraView,
  ClothPreset,
  ClothWeavePattern,
  DEFAULT_CLOTH_OPACITY,
  DEFAULT_FABRIC_COLOR,
  DEFAULT_FABRIC_THICKNESS_MM,
  FOCUS_DIMMED_OPACITY,
  FabricFace,
  GUIDE_PATH_COLOR,
  GUIDE_PATH_OPACITY,
  GeometryDetail,
  HIGHLIGHT_COLOR,
  HIGHLIGHT_EMISSIVE,
  Handedness,
  HighlightState,
  KinematicsPhase,
  MACRO_CAMERA_MIN_SPAN_MM,
  MACRO_CAMERA_SPAN_FACTOR,
  MAX_CLOTH_OPACITY,
  MAX_PIXEL_RATIO,
  MIN_CLOTH_OPACITY,
  MIN_SEGMENT_LENGTH_MM,
  MULTI_STRAND_MAX_STITCHES,
  OverlayState,
  POINTER_CLICK_THRESHOLD_PX,
  PlungeMode,
  RenderOrder,
  RenderStyle,
  SHADOW_MAP_SIZE,
  STAGE_BG_COLOR,
  StageMode,
  StitchGeometryKind,
  SyncMode,
  THREAD_TILE_LENGTH_MM,
  THREAD_TWIST_PITCH_MM,
  TRANSLUCENT_FABRIC_OPACITY,
  TUTORIAL_ACTIVE_MAX_TUBULAR_SEGMENTS,
  TUTORIAL_ACTIVE_RADIAL_SEGMENTS,
  ThreadMaterial,
  UvScaleMode
} from '../constants.js';
import { flattenStitchGraph } from '../formats/graph.js';
import {
  computeLessonSettledCurves,
  evaluateStitchKinematics
} from '../kinematics/stitch-kinematics.js';
import {
  applyThreadMaterialStyle,
  createThreadMaterial,
  createTransferOverlayTexture,
  getClothTextureSet,
  getHoleBadgeTexture
} from '../materials/material-library.js';
import {
  composeArchedSegmentMatrix,
  createArchedStitchGeometry,
  createMultiStrandThreadGeometry,
  resolveStrandBundleCount
} from '../materials/thread-geometry.js';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const SHARED_ARCHED_FRONT_GEO = createArchedStitchGeometry(GeometryDetail.MOBILE_LOD);
const SHARED_ARCHED_BACK_GEO = createArchedStitchGeometry(GeometryDetail.MOBILE_LOD);

const tmpMatrix = new THREE.Matrix4();
const tmpPoint = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const tmpColor = new THREE.Color();

const toWorldVec = (x, y, h) => new THREE.Vector3(x, h, -y);

function hashSeed(index) {
  const x = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function setMaterialOpacity(material, opacity) {
  material.opacity = opacity;
  material.transparent = opacity < 1;
  material.depthWrite = opacity >= 1;
}

// Precompute full-step bounds while count === max instances so raycasting stays accurate,
// then reset count to 0 and disable frustum culling because dynamic count grows at runtime.
function finalizeInstancedStitchMesh(mesh) {
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = RenderOrder.COMPLETED_THREADS;
}

function lowerBound(sortedArray, target) {
  let lo = 0;
  let hi = sortedArray.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedArray[mid] < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function buildSeatedStitchPoints(stitch, flatIndex, totalStitches, radius) {
  if (stitch.front.length === 2) {
    const layerLift = radius * 0.65 + (0.28 * flatIndex) / Math.max(1, totalStitches);
    const [p0, p1] = stitch.front;
    return [
      [p0[0], p0[1], layerLift],
      [p1[0], p1[1], layerLift]
    ];
  }
  return stitch.front;
}

export class StitchStage {
  constructor({ containerEl, stageMode, onStitchSelect, onCameraManualControl }) {
    this.containerEl = containerEl;
    this.stageMode = stageMode || StageMode.DISPLAY;
    this.onStitchSelect = onStitchSelect || null;
    this.onCameraManualControl = onCameraManualControl || null;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.containerEl.prepend(this.renderer.domElement);

    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(STAGE_BG_COLOR);

    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.5, 2000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

    this.cameraAnimation = null;
    this.cameraFollowMode = CameraFollowMode.FREE;
    this.macroTarget = new THREE.Vector3();
    this.macroPosition = new THREE.Vector3();
    this.hasMacroTarget = false;

    this.controls.addEventListener('start', () => {
      this.cameraAnimation = null;
      if (this.cameraFollowMode === CameraFollowMode.AUTO_MACRO) {
        this.cameraFollowMode = CameraFollowMode.FREE;
        if (this.onCameraManualControl) {
          this.onCameraManualControl();
        }
      }
    });

    this.initEnvironment();
    this.initLights();
    this.needleMesh = this.createNeedleMesh();
    this.initTutorialDynamicObjects();

    this.data = null;
    this.flatStitches = [];
    this.stepStartIndices = [];
    this.stepGroups = [];
    this.sceneGroup = null;
    this.fabricMesh = null;
    this.transferOverlayMesh = null;
    this.guideGroup = null;
    this.cameraPresets = {};
    this.lastBounds = null;
    this.progress = 0;
    this.lastAppliedProgress = -1;
    this.partialStitch = null;
    this.hiddenActiveStitch = null;
    this.selectedItem = null;
    this.tutorialPhysicsByIdx = null;

    this.visualOptions = {
      focusCurrentStep: true,
      colorByCertainty: false,
      clothPreset: ClothPreset.DESIGN_DEFAULT,
      clothOpacity: DEFAULT_CLOTH_OPACITY,
      showBackTravels: true,
      renderStyle: RenderStyle.CLARITY,
      transferVisibility: OverlayState.VISIBLE,
      holeMarkerVisibility: OverlayState.VISIBLE,
      handedness: Handedness.RIGHT
    };

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.activePointers = new Set();
    this.pointerDownCoords = null;
    this.wasMultiTouchGesture = false;
    this.bindPointerEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.containerEl);
    this.handleResize();

    this.rafId = 0;
    this.lastFrameTime = performance.now();
  }

  initEnvironment() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, '#b9b4aa');
    grad.addColorStop(0.55, '#4a4844');
    grad.addColorStop(1, '#1a1a1a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(40, 20, 60, 18);
    ctx.fillRect(170, 30, 40, 12);

    const envTex = new THREE.CanvasTexture(canvas);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromEquirectangular(envTex).texture;
    pmrem.dispose();
    envTex.dispose();
  }

  initLights() {
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x3a3a3a, 0.75);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e6, 2.3);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    this.keyLight.shadow.bias = -0.00035;
    this.scene.add(this.keyLight, this.keyLight.target);

    this.undersideLight = new THREE.DirectionalLight(0xffffff, 1.15);
    this.scene.add(this.undersideLight);
  }

  createNeedleMesh() {
    const group = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.95,
      roughness: 0.2
    });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 14, 12), steel);
    shaft.position.y = 7.6;

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.2, 12), steel);
    tip.rotation.x = Math.PI;
    tip.position.y = 0.6;

    const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 8, 14), steel);
    eyeRing.position.y = 14.5;

    shaft.castShadow = true;
    tip.castShadow = true;
    group.add(shaft, tip, eyeRing);
    group.visible = false;
    this.scene.add(group);
    return group;
  }

  initTutorialDynamicObjects() {
    this.activeThreadGroup = new THREE.Group();
    this.activeThreadMaterial = createThreadMaterial(
      ThreadMaterial.COTTON,
      RenderStyle.CLARITY,
      UvScaleMode.BAKED_MM,
      this.maxAnisotropy
    );
    this.activeThreadMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.activeThreadMaterial);
    this.activeThreadMesh.castShadow = true;
    this.activeThreadMesh.frustumCulled = false;
    this.activeThreadMesh.renderOrder = RenderOrder.ACTIVE_THREAD;
    this.activeThreadMesh.visible = false;
    this.activeThreadGroup.add(this.activeThreadMesh);

    this.holeMarkerGroup = new THREE.Group();
    this.holeSprites = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.SpriteMaterial({ depthTest: false, transparent: true });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = RenderOrder.HOLE_MARKERS;
      sprite.visible = false;
      this.holeSprites.push(sprite);
      this.holeMarkerGroup.add(sprite);
    }

    this.scene.add(this.activeThreadGroup, this.holeMarkerGroup);
  }

  bindPointerEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', e => {
      this.activePointers.add(e.pointerId);
      if (this.activePointers.size > 1) {
        this.wasMultiTouchGesture = true;
        this.pointerDownCoords = null;
        return;
      }
      this.wasMultiTouchGesture = false;
      this.pointerDownCoords = [e.clientX, e.clientY];
    });

    dom.addEventListener('pointerup', e => {
      this.activePointers.delete(e.pointerId);
      if (this.wasMultiTouchGesture || !this.pointerDownCoords) {
        if (this.activePointers.size === 0) {
          this.wasMultiTouchGesture = false;
        }
        this.pointerDownCoords = null;
        return;
      }

      const moved = Math.hypot(e.clientX - this.pointerDownCoords[0], e.clientY - this.pointerDownCoords[1]);
      this.pointerDownCoords = null;
      if (moved <= POINTER_CLICK_THRESHOLD_PX) {
        this.pickStitchAtClientPoint(e.clientX, e.clientY);
      }
    });

    dom.addEventListener('pointercancel', e => {
      this.activePointers.delete(e.pointerId);
      this.pointerDownCoords = null;
      if (this.activePointers.size === 0) {
        this.wasMultiTouchGesture = false;
      }
    });
  }

  handleResize() {
    const width = this.containerEl.clientWidth;
    const height = this.containerEl.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  disposeMaterialAndOwnedTextures(material) {
    const textureProps = ['map', 'normalMap', 'roughnessMap', 'bumpMap'];
    for (const prop of textureProps) {
      const tex = material[prop];
      if (tex && (!tex.userData || !tex.userData.sharedCache)) {
        tex.dispose();
      }
    }
    material.dispose();
  }

  disposeCurrentSceneGroup() {
    if (!this.sceneGroup) {
      return;
    }

    this.sceneGroup.traverse(obj => {
      if (obj.geometry && obj.geometry !== SHARED_ARCHED_FRONT_GEO && obj.geometry !== SHARED_ARCHED_BACK_GEO) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        this.disposeMaterialAndOwnedTextures(obj.material);
      }
      if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
        obj.dispose();
      }
    });

    this.scene.remove(this.sceneGroup);
    this.sceneGroup = null;
    this.fabricMesh = null;
    this.transferOverlayMesh = null;
    this.guideGroup = null;
  }

  loadGraph(graph, buildMode = BuildMode.RESET_CAMERA) {
    this.disposeCurrentSceneGroup();

    this.data = graph;
    this.sceneGroup = new THREE.Group();
    this.scene.add(this.sceneGroup);

    const { flatStitches, stepStartIndices, bounds } = flattenStitchGraph(graph);
    this.flatStitches = flatStitches;
    this.stepStartIndices = stepStartIndices;
    this.lastBounds = bounds;
    this.stepGroups = [];
    this.partialStitch = null;
    this.hiddenActiveStitch = null;
    this.selectedItem = null;
    this.tutorialPhysicsByIdx =
      this.stageMode === StageMode.TUTORIAL && flatStitches.length <= MULTI_STRAND_MAX_STITCHES
        ? computeLessonSettledCurves(flatStitches, this.visualOptions.handedness)
        : null;

    const { fabricW, fabricH, xMin, xMax, yMin, yMax } = bounds;

    this.fabricMesh = new THREE.Mesh(
      new THREE.BoxGeometry(fabricW, DEFAULT_FABRIC_THICKNESS_MM, fabricH),
      new THREE.MeshPhysicalMaterial({
        transparent: true,
        sheenColor: new THREE.Color(0xffffff)
      })
    );
    this.fabricMesh.position.y = -DEFAULT_FABRIC_THICKNESS_MM * 0.5;
    this.fabricMesh.receiveShadow = true;
    this.fabricMesh.renderOrder = RenderOrder.FABRIC;
    this.sceneGroup.add(this.fabricMesh);
    this.applyFabricAppearance();

    if (Array.isArray(graph.transferPaths) && graph.transferPaths.length > 0) {
      const transferTex = createTransferOverlayTexture(graph.transferPaths, fabricW, fabricH, this.maxAnisotropy);
      this.transferOverlayMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(fabricW, fabricH),
        new THREE.MeshBasicMaterial({
          map: transferTex,
          transparent: true,
          depthWrite: false
        })
      );
      this.transferOverlayMesh.rotation.x = -Math.PI / 2;
      this.transferOverlayMesh.position.y = 0.02;
      this.transferOverlayMesh.renderOrder = RenderOrder.TRANSFER_OVERLAY;
      this.transferOverlayMesh.visible = this.visualOptions.transferVisibility === OverlayState.VISIBLE;
      this.sceneGroup.add(this.transferOverlayMesh);
    }

    if (this.stageMode === StageMode.TUTORIAL) {
      this.buildTutorialGuideLines(flatStitches);
      this.guideGroup.visible = this.visualOptions.renderStyle === RenderStyle.CLARITY;
    }

    const totalStitches = flatStitches.length;
    const useMultiStrandMeshes = totalStitches <= MULTI_STRAND_MAX_STITCHES;

    graph.steps.forEach((step, stepIndex) => {
      const stepGroup = {
        si: stepIndex,
        segmentsByCert: {},
        backItems: [],
        tubes: [],
        segmentMeshes: [],
        backMesh: null
      };
      this.stepGroups.push(stepGroup);

      let prevStitch = null;
      const startFlat = stepStartIndices[stepIndex];
      const endFlat = stepStartIndices[stepIndex + 1];

      for (let flatIndex = startFlat; flatIndex < endFlat; flatIndex++) {
        const item = flatStitches[flatIndex];
        const stitch = item.st;

        if (!useMultiStrandMeshes && stitch.front.length === 2) {
          const layerLift = item.r * 0.45 + (0.28 * flatIndex) / Math.max(1, totalStitches);
          const [ptA, ptB] = stitch.front;
          item.kind = StitchGeometryKind.SEGMENT;
          item.A = toWorldVec(ptA[0], ptA[1], layerLift);
          item.B = toWorldVec(ptB[0], ptB[1], layerLift);

          if (!stepGroup.segmentsByCert[item.cert]) {
            stepGroup.segmentsByCert[item.cert] = [];
          }
          stepGroup.segmentsByCert[item.cert].push(item);
        } else {
          item.kind = StitchGeometryKind.TUBE;
          const physicsEntry = this.tutorialPhysicsByIdx ? this.tutorialPhysicsByIdx[flatIndex] : null;
          const pts3D = physicsEntry && physicsEntry.settledPoints.length >= 2
            ? physicsEntry.settledPoints
            : buildSeatedStitchPoints(stitch, flatIndex, totalStitches, item.r);
          const strandCount = resolveStrandBundleCount(item.th);
          const radialSegs = useMultiStrandMeshes ? 6 : 5;
          const built = createMultiStrandThreadGeometry(pts3D, item.r, {
            strandCount,
            twistPitchMm: THREAD_TWIST_PITCH_MM,
            radialSegments: radialSegs,
            plungeMode: PlungeMode.PLUNGED
          });

          item.curve = built.curve;
          item.tubularSegments = built.tubularSegments;
          item.indicesPerSegment = built.indicesPerSegment;
          item.mesh = new THREE.Mesh(
            built.geometry,
            createThreadMaterial(
              item.th.material || ThreadMaterial.SILK,
              this.visualOptions.renderStyle,
              UvScaleMode.BAKED_MM,
              this.maxAnisotropy
            )
          );
          item.mesh.castShadow = true;
          item.mesh.receiveShadow = true;
          item.mesh.renderOrder = RenderOrder.COMPLETED_THREADS;
          item.mesh.userData.items = [item];
          this.sceneGroup.add(item.mesh);
          stepGroup.tubes.push(item);
        }

        if (prevStitch && !stitch.start && prevStitch.tk === item.tk) {
          const prevEnd = prevStitch.end;
          const nextStart = stitch.front[0];
          if (Math.hypot(prevEnd[0] - nextStart[0], prevEnd[1] - nextStart[1]) > MIN_SEGMENT_LENGTH_MM) {
            item.back = {
              A: toWorldVec(prevEnd[0], prevEnd[1], -0.32 - item.r * 0.35),
              B: toWorldVec(nextStart[0], nextStart[1], -0.32 - item.r * 0.35)
            };
            stepGroup.backItems.push(item);
          }
        }

        prevStitch = {
          end: stitch.front[stitch.front.length - 1],
          tk: item.tk
        };
      }

      for (const certKey in stepGroup.segmentsByCert) {
        const items = stepGroup.segmentsByCert[certKey];
        const stepMaterialType = (graph.threads[step.thread] || {}).material || ThreadMaterial.SILK;

        // Clone geometry shell so per-instance UV attributes belong strictly to this InstancedMesh.
        const geo = SHARED_ARCHED_FRONT_GEO.clone();
        const stitchLens = new Float32Array(items.length);
        const stitchSeeds = new Float32Array(items.length);

        const mesh = new THREE.InstancedMesh(
          geo,
          createThreadMaterial(
            stepMaterialType,
            this.visualOptions.renderStyle,
            UvScaleMode.PER_INSTANCE,
            this.maxAnisotropy
          ),
          items.length
        );

        items.forEach((item, instanceIdx) => {
          item.mesh = mesh;
          item.j = instanceIdx;
          const segLenMm = Math.max(0.1, item.A.distanceTo(item.B));
          stitchLens[instanceIdx] = segLenMm / THREAD_TILE_LENGTH_MM;
          stitchSeeds[instanceIdx] = hashSeed(item.idx);
          mesh.setMatrixAt(
            instanceIdx,
            composeArchedSegmentMatrix(item.A, item.B, item.r, FabricFace.FRONT, tmpMatrix)
          );
          mesh.setColorAt(instanceIdx, tmpColor.set('#ffffff'));
        });

        geo.setAttribute('aStitchLen', new THREE.InstancedBufferAttribute(stitchLens, 1));
        geo.setAttribute('aStitchSeed', new THREE.InstancedBufferAttribute(stitchSeeds, 1));

        mesh.castShadow = true;
        finalizeInstancedStitchMesh(mesh);
        mesh.userData.items = items;
        mesh.userData.materialType = stepMaterialType;
        this.sceneGroup.add(mesh);
        stepGroup.segmentMeshes.push({
          mesh,
          cert: certKey,
          idxs: Int32Array.from(items, item => item.idx)
        });
      }

      if (stepGroup.backItems.length > 0) {
        const stepMaterialType = (graph.threads[step.thread] || {}).material || ThreadMaterial.COTTON;
        const backGeo = SHARED_ARCHED_BACK_GEO.clone();
        const backLens = new Float32Array(stepGroup.backItems.length);
        const backSeeds = new Float32Array(stepGroup.backItems.length);

        const backMesh = new THREE.InstancedMesh(
          backGeo,
          createThreadMaterial(
            stepMaterialType,
            this.visualOptions.renderStyle,
            UvScaleMode.PER_INSTANCE,
            this.maxAnisotropy
          ),
          stepGroup.backItems.length
        );

        stepGroup.backItems.forEach((item, instanceIdx) => {
          const segLenMm = Math.max(0.1, item.back.A.distanceTo(item.back.B));
          backLens[instanceIdx] = segLenMm / THREAD_TILE_LENGTH_MM;
          backSeeds[instanceIdx] = hashSeed(item.idx + 17);
          backMesh.setMatrixAt(
            instanceIdx,
            composeArchedSegmentMatrix(item.back.A, item.back.B, item.r * 0.85, FabricFace.BACK, tmpMatrix)
          );
          backMesh.setColorAt(instanceIdx, tmpColor.set('#ffffff'));
        });

        backGeo.setAttribute('aStitchLen', new THREE.InstancedBufferAttribute(backLens, 1));
        backGeo.setAttribute('aStitchSeed', new THREE.InstancedBufferAttribute(backSeeds, 1));

        backMesh.castShadow = true;
        finalizeInstancedStitchMesh(backMesh);
        backMesh.userData.items = stepGroup.backItems;
        backMesh.userData.back = true;
        backMesh.userData.materialType = stepMaterialType;
        this.sceneGroup.add(backMesh);
        stepGroup.backMesh = {
          mesh: backMesh,
          idxs: Int32Array.from(stepGroup.backItems, item => item.idx)
        };
      }
    });

    if (buildMode === BuildMode.RESET_CAMERA) {
      this.resetCameraForBounds(fabricW, fabricH, xMin, xMax, yMin, yMax);
      this.progress = 0;
    } else {
      this.updateShadowFrustum(fabricW, fabricH, xMin, xMax, yMin, yMax);
    }

    this.progress = Math.min(this.progress, this.flatStitches.length);
    this.paintScene();
    this.lastAppliedProgress = -1;
    this.setProgress(this.progress, SyncMode.FORCE);
  }

  buildTutorialGuideLines(flatStitches) {
    this.guideGroup = new THREE.Group();
    const guideMat = new THREE.LineBasicMaterial({
      color: GUIDE_PATH_COLOR,
      transparent: true,
      opacity: GUIDE_PATH_OPACITY,
      depthWrite: false
    });

    let segCount = 0;
    for (const item of flatStitches) {
      if (item.st.front.length >= 2) {
        segCount += item.st.front.length - 1;
      }
    }

    if (segCount === 0) {
      this.sceneGroup.add(this.guideGroup);
      return;
    }

    // Batch all guide polylines into one draw call so dense museum lessons render smoothly.
    const positions = new Float32Array(segCount * 6);
    let cursor = 0;
    for (const item of flatStitches) {
      const pts = item.st.front;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        positions[cursor++] = a[0];
        positions[cursor++] = 0.05;
        positions[cursor++] = -a[1];
        positions[cursor++] = b[0];
        positions[cursor++] = 0.05;
        positions[cursor++] = -b[1];
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const lines = new THREE.LineSegments(geo, guideMat);
    lines.renderOrder = RenderOrder.GUIDE_LINES;
    this.guideGroup.add(lines);
    this.sceneGroup.add(this.guideGroup);
  }

  updateShadowFrustum(fabricW, fabricH, xMin, xMax, yMin, yMax) {
    const hasBounds = xMin < xMax && yMin < yMax;
    const isSmallMotif = this.flatStitches.length <= MULTI_STRAND_MAX_STITCHES && hasBounds;
    const span = isSmallMotif
      ? Math.max(24, xMax - xMin + 12, yMax - yMin + 12)
      : Math.max(fabricW, fabricH) * 1.1;
    const cx = isSmallMotif ? (xMin + xMax) * 0.5 : 0;
    const cy = isSmallMotif ? (yMin + yMax) * 0.5 : 0;

    this.keyLight.position.set(cx - span * 0.55, span * 0.95, cy * -1 + span * 0.45);
    this.keyLight.target.position.set(cx, 0, -cy);
    Object.assign(this.keyLight.shadow.camera, {
      left: -span * 0.6,
      right: span * 0.6,
      top: span * 0.6,
      bottom: -span * 0.6,
      near: 1,
      far: span * 3.5
    });
    this.keyLight.shadow.camera.updateProjectionMatrix();
  }

  resetCameraForBounds(fabricW, fabricH, xMin, xMax, yMin, yMax) {
    const size = Math.max(fabricW, fabricH);
    const centerX = xMin < xMax ? (xMin + xMax) / 2 : 0;
    const centerY = xMin < xMax ? (yMin + yMax) / 2 : 0;

    this.controls.target.set(centerX, 0, -centerY);
    this.cameraPresets = {
      [CameraView.FRONT]: [0, size * 1.02, size * 0.8],
      [CameraView.BACK]: [0, -size * 1.02, size * 0.8],
      [CameraView.TOP]: [0, size * 2, 0.01]
    };

    this.camera.position
      .set(centerX, 0, -centerY)
      .add(new THREE.Vector3(...this.cameraPresets[CameraView.FRONT]));
    this.camera.near = size / 300;
    this.camera.far = size * 30;
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = size * 5;

    this.updateShadowFrustum(fabricW, fabricH, xMin, xMax, yMin, yMax);
    this.undersideLight.position.set(size * 0.3, -size * 0.9, -size * 0.2);
    this.needleMesh.scale.setScalar(
      this.stageMode === StageMode.TUTORIAL ? 0.85 : Math.max(1, size / 90)
    );
  }

  setCameraPreset(cameraView, motionMode = CameraMotion.SMOOTH) {
    if (cameraView === CameraView.RESET) {
      if (!this.lastBounds) return;
      this.cameraAnimation = null;
      this.cameraFollowMode = CameraFollowMode.FREE;
      const { fabricW, fabricH, xMin, xMax, yMin, yMax } = this.lastBounds;
      this.resetCameraForBounds(fabricW, fabricH, xMin, xMax, yMin, yMax);
      return;
    }

    if (cameraView === CameraView.MACRO_ACTIVE) {
      this.cameraFollowMode = CameraFollowMode.AUTO_MACRO;
      this.updateMacroGoalForActiveStitch();
      return;
    }

    this.cameraFollowMode = CameraFollowMode.FREE;
    const presetOffset = this.cameraPresets[cameraView];
    if (!presetOffset) {
      return;
    }

    const targetPos = new THREE.Vector3(...presetOffset).add(this.controls.target);
    if (motionMode === CameraMotion.INSTANT) {
      this.cameraAnimation = null;
      this.camera.position.copy(targetPos);
      return;
    }

    this.cameraAnimation = {
      from: this.camera.position.clone(),
      to: targetPos,
      t: 0
    };
  }

  setCameraFollowMode(followMode) {
    this.cameraFollowMode = followMode;
    if (followMode === CameraFollowMode.AUTO_MACRO) {
      this.updateMacroGoalForActiveStitch();
    }
  }

  updateMacroGoalForActiveStitch() {
    if (this.flatStitches.length === 0) {
      return;
    }

    const idx = Math.max(0, Math.min(this.flatStitches.length - 1, Math.floor(this.progress)));
    const item = this.flatStitches[idx];
    if (!item) {
      return;
    }

    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    item.st.front.forEach(([px, py]) => {
      xMin = Math.min(xMin, px);
      xMax = Math.max(xMax, px);
      yMin = Math.min(yMin, py);
      yMax = Math.max(yMax, py);
    });

    const cx = (xMin + xMax) * 0.5;
    const cy = (yMin + yMax) * 0.5;
    const span = Math.max(MACRO_CAMERA_MIN_SPAN_MM, Math.hypot(xMax - xMin, yMax - yMin) * MACRO_CAMERA_SPAN_FACTOR);

    this.macroTarget.set(cx, 0.8, -cy);
    this.macroPosition.set(cx + span * 0.15, span * 0.95, -cy + span * 0.82);
    this.hasMacroTarget = true;
  }

  applyFabricAppearance() {
    if (!this.fabricMesh || !this.lastBounds) {
      return;
    }

    const { fabricW, fabricH } = this.lastBounds;
    const opacity = Math.max(
      MIN_CLOTH_OPACITY,
      Math.min(MAX_CLOTH_OPACITY, this.visualOptions.clothOpacity)
    );
    const fallbackColor = (this.data && this.data.fabric && this.data.fabric.color) || DEFAULT_FABRIC_COLOR;
    const { map, normalMap, spec } = getClothTextureSet(
      this.visualOptions.clothPreset,
      fallbackColor,
      this.maxAnisotropy
    );

    map.repeat.set(fabricW / spec.repeatMm, fabricH / spec.repeatMm);
    normalMap.repeat.set(fabricW / spec.repeatMm, fabricH / spec.repeatMm);

    const mat = this.fabricMesh.material;
    if (mat.map !== map || mat.normalMap !== normalMap) {
      mat.map = map;
      mat.normalMap = normalMap;
      mat.needsUpdate = true;
    }

    mat.normalScale.set(spec.normalScale, spec.normalScale);
    mat.roughness = spec.roughness;
    mat.envMapIntensity = spec.envMapIntensity;
    if ('sheen' in mat) {
      mat.sheen = spec.sheen;
      mat.sheenRoughness = spec.sheenRoughness;
      mat.sheenColor.set(spec.sheenColor);
    }

    const isOrganza = spec.weave === ClothWeavePattern.ORGANZA;
    const needsTransparent = opacity < 0.999 || isOrganza;
    mat.opacity = opacity;
    mat.transparent = needsTransparent;
    mat.depthWrite = !needsTransparent;

    this.fabricMesh.visible = opacity > CLOTH_HIDE_OPACITY_EPSILON;
    this.fabricMesh.receiveShadow = opacity >= CLOTH_SHADOW_MIN_OPACITY;

    if (this.transferOverlayMesh) {
      this.transferOverlayMesh.material.opacity = opacity > CLOTH_HIDE_OPACITY_EPSILON
        ? Math.max(0.28, opacity)
        : 0;
    }
  }

  setVisualOptions(partialOptions) {
    const normalized = { ...partialOptions };
    if ('translucentGround' in normalized) {
      normalized.clothOpacity = normalized.translucentGround
        ? TRANSLUCENT_FABRIC_OPACITY
        : DEFAULT_CLOTH_OPACITY;
      delete normalized.translucentGround;
    }

    Object.assign(this.visualOptions, normalized);

    if (this.transferOverlayMesh) {
      this.transferOverlayMesh.visible = this.visualOptions.transferVisibility === OverlayState.VISIBLE;
    }
    if (this.guideGroup) {
      this.guideGroup.visible = this.visualOptions.renderStyle === RenderStyle.CLARITY;
    }

    this.applyFabricAppearance();

    // Avoid rebuilding thousands of stitch instances when only cloth or overlay options changed.
    const needsThreadRepaint =
      'focusCurrentStep' in normalized ||
      'colorByCertainty' in normalized ||
      'showBackTravels' in normalized ||
      'renderStyle' in normalized ||
      'handedness' in normalized;

    if (needsThreadRepaint) {
      this.paintScene();
      this.setProgress(this.progress, SyncMode.FORCE);
    }
  }

  resolveItemColor(item) {
    return this.visualOptions.colorByCertainty
      ? CERTAINTY_META[item.cert].color
      : item.th.color;
  }

  paintSingleItem(item, highlightState) {
    const isHighlighted = highlightState === HighlightState.HIGHLIGHTED;
    const color = isHighlighted ? HIGHLIGHT_COLOR : this.resolveItemColor(item);

    if (item.kind === StitchGeometryKind.SEGMENT) {
      item.mesh.setColorAt(item.j, tmpColor.set(color));
      item.mesh.instanceColor.needsUpdate = true;
      return;
    }

    item.mesh.material.color.set(color);
    item.mesh.material.emissive.setHex(isHighlighted ? HIGHLIGHT_EMISSIVE : 0x000000);
  }

  highlightStitch(item, highlightState) {
    if (this.selectedItem) {
      this.paintSingleItem(this.selectedItem, HighlightState.NORMAL);
    }
    this.selectedItem = highlightState === HighlightState.HIGHLIGHTED ? (item || null) : null;
    if (this.selectedItem) {
      this.paintSingleItem(this.selectedItem, HighlightState.HIGHLIGHTED);
    }
  }

  paintScene() {
    const style = this.visualOptions.renderStyle;

    for (const stepGroup of this.stepGroups) {
      for (const segGroup of stepGroup.segmentMeshes) {
        const mesh = segGroup.mesh;
        const materialType = this.visualOptions.colorByCertainty
          ? ThreadMaterial.COTTON
          : (mesh.userData.materialType || ThreadMaterial.SILK);

        applyThreadMaterialStyle(mesh.material, materialType, style, null, this.maxAnisotropy);

        mesh.userData.items.forEach((item, j) => {
          tmpColor.set(this.resolveItemColor(item));
          if (this.stageMode === StageMode.TUTORIAL && style === RenderStyle.CLARITY) {
            tmpColor.multiplyScalar(0.95);
          }
          mesh.setColorAt(j, tmpColor);
        });
        mesh.instanceColor.needsUpdate = true;
      }

      if (stepGroup.backMesh) {
        const backMesh = stepGroup.backMesh.mesh;
        const backMatType = this.visualOptions.colorByCertainty
          ? ThreadMaterial.COTTON
          : (backMesh.userData.materialType || ThreadMaterial.COTTON);
        applyThreadMaterialStyle(backMesh.material, backMatType, style, null, this.maxAnisotropy);

        backMesh.userData.items.forEach((item, j) => {
          backMesh.setColorAt(j, tmpColor.set(this.resolveItemColor(item)).multiplyScalar(0.7));
        });
        backMesh.instanceColor.needsUpdate = true;
      }

      for (const item of stepGroup.tubes) {
        const materialType = this.visualOptions.colorByCertainty
          ? ThreadMaterial.COTTON
          : (item.th.material || ThreadMaterial.SILK);
        applyThreadMaterialStyle(
          item.mesh.material,
          materialType,
          style,
          this.resolveItemColor(item),
          this.maxAnisotropy
        );
      }
    }

    if (this.selectedItem) {
      this.paintSingleItem(this.selectedItem, HighlightState.HIGHLIGHTED);
    }

    this.applyFabricAppearance();

    this.lastAppliedProgress = -1;
  }

  stepIndexOfStitch(flatIndex) {
    const starts = this.stepStartIndices;
    for (let s = 0; s < starts.length - 1; s++) {
      if (flatIndex < starts[s + 1]) {
        return s;
      }
    }
    return Math.max(0, starts.length - 2);
  }

  restorePreviousActiveStitchVisuals() {
    if (this.partialStitch && this.partialStitch.kind === StitchGeometryKind.SEGMENT) {
      const prev = this.partialStitch;
      prev.mesh.setMatrixAt(
        prev.j,
        composeArchedSegmentMatrix(prev.A, prev.B, prev.r, FabricFace.FRONT, tmpMatrix)
      );
      prev.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.hiddenActiveStitch) {
      if (this.hiddenActiveStitch.kind === StitchGeometryKind.SEGMENT) {
        const h = this.hiddenActiveStitch;
        h.mesh.setMatrixAt(
          h.j,
          composeArchedSegmentMatrix(h.A, h.B, h.r, FabricFace.FRONT, tmpMatrix)
        );
        h.mesh.instanceMatrix.needsUpdate = true;
      }
      this.hiddenActiveStitch = null;
    }
  }

  hideTutorialDynamicOverlays() {
    this.activeThreadMesh.visible = false;
    this.holeSprites.forEach(sprite => {
      sprite.visible = false;
    });
  }

  renderTutorialKinematics(currentItem, frac) {
    const physicsEntry = this.tutorialPhysicsByIdx ? this.tutorialPhysicsByIdx[currentItem.idx] : null;
    const snapshot = evaluateStitchKinematics(
      currentItem,
      frac,
      this.visualOptions.handedness,
      physicsEntry ? physicsEntry.context : null
    );

    if (currentItem.kind === StitchGeometryKind.SEGMENT) {
      tmpMatrix.makeScale(0, 0, 0);
      currentItem.mesh.setMatrixAt(currentItem.j, tmpMatrix);
      currentItem.mesh.instanceMatrix.needsUpdate = true;
      this.hiddenActiveStitch = currentItem;
    } else {
      currentItem.mesh.visible = false;
    }

    if (snapshot.activeThreadPoints.length >= 2) {
      const strandCount = resolveStrandBundleCount(currentItem.th);
      const isCinch = snapshot.phase === KinematicsPhase.CINCH;
      const built = createMultiStrandThreadGeometry(
        snapshot.activeThreadPoints,
        currentItem.r * (isCinch ? 1.0 : 1.06),
        {
          strandCount,
          twistPitchMm: THREAD_TWIST_PITCH_MM,
          tubularSegments: Math.max(
            14,
            Math.min(TUTORIAL_ACTIVE_MAX_TUBULAR_SEGMENTS, snapshot.activeThreadPoints.length * 3)
          ),
          radialSegments: TUTORIAL_ACTIVE_RADIAL_SEGMENTS,
          plungeMode: isCinch ? PlungeMode.PLUNGED : PlungeMode.FREE
        }
      );

      this.activeThreadMesh.geometry.dispose();
      this.activeThreadMesh.geometry = built.geometry;
      applyThreadMaterialStyle(
        this.activeThreadMaterial,
        currentItem.th.material || ThreadMaterial.COTTON,
        this.visualOptions.renderStyle,
        currentItem.th.color,
        this.maxAnisotropy
      );
      this.activeThreadMesh.visible = true;
    } else {
      this.activeThreadMesh.visible = false;
    }

    if (snapshot.needle && snapshot.needle.visible) {
      const tip = toWorldVec(...snapshot.needle.tip);
      const axis = toWorldVec(...snapshot.needle.axis).normalize();
      this.needleMesh.position.copy(tip);
      this.needleMesh.quaternion.setFromUnitVectors(Y_AXIS, axis);
      this.needleMesh.visible = true;
    } else {
      this.needleMesh.visible = false;
    }

    const showHoles = this.visualOptions.holeMarkerVisibility === OverlayState.VISIBLE;
    const isCinchPhase = snapshot.phase === KinematicsPhase.CINCH;
    const holeDist = snapshot.holes.length >= 2
      ? Math.hypot(
        snapshot.holes[1].point[0] - snapshot.holes[0].point[0],
        snapshot.holes[1].point[1] - snapshot.holes[0].point[1]
      )
      : Infinity;
    const tightPairNudge = holeDist < 2.2;

    let nudgeDx = 0;
    let nudgeDy = 0;
    if (tightPairNudge) {
      if (holeDist > 1e-4) {
        nudgeDx = ((snapshot.holes[1].point[0] - snapshot.holes[0].point[0]) / holeDist) * 0.32;
        nudgeDy = ((snapshot.holes[1].point[1] - snapshot.holes[0].point[1]) / holeDist) * 0.32;
      } else {
        nudgeDx = 0.32;
      }
    }

    this.holeSprites.forEach((sprite, idx) => {
      const hole = snapshot.holes[idx];
      if (!showHoles || !hole) {
        sprite.visible = false;
        return;
      }

      const activeKey = hole.isActive ? 'active' : 'idle';
      const tex = getHoleBadgeTexture(hole.label, hole.kind, activeKey);
      if (sprite.material.map !== tex) {
        sprite.material.map = tex;
        sprite.material.needsUpdate = true;
      }

      // Shrink idle badges during CINCH and keep vertical height low so camera parallax stays centered on holes.
      const baseScale = hole.isActive ? 2.0 : (isCinchPhase ? 1.15 : 1.65);
      const scale = tightPairNudge ? baseScale * 0.72 : baseScale;
      sprite.material.opacity = isCinchPhase && !hole.isActive ? 0.65 : 1;
      sprite.scale.set(scale, scale, 1);

      let hx = hole.point[0];
      let hy = hole.point[1];
      if (tightPairNudge) {
        const offsetSign = idx === 0 ? -1 : 1;
        hx += offsetSign * nudgeDx;
        hy += offsetSign * nudgeDy;
      }
      sprite.position.copy(toWorldVec(hx, hy, hole.isActive ? 0.95 : 0.58));
      sprite.visible = true;
    });

    return snapshot;
  }

  setProgress(progressValue, syncMode = SyncMode.IF_CHANGED) {
    this.progress = Math.max(0, Math.min(this.flatStitches.length, progressValue));
    if (syncMode === SyncMode.IF_CHANGED && this.progress === this.lastAppliedProgress) {
      return null;
    }

    this.lastAppliedProgress = this.progress;
    const total = this.flatStitches.length;
    const floorProgress = Math.floor(this.progress);
    const frac = this.progress - floorProgress;
    const currentItem = floorProgress < total && frac > 0 ? this.flatStitches[floorProgress] : null;
    const currentStep = this.stepIndexOfStitch(Math.max(0, Math.min(total - 1, floorProgress)));

    this.restorePreviousActiveStitchVisuals();

    for (const stepGroup of this.stepGroups) {
      const stepOpacity = this.visualOptions.focusCurrentStep && stepGroup.si !== currentStep
        ? FOCUS_DIMMED_OPACITY
        : 1;

      for (const segGroup of stepGroup.segmentMeshes) {
        segGroup.mesh.count = lowerBound(segGroup.idxs, this.progress);
        setMaterialOpacity(segGroup.mesh.material, CERTAINTY_META[segGroup.cert].opacity * stepOpacity);
      }

      if (stepGroup.backMesh) {
        stepGroup.backMesh.mesh.count = lowerBound(stepGroup.backMesh.idxs, this.progress);
        stepGroup.backMesh.mesh.visible = this.visualOptions.showBackTravels;
        setMaterialOpacity(stepGroup.backMesh.mesh.material, stepOpacity);
      }

      for (const item of stepGroup.tubes) {
        const fill = this.progress >= item.idx + 1
          ? 1
          : this.progress > item.idx
            ? this.progress - item.idx
            : 0;
        item.mesh.visible = fill > 0;
        item.mesh.geometry.setDrawRange(
          0,
          fill >= 1 ? Infinity : Math.floor(fill * item.tubularSegments) * item.indicesPerSegment
        );
        setMaterialOpacity(item.mesh.material, CERTAINTY_META[item.cert].opacity * stepOpacity);
      }
    }

    this.partialStitch = currentItem;

    if (!currentItem) {
      this.needleMesh.visible = false;
      this.hideTutorialDynamicOverlays();
      return { currentStep, activeStitchIndex: floorProgress, kinematics: null };
    }

    if (this.stageMode === StageMode.TUTORIAL) {
      const kinematics = this.renderTutorialKinematics(currentItem, frac);
      if (this.cameraFollowMode === CameraFollowMode.AUTO_MACRO) {
        this.updateMacroGoalForActiveStitch();
      }
      return { currentStep, activeStitchIndex: floorProgress, kinematics };
    }

    this.hideTutorialDynamicOverlays();

    let needlePos;
    let tangent;
    if (currentItem.kind === StitchGeometryKind.SEGMENT) {
      tmpPoint.lerpVectors(currentItem.A, currentItem.B, frac);
      currentItem.mesh.setMatrixAt(
        currentItem.j,
        composeArchedSegmentMatrix(currentItem.A, tmpPoint, currentItem.r, FabricFace.FRONT, tmpMatrix)
      );
      currentItem.mesh.instanceMatrix.needsUpdate = true;
      needlePos = tmpPoint.clone();
      tangent = tmpDir.subVectors(currentItem.B, currentItem.A).normalize().clone();
    } else {
      const clampedT = Math.min(0.999, frac);
      needlePos = currentItem.curve.getPointAt(clampedT);
      tangent = currentItem.curve.getTangentAt(clampedT);
    }

    this.needleMesh.position.copy(needlePos);
    this.needleMesh.quaternion.setFromUnitVectors(
      Y_AXIS,
      tangent.negate().multiplyScalar(0.6).add(Y_AXIS).normalize()
    );
    this.needleMesh.visible = true;

    return { currentStep, activeStitchIndex: floorProgress, kinematics: null };
  }

  pickStitchAtClientPoint(clientX, clientY) {
    if (!this.sceneGroup || !this.onStitchSelect) {
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const pickables = [];
    this.sceneGroup.traverse(obj => {
      if (obj.userData.items && obj.visible && (!obj.isInstancedMesh || obj.count > 0)) {
        pickables.push(obj);
      }
    });

    if (this.fabricMesh && this.fabricMesh.visible && this.visualOptions.clothOpacity >= CLOTH_PICK_MIN_OPACITY) {
      pickables.push(this.fabricMesh);
    }

    const hits = this.raycaster.intersectObjects(pickables);
    if (hits.length === 0 || hits[0].object === this.fabricMesh) {
      this.onStitchSelect(null);
      return;
    }

    const hit = hits[0];
    const items = hit.object.userData.items;
    const itemIndex = hit.instanceId != null ? hit.instanceId : 0;
    this.onStitchSelect(items[itemIndex] || null);
  }

  startLoop(onTick) {
    this.lastFrameTime = performance.now();

    const loop = now => {
      const dt = Math.min(0.1, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;

      if (onTick) {
        onTick(dt);
      }

      if (this.cameraAnimation) {
        this.cameraAnimation.t = Math.min(1, this.cameraAnimation.t + dt * 1.6);
        const easeOutCubic = 1 - Math.pow(1 - this.cameraAnimation.t, 3);
        this.camera.position.lerpVectors(
          this.cameraAnimation.from,
          this.cameraAnimation.to,
          easeOutCubic
        );
        if (this.cameraAnimation.t >= 1) {
          this.cameraAnimation = null;
        }
      } else if (this.cameraFollowMode === CameraFollowMode.AUTO_MACRO && this.hasMacroTarget) {
        const blend = 1 - Math.exp(-CAMERA_LERP_SPEED * dt);
        this.controls.target.lerp(this.macroTarget, blend);
        this.camera.position.lerp(this.macroPosition, blend);
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
  }

  dispose() {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.disposeCurrentSceneGroup();
    this.activeThreadMesh.geometry.dispose();
    this.disposeMaterialAndOwnedTextures(this.activeThreadMaterial);
    this.renderer.dispose();
  }
}
