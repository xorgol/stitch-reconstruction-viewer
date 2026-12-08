import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  BUNDLED_ATTRIBUTION,
  CLOTH_CATALOG,
  CLOTH_PRESET_ORDER,
  ClothPreset,
  ClothWeavePattern,
  FabricFace,
  GeometryDetail,
  Handedness,
  InterlaceMode,
  KINEMATICS_PLUNGE_END,
  KinematicsPhase,
  MULTI_STRAND_MAX_STITCHES,
  ObstacleKind,
  PlungeMode,
  ReadingMode,
  RenderOrder,
  StitchTechnique,
  ThreadMaterial,
  ThreadSystem,
  UvScaleMode
} from '../core/constants.js';
import { BUNDLED_DESIGNS, decodeBase64ToArrayBuffer } from '../core/formats/bundled.js';
import {
  buildIllustrativeSample,
  convertMachineDataToGraph,
  flattenStitchGraph,
  mirrorGraphHorizontally,
  validateStitchGraph
} from '../core/formats/graph.js';
import { parseEmbroideryFile, readEXP, readPEC } from '../core/formats/parsers.js';
import { simulateStrandTightening } from '../core/kinematics/strand-physics.js';
import {
  computeLessonSettledCurves,
  evaluateStitchKinematics,
  resolveTutorialStitchTrajectory
} from '../core/kinematics/stitch-kinematics.js';
import {
  CHM_BLOSSOM_LESSON_ID,
  CHM_FULL_LESSON_ID
} from '../core/tutorials/chm-tutorial.js';
import {
  TUTORIAL_LESSONS,
  getLessonById,
  resolveLessonGraph
} from '../core/tutorials/lessons.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const readRepoText = relativePath => fs.readFile(path.join(ROOT_DIR, relativePath), 'utf8');

test('parses all 5 bundled CHM Historical Florals DST files accurately', async () => {
  for (const design of BUNDLED_DESIGNS) {
    const filePath = path.join(ROOT_DIR, `${design.file}.b64.txt`);
    const b64 = await fs.readFile(filePath, 'utf8');
    const buffer = decodeBase64ToArrayBuffer(b64);
    const parsed = parseEmbroideryFile(design.file, buffer);

    assert.equal(parsed.format, 'DST');
    assert.ok(parsed.blocks.length > 0);

    const machineGraph = convertMachineDataToGraph(parsed, design.orig, ReadingMode.MACHINE);
    validateStitchGraph(machineGraph);

    const handGraph = convertMachineDataToGraph(parsed, design.orig, ReadingMode.HAND);
    validateStitchGraph(handGraph);

    const machineFlat = flattenStitchGraph(machineGraph);
    const handFlat = flattenStitchGraph(handGraph);
    assert.ok(machineFlat.flatStitches.length > handFlat.flatStitches.length);
  }
});

test('readEXP parses stitches, moves, and color changes', () => {
  const bytes = new Uint8Array([
    10, 0, // stitch (+10, 0)
    0, 20, // stitch (0, +20)
    0x80, 0x01, 5, 5, // color change (+5, +5)
    15, 0 // stitch (+15, 0)
  ]);

  const parsed = readEXP(bytes);
  assert.equal(parsed.format, 'EXP');
  assert.equal(parsed.blocks.length, 2);
  assert.equal(parsed.blocks[0].runs[0].length, 3);
  assert.equal(parsed.blocks[1].runs[0].length, 2);
});

test('readPEC parses a synthetic PEC block', () => {
  // Build minimal PEC header + palette block + 2 stitches + EOF
  const headerLen = 8 + 49 + 1 + 0x1D0 + 14;
  const bytes = new Uint8Array(headerLen + 6);
  bytes.set(Buffer.from('#PEC0001'), 0);
  bytes[8 + 48] = 0; // 1 color (0-based count)
  bytes[8 + 49] = 5; // Red
  let c = 8 + 49 + 1 + 0x1D0 + 14;
  bytes[c++] = 10;
  bytes[c++] = 0;
  bytes[c++] = 0;
  bytes[c++] = 10;
  bytes[c++] = 0xFF;
  bytes[c++] = 0x00;

  const pec = readPEC(bytes, 8);
  assert.equal(pec.threads.length, 1);
  assert.equal(pec.blocks.length, 1);
});

test('validateStitchGraph and illustrative sample pass schema validation', () => {
  const sample = buildIllustrativeSample();
  validateStitchGraph(sample);

  assert.throws(() => validateStitchGraph(null), /object/);
  assert.throws(() => validateStitchGraph({ threads: {}, steps: [{ stitches: [{ front: [[0, 0]] }] }] }), /at least two points/);
});

test('mirrorGraphHorizontally mirrors coordinates and formula metadata without mutating input', () => {
  const lesson = getLessonById('drill-chain-interlace');
  const origStitch = lesson.graph.steps[0].stitches[0];
  const origX = origStitch.front[0][0];
  const origInterlaceX = origStitch.interlacePoint[0];
  const origFormulaAx = origStitch.formula.a[0];
  const origNote = lesson.graph.steps[0].note;

  const mirrored = mirrorGraphHorizontally(lesson.graph);
  validateStitchGraph(mirrored);

  const mirStitch = mirrored.steps[0].stitches[0];
  assert.equal(mirStitch.front[0][0], -origX);
  assert.equal(mirStitch.interlacePoint[0], -origInterlaceX);
  assert.equal(mirStitch.formula.a[0], -origFormulaAx);
  assert.equal(origStitch.front[0][0], origX);
  assert.equal(origStitch.interlacePoint[0], origInterlaceX);
  assert.equal(lesson.graph.steps[0].note, origNote);
  assert.equal(mirrored.steps[0].note, lesson.graph.steps[0].leftHandedNote);
});

test('all tutorial lessons validate and flatten cleanly', async () => {
  assert.equal(TUTORIAL_LESSONS.length, 11);

  for (const lesson of TUTORIAL_LESSONS) {
    assert.ok(lesson.id);
    assert.ok(lesson.prep && Array.isArray(lesson.prep.materials) && lesson.prep.materials.length > 0);
    const graph = await resolveLessonGraph(lesson, readRepoText);
    validateStitchGraph(graph);
    const flat = flattenStitchGraph(graph);
    assert.ok(flat.flatStitches.length > 0);
  }
});

test('fiber geometry constants and enums are defined', () => {
  assert.equal(GeometryDetail.HIGH, 'high');
  assert.equal(GeometryDetail.MOBILE_LOD, 'mobile_lod');
  assert.equal(FabricFace.FRONT, 'front');
  assert.equal(FabricFace.BACK, 'back');
  assert.equal(UvScaleMode.BAKED_MM, 'baked_mm');
  assert.equal(UvScaleMode.PER_INSTANCE, 'per_instance');
  assert.equal(PlungeMode.PLUNGED, 'plunged');
  assert.equal(PlungeMode.FREE, 'free');
  assert.ok(MULTI_STRAND_MAX_STITCHES >= 100);
});

test('evaluateStitchKinematics produces valid finite curves across all phases and techniques', () => {
  const sampleTimes = [0, 0.1, 0.4, 0.72, 0.92, 1.0];
  const expectedPhases = [
    KinematicsPhase.EMERGE,
    KinematicsPhase.EMERGE,
    KinematicsPhase.FORM,
    KinematicsPhase.PLUNGE,
    KinematicsPhase.CINCH,
    KinematicsPhase.CINCH
  ];

  const techniques = [
    StitchTechnique.RUNNING,
    StitchTechnique.BACKSTITCH,
    StitchTechnique.STEM,
    StitchTechnique.SATIN,
    StitchTechnique.LAZY_DAISY,
    StitchTechnique.CHAIN,
    StitchTechnique.FRENCH_KNOT,
    StitchTechnique.SEED_KNOT,
    StitchTechnique.COUCHING
  ];

  for (const techniqueId of techniques) {
    const isLoopOrKnot =
      techniqueId === StitchTechnique.LAZY_DAISY ||
      techniqueId === StitchTechnique.CHAIN ||
      techniqueId === StitchTechnique.FRENCH_KNOT ||
      techniqueId === StitchTechnique.SEED_KNOT;

    const stitchRecord = {
      techniqueId,
      r: 0.3,
      st: {
        front: isLoopOrKnot
          ? [[0, 0], [2, 3], [0, 5], [-2, 3], [0.2, 0.1]]
          : [[0, 0], [4, 2]],
        formula: techniqueId === StitchTechnique.SEED_KNOT
          ? { a: [0, 0], b: [0.2, 0.1], k: 3, interlaceMode: InterlaceMode.INDEPENDENT, threadSystem: ThreadSystem.STANDARD }
          : null,
        note: ''
      }
    };

    for (const handedness of [Handedness.RIGHT, Handedness.LEFT]) {
      sampleTimes.forEach((t, idx) => {
        const snap = evaluateStitchKinematics(stitchRecord, t, handedness);
        assert.equal(snap.phase, expectedPhases[idx]);
        assert.ok(snap.phaseCue.length > 5);
        assert.ok(snap.activeThreadPoints.length >= 2);
        snap.activeThreadPoints.forEach(pt => {
          assert.equal(pt.length, 3);
          assert.ok(Number.isFinite(pt[0]) && Number.isFinite(pt[1]) && Number.isFinite(pt[2]));
        });
        assert.equal(snap.holes.length, 2);
      });
    }
  }
});

test('simulateStrandTightening tightens loops cleanly while preserving pins and cord obstacles', () => {
  const cordRadius = 0.45;
  const tackRadius = 0.18;
  const initialArc = [];
  for (let i = 0; i <= 10; i++) {
    const s = i / 10;
    const z = i === 0 || i === 10 ? 0 : Math.sin(Math.PI * s) * 1.4;
    initialArc.push([0, -1 + 2 * s, z]);
  }

  const sim = simulateStrandTightening({
    initialPoints: initialArc,
    radius: tackRadius,
    shrinkTargetRatio: 0.82,
    obstacles: [
      {
        kind: ObstacleKind.THREAD,
        points: [[-2, 0, cordRadius * 0.95], [2, 0, cordRadius * 0.95]],
        radius: cordRadius
      }
    ]
  });

  assert.ok(sim.metrics.finalLength < sim.metrics.initialLength);
  assert.deepEqual(sim.settledPoints[0], [0, -1, 0]);
  assert.deepEqual(sim.settledPoints[sim.settledPoints.length - 1], [0, 1, 0]);

  const midVertex = sim.settledPoints[Math.floor(sim.settledPoints.length / 2)];
  assert.ok(midVertex[2] > cordRadius * 0.9, `Expected tack crest to clear cord, got z=${midVertex[2]}`);
});

test('multi-wrap seed knots and chain links maintain volume and continuous plunge-to-cinch transitions', () => {
  const seedLesson = getLessonById('drill-suzhou-seed');
  const seedFlat = flattenStitchGraph(seedLesson.graph).flatStitches;
  const knot3Wrap = seedFlat[2];
  const knotResolved = resolveTutorialStitchTrajectory(knot3Wrap, Handedness.RIGHT);

  let zMax = -Infinity;
  let xMin = Infinity;
  let xMax = -Infinity;
  knotResolved.settledPoints.forEach(pt => {
    zMax = Math.max(zMax, pt[2]);
    xMin = Math.min(xMin, pt[0]);
    xMax = Math.max(xMax, pt[0]);
  });
  assert.ok(zMax > knot3Wrap.r * 1.3, `3-wrap knot height too flat: ${zMax}`);
  assert.ok(xMax - xMin > knot3Wrap.r * 1.4, `3-wrap knot width collapsed: ${xMax - xMin}`);

  const beforeCinch = evaluateStitchKinematics(knot3Wrap, KINEMATICS_PLUNGE_END - 1e-4, Handedness.RIGHT);
  const startCinch = evaluateStitchKinematics(knot3Wrap, KINEMATICS_PLUNGE_END + 1e-4, Handedness.RIGHT);
  assert.equal(beforeCinch.activeThreadPoints.length, startCinch.activeThreadPoints.length);
  const midIdx = Math.floor(beforeCinch.activeThreadPoints.length / 2);
  const jumpDist = Math.hypot(
    beforeCinch.activeThreadPoints[midIdx][0] - startCinch.activeThreadPoints[midIdx][0],
    beforeCinch.activeThreadPoints[midIdx][1] - startCinch.activeThreadPoints[midIdx][1],
    beforeCinch.activeThreadPoints[midIdx][2] - startCinch.activeThreadPoints[midIdx][2]
  );
  assert.ok(jumpDist < 0.08, `Expected smooth PLUNGE->CINCH continuity, got jump ${jumpDist}`);

  const chainLesson = getLessonById('drill-chain-interlace');
  const chainFlat = flattenStitchGraph(chainLesson.graph).flatStitches;
  const chainSolved = computeLessonSettledCurves(chainFlat, Handedness.RIGHT);
  assert.equal(chainSolved.length, chainFlat.length);

  chainSolved.forEach((entry, idx) => {
    let minY = Infinity;
    let maxY = -Infinity;
    entry.settledPoints.forEach(pt => {
      minY = Math.min(minY, pt[1]);
      maxY = Math.max(maxY, pt[1]);
      assert.ok(Number.isFinite(pt[0]) && Number.isFinite(pt[1]) && Number.isFinite(pt[2]));
    });
    assert.ok(maxY - minY > 1.0, `Chain link ${idx} collapsed vertically: ${maxY - minY}`);
  });
});

test('cloth catalog defines valid weaves and physical properties for all presets', () => {
  const validWeaves = new Set(Object.values(ClothWeavePattern));
  const presetValues = Object.values(ClothPreset);
  assert.equal(CLOTH_PRESET_ORDER.length, presetValues.length);

  for (const presetId of CLOTH_PRESET_ORDER) {
    const spec = CLOTH_CATALOG[presetId];
    assert.ok(spec, `Missing CLOTH_CATALOG entry for ${presetId}`);
    assert.ok(typeof spec.label === 'string' && spec.label.length > 0);
    assert.ok(validWeaves.has(spec.weave), `Invalid weave on ${presetId}: ${spec.weave}`);
    assert.ok(spec.yarns > 0 && spec.repeatMm > 0);
    assert.ok(Number.isFinite(spec.roughness) && spec.roughness >= 0 && spec.roughness <= 1);
    assert.ok(Number.isFinite(spec.sheen) && spec.sheen >= 0 && spec.sheen <= 1);
    assert.ok(Number.isFinite(spec.normalScale) && spec.normalScale >= 0);
    assert.ok(Number.isFinite(spec.defaultOpacity) && spec.defaultOpacity >= 0 && spec.defaultOpacity <= 1);
  }
});

test('CHM Historical Florals blossom study and full motif tutorials build cleanly with valid coaching and kinematics', async () => {
  const blossomLesson = getLessonById(CHM_BLOSSOM_LESSON_ID);
  assert.deepEqual(blossomLesson.attribution, BUNDLED_ATTRIBUTION);

  const blossomGraph = await resolveLessonGraph(blossomLesson, readRepoText);
  validateStitchGraph(blossomGraph);
  assert.equal(blossomGraph.steps.length, 4);
  assert.ok(Array.isArray(blossomGraph.transferPaths) && blossomGraph.transferPaths.length > 0);

  const blossomFlat = flattenStitchGraph(blossomGraph);
  assert.equal(blossomFlat.flatStitches.length, 235);
  assert.ok(blossomFlat.flatStitches.length <= MULTI_STRAND_MAX_STITCHES);
  const cx = (blossomFlat.bounds.xMin + blossomFlat.bounds.xMax) * 0.5;
  const cy = (blossomFlat.bounds.yMin + blossomFlat.bounds.yMax) * 0.5;
  assert.ok(Math.abs(cx) < 1 && Math.abs(cy) < 1, `Expected centered excerpt, got (${cx}, ${cy})`);

  for (const thread of Object.values(blossomGraph.threads)) {
    assert.equal(thread.material, ThreadMaterial.SILK);
  }
  for (const phaseT of [0.1, 0.45, 0.72, 0.94]) {
    const snap = evaluateStitchKinematics(blossomFlat.flatStitches[0], phaseT, Handedness.RIGHT);
    assert.ok(snap.activeThreadPoints.length >= 2);
  }

  const mirroredBlossom = mirrorGraphHorizontally(blossomGraph);
  validateStitchGraph(mirroredBlossom);

  const fullLesson = getLessonById(CHM_FULL_LESSON_ID);
  assert.deepEqual(fullLesson.attribution, BUNDLED_ATTRIBUTION);
  const fullGraph = await resolveLessonGraph(fullLesson, readRepoText);
  validateStitchGraph(fullGraph);
  assert.equal(fullGraph.steps.length, 32);
  assert.ok(Array.isArray(fullGraph.transferPaths) && fullGraph.transferPaths.length > 0);

  const fullFlat = flattenStitchGraph(fullGraph);
  assert.equal(fullFlat.flatStitches.length, 7803);
  for (const step of fullGraph.steps) {
    assert.ok(step.techniqueId && step.techniqueId !== StitchTechnique.GENERIC);
    assert.ok(step.note && step.leftHandedNote && step.commonMistake);
  }
});

test('lazy daisy petal loop stays smooth at apex and aligned with drawn outline', () => {
  const lazyLesson = getLessonById('drill-lazy-daisy');
  const flat = flattenStitchGraph(lazyLesson.graph).flatStitches;
  const petalLoop = flat[0];
  const solved = resolveTutorialStitchTrajectory(petalLoop, Handedness.RIGHT);
  const pts = solved.settledPoints;

  assert.equal(pts[0][0], petalLoop.st.front[0][0]);
  assert.equal(pts[0][1], petalLoop.st.front[0][1]);
  assert.equal(pts[0][2], 0);
  const last = pts[pts.length - 1];
  const origLast = petalLoop.st.front[petalLoop.st.front.length - 1];
  assert.equal(last[0], origLast[0]);
  assert.equal(last[1], origLast[1]);
  assert.equal(last[2], 0);

  // Check consecutive tangent turn smoothness around the entire settled petal arc.
  for (let i = 1; i < pts.length - 1; i++) {
    const v1x = pts[i][0] - pts[i - 1][0];
    const v1y = pts[i][1] - pts[i - 1][1];
    const v1z = pts[i][2] - pts[i - 1][2];
    const v2x = pts[i + 1][0] - pts[i][0];
    const v2y = pts[i + 1][1] - pts[i][1];
    const v2z = pts[i + 1][2] - pts[i][2];
    const l1 = Math.hypot(v1x, v1y, v1z);
    const l2 = Math.hypot(v2x, v2y, v2z);
    const dot = (v1x * v2x + v1y * v2y + v1z * v2z) / (l1 * l2);
    assert.ok(dot > 0.35, `Expected smooth petal turn at index ${i}, got dot=${dot}`);
  }

  const origApex = petalLoop.st.front[Math.floor(petalLoop.st.front.length / 2)];
  const settledApex = pts[Math.floor(pts.length / 2)];
  const apexDrift = Math.hypot(settledApex[0] - origApex[0], settledApex[1] - origApex[1]);
  assert.ok(apexDrift < 1.2, `Expected settled apex near drawn outline, got drift=${apexDrift} mm`);
});

test('StitchStage precomputes InstancedMesh bounds, disables culling, and enforces RenderOrder', async () => {
  assert.ok(RenderOrder.FABRIC < RenderOrder.TRANSFER_OVERLAY);
  assert.ok(RenderOrder.TRANSFER_OVERLAY < RenderOrder.GUIDE_LINES);
  assert.ok(RenderOrder.GUIDE_LINES < RenderOrder.COMPLETED_THREADS);
  assert.ok(RenderOrder.COMPLETED_THREADS < RenderOrder.ACTIVE_THREAD);
  assert.ok(RenderOrder.ACTIVE_THREAD < RenderOrder.HOLE_MARKERS);

  const stageSource = await readRepoText('core/scene/stitch-stage.js');
  const helperIdx = stageSource.indexOf('function finalizeInstancedStitchMesh(mesh)');
  assert.ok(helperIdx >= 0, 'Missing finalizeInstancedStitchMesh helper');

  const helperSlice = stageSource.slice(helperIdx, helperIdx + 350);
  const computeIdx = helperSlice.indexOf('computeBoundingSphere()');
  const zeroCountIdx = helperSlice.indexOf('mesh.count = 0');
  const frustumIdx = helperSlice.indexOf('mesh.frustumCulled = false');

  assert.ok(computeIdx >= 0, 'finalizeInstancedStitchMesh must computeBoundingSphere');
  assert.ok(zeroCountIdx > computeIdx, 'computeBoundingSphere must run before setting mesh.count = 0');
  assert.ok(frustumIdx >= 0, 'finalizeInstancedStitchMesh must disable frustumCulled');

  assert.ok(stageSource.includes('finalizeInstancedStitchMesh(mesh)'), 'Front InstancedMesh must use finalizeInstancedStitchMesh');
  assert.ok(stageSource.includes('finalizeInstancedStitchMesh(backMesh)'), 'Back InstancedMesh must use finalizeInstancedStitchMesh');
});
