import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  FabricFace,
  GeometryDetail,
  Handedness,
  KinematicsPhase,
  MULTI_STRAND_MAX_STITCHES,
  PlungeMode,
  ReadingMode,
  StitchTechnique,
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
import { evaluateStitchKinematics } from '../core/kinematics/stitch-kinematics.js';
import { TUTORIAL_LESSONS, getLessonById } from '../core/tutorials/lessons.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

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

test('mirrorGraphHorizontally mirrors coordinates without mutating input', () => {
  const lesson = getLessonById('drill-stem');
  const origX = lesson.graph.steps[0].stitches[0].front[0][0];
  const origNote = lesson.graph.steps[0].note;

  const mirrored = mirrorGraphHorizontally(lesson.graph);
  validateStitchGraph(mirrored);

  assert.equal(mirrored.steps[0].stitches[0].front[0][0], -origX);
  assert.equal(lesson.graph.steps[0].stitches[0].front[0][0], origX);
  assert.equal(lesson.graph.steps[0].note, origNote);
  assert.equal(mirrored.steps[0].note, lesson.graph.steps[0].leftHandedNote);
});

test('all tutorial lessons validate and flatten cleanly', () => {
  assert.equal(TUTORIAL_LESSONS.length, 7);

  for (const lesson of TUTORIAL_LESSONS) {
    assert.ok(lesson.id);
    assert.ok(lesson.prep && Array.isArray(lesson.prep.materials) && lesson.prep.materials.length > 0);
    validateStitchGraph(lesson.graph);
    const flat = flattenStitchGraph(lesson.graph);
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
    StitchTechnique.FRENCH_KNOT,
    StitchTechnique.COUCHING
  ];

  for (const techniqueId of techniques) {
    const stitchRecord = {
      techniqueId,
      r: 0.3,
      st: {
        front: techniqueId === StitchTechnique.LAZY_DAISY || techniqueId === StitchTechnique.FRENCH_KNOT
          ? [[0, 0], [2, 3], [0, 5], [-2, 3], [0.2, 0.1]]
          : [[0, 0], [4, 2]],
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
