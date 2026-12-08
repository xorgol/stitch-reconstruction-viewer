/**
 * Layer 0: Shared enums, physical parameters, rendering constants, and palettes.
 * Zero dependencies on DOM, Three.js, or application state.
 */

export const Certainty = Object.freeze({
  OBSERVED: 'observed',
  INFERRED: 'inferred',
  HYPOTHESIS: 'hypothesis',
  UNREVIEWED: 'unreviewed'
});

export const CERTAINTY_META = Object.freeze({
  [Certainty.OBSERVED]: { color: '#10b981', label: 'Observed', opacity: 1.0 },
  [Certainty.INFERRED]: { color: '#f59e0b', label: 'Inferred', opacity: 0.92 },
  [Certainty.HYPOTHESIS]: { color: '#ec4899', label: 'Hypothesis', opacity: 0.52 },
  [Certainty.UNREVIEWED]: { color: '#64748b', label: 'Not yet reviewed', opacity: 1.0 }
});

export const EDITABLE_CERTAINTIES = Object.freeze([
  Certainty.OBSERVED,
  Certainty.INFERRED,
  Certainty.HYPOTHESIS
]);

export const ReadingMode = Object.freeze({
  HAND: 'hand',
  MACHINE: 'machine'
});

export const BuildMode = Object.freeze({
  RESET_CAMERA: 'reset_camera',
  KEEP_CAMERA: 'keep_camera'
});

export const CameraView = Object.freeze({
  FRONT: 'front',
  BACK: 'back',
  TOP: 'top',
  RESET: 'reset',
  MACRO_ACTIVE: 'macro_active'
});

export const CameraMotion = Object.freeze({
  SMOOTH: 'smooth',
  INSTANT: 'instant'
});

export const MarkScope = Object.freeze({
  SINGLE_STITCH: 'single_stitch',
  WHOLE_STEP: 'whole_step'
});

export const MessageTarget = Object.freeze({
  IMPORT: 'import',
  JSON_PANEL: 'json_panel'
});

export const ThemeMode = Object.freeze({
  DARK: 'dark',
  LIGHT: 'light'
});

export const PlaybackState = Object.freeze({
  PLAYING: 'playing',
  PAUSED: 'paused'
});

export const SyncMode = Object.freeze({
  FORCE: 'force',
  IF_CHANGED: 'if_changed'
});

export const HighlightState = Object.freeze({
  NORMAL: 'normal',
  HIGHLIGHTED: 'highlighted'
});

export const StatusMode = Object.freeze({
  QUIET: 'quiet',
  VERBOSE: 'verbose'
});

export const Handedness = Object.freeze({
  RIGHT: 'right',
  LEFT: 'left'
});

export const RenderStyle = Object.freeze({
  CLARITY: 'clarity',
  REALISTIC: 'realistic'
});

export const CameraFollowMode = Object.freeze({
  FREE: 'free',
  AUTO_MACRO: 'auto_macro'
});

export const LoopMode = Object.freeze({
  CONTINUOUS: 'continuous',
  SINGLE_STITCH: 'single_stitch'
});

export const StageMode = Object.freeze({
  DISPLAY: 'display',
  TUTORIAL: 'tutorial'
});

export const OverlayState = Object.freeze({
  VISIBLE: 'visible',
  HIDDEN: 'hidden'
});

export const ThreadMaterial = Object.freeze({
  SILK: 'silk',
  COTTON: 'cotton',
  WOOL: 'wool',
  METAL: 'metal'
});

export const StitchTechnique = Object.freeze({
  RUNNING: 'running',
  BACKSTITCH: 'backstitch',
  STEM: 'stem',
  SATIN: 'satin',
  LAZY_DAISY: 'lazy_daisy',
  CHAIN: 'chain',
  FRENCH_KNOT: 'french_knot',
  SEED_KNOT: 'seed_knot',
  COUCHING: 'couching',
  GENERIC: 'generic'
});

export const InterlaceMode = Object.freeze({
  INDEPENDENT: 'independent',
  LINKED: 'linked'
});

export const ThreadSystem = Object.freeze({
  STANDARD: 'standard',
  GILDING: 'gilding'
});

export const TightenMode = Object.freeze({
  PHYSICS: 'physics',
  STATIC: 'static'
});

export const ObstacleKind = Object.freeze({
  THREAD: 'thread',
  PIN: 'pin'
});

export const KinematicsPhase = Object.freeze({
  EMERGE: 'emerge',
  FORM: 'form',
  PLUNGE: 'plunge',
  CINCH: 'cinch'
});

export const HoleKind = Object.freeze({
  UP: 'up',
  DOWN: 'down'
});

export const LessonCategory = Object.freeze({
  DRILL: 'drill',
  PROJECT: 'project'
});

export const StitchGeometryKind = Object.freeze({
  SEGMENT: 'seg',
  TUBE: 'tube'
});

export const GeometryDetail = Object.freeze({
  HIGH: 'high',
  MOBILE_LOD: 'mobile_lod'
});

export const FabricFace = Object.freeze({
  FRONT: 'front',
  BACK: 'back'
});

export const UvScaleMode = Object.freeze({
  BAKED_MM: 'baked_mm',
  PER_INSTANCE: 'per_instance'
});

export const PlungeMode = Object.freeze({
  PLUNGED: 'plunged',
  FREE: 'free'
});

export const EmbroideryFormat = Object.freeze({
  DST: 'dst',
  EXP: 'exp',
  PES: 'pes',
  PEC: 'pec'
});

export const THEME_STORAGE_KEY = 'stitch_viewer_theme';
export const TUTORIAL_PROGRESS_STORAGE_KEY = 'stitch_tutorial_progress_v1';
export const TUTORIAL_PREFS_STORAGE_KEY = 'stitch_tutorial_prefs_v1';

/* Binary embroidery parser constants */
export const DST_HEADER_BYTES = 512;
export const DST_RECORD_BYTES = 3;
export const DST_EOF_MASK = 0xF3;
export const DST_COLOR_MASK = 0xC3;
export const DST_SEQUIN_MASK = 0x43;
export const DST_JUMP_MASK = 0x83;

export const EXP_ESCAPE = 0x80;
export const EXP_CMD_COLOR = 0x01;
export const EXP_CMD_STITCH = 0x02;
export const EXP_CMD_MOVE = 0x04;

export const PEC_HEADER_PREFIX = '#PEC0001';
export const PES_HEADER_PREFIX = '#PES';
export const PEC_COLOR_TABLE_OFFSET = 48;
export const PEC_FIXED_PALETTE_BLOCK = 0x1D0;
export const PEC_STITCH_HEADER_EXTRA = 3 + 0x0B;

/* Graph & physical dimensions (mm) */
export const TENTHS_MM_PER_MM = 10;
export const MIN_SEGMENT_LENGTH_MM = 0.05;
export const FABRIC_MARGIN_MM = 24;
export const DEFAULT_FABRIC_SIZE_MM = 100;
export const DEFAULT_FABRIC_THICKNESS_MM = 0.3;
export const DEFAULT_FABRIC_COLOR = '#d6c7a6';
export const TUTORIAL_FABRIC_COLOR = '#e4dac4';
export const DEFAULT_THREAD_WIDTH_MM = 0.5;
export const IMPORT_THREAD_WIDTH_MM = 0.4;
export const MAX_INLINE_JSON_CHARS = 400000;
export const TARGET_PLAYBACK_SECONDS = 60;

/* 3D rendering & fiber micro-geometry constants */
export const TUBE_RADIAL_SEGMENTS = 7;
export const TUTORIAL_ACTIVE_RADIAL_SEGMENTS = 7;
export const TUTORIAL_ACTIVE_MAX_TUBULAR_SEGMENTS = 144;
export const TUBE_INDICES_PER_SEGMENT = TUBE_RADIAL_SEGMENTS * 6;
export const LINEN_TEXTURE_SIZE = 512;
export const LINEN_WEAVE_CELLS = 32;
export const LINEN_WEAVE_YARNS = 48;
export const LINEN_REPEAT_MM = 16;
export const THREAD_TEXTURE_SIZE = 512;
export const THREAD_TILE_LENGTH_MM = 2.6;
export const THREAD_TWIST_PITCH_MM = 2.8;
export const MULTI_STRAND_MAX_STITCHES = 300;
export const DEFAULT_STRAND_BUNDLE_COUNT = 3;
export const ARCH_STITCH_HEIGHT_FACTOR = 0.85;
export const ARCH_STITCH_PLUNGE_FACTOR = 0.75;
export const ARCH_STITCH_FLATTEN_RATIO = 0.78;
export const SHADOW_MAP_SIZE = 2048;
export const MAX_PIXEL_RATIO = 2;
export const STAGE_BG_COLOR = '#0b0e14';
export const HIGHLIGHT_COLOR = '#fbbf24';
export const HIGHLIGHT_EMISSIVE = 0x553300;
export const POINTER_CLICK_THRESHOLD_PX = 5;
export const CAMERA_FOV_DEG = 32;
export const CAMERA_LERP_SPEED = 4.5;
export const MACRO_CAMERA_MIN_SPAN_MM = 16;
export const MACRO_CAMERA_SPAN_FACTOR = 2.6;
export const FOCUS_DIMMED_OPACITY = 0.28;
export const CLARITY_COMPLETED_DIM_FACTOR = 0.88;
export const TRANSLUCENT_FABRIC_OPACITY = 0.35;
export const TRANSFER_LINE_COLOR = 'rgba(56, 114, 178, 0.48)';
export const GUIDE_PATH_COLOR = '#64748b';
export const GUIDE_PATH_OPACITY = 0.32;

/* Kinematics timing constants */
export const KINEMATICS_EMERGE_END = 0.22;
export const KINEMATICS_FORM_END = 0.62;
export const KINEMATICS_PLUNGE_END = 0.84;
export const TUTORIAL_LOOP_PAUSE_SECONDS = 0.65;

/* XPBD strand tightening physics constants */
export const XPBD_DEFAULT_FRAMES = 14;
export const XPBD_DEFAULT_SUBSTEPS = 6;
export const XPBD_DEFAULT_ITERATIONS = 6;
export const XPBD_VELOCITY_DAMPING = 0.72;
export const XPBD_STRETCH_COMPLIANCE = 0.0001;
export const XPBD_BEND_COMPLIANCE = 0.16;
export const XPBD_COLLISION_STIFFNESS = 0.85;
export const XPBD_FABRIC_CLEARANCE_FACTOR = 0.9;
export const XPBD_END_CLEARANCE_FACTOR = 0.35;
export const XPBD_MAX_STEP_DISP_FACTOR = 0.45;
export const XPBD_SELF_COLLISION_ARC_FACTOR = 2.6;

export const DEFAULT_PALETTE = Object.freeze([
  '#3b82f6', '#10b981', '#f59e0b', '#ec4899',
  '#8b5cf6', '#14b8a6', '#f97316', '#6366f1'
]);

export const PEC_PALETTE = Object.freeze([
  null,
  [14, 31, 124, 'Prussian Blue'], [10, 85, 163, 'Blue'],
  [0, 135, 119, 'Teal Green'], [75, 107, 175, 'Cornflower Blue'],
  [237, 23, 31, 'Red'], [209, 92, 0, 'Reddish Brown'],
  [145, 54, 151, 'Magenta'], [228, 154, 203, 'Light Lilac'],
  [145, 95, 172, 'Lilac'], [158, 214, 125, 'Mint Green'],
  [232, 169, 0, 'Deep Gold'], [254, 186, 53, 'Orange'],
  [255, 255, 0, 'Yellow'], [112, 188, 31, 'Lime Green'],
  [186, 152, 0, 'Brass'], [168, 168, 168, 'Silver'],
  [125, 111, 0, 'Russet Brown'], [255, 255, 179, 'Cream Brown'],
  [79, 85, 86, 'Pewter'], [0, 0, 0, 'Black'],
  [11, 61, 145, 'Ultramarine'], [119, 1, 118, 'Royal Purple'],
  [41, 49, 51, 'Dark Gray'], [42, 19, 1, 'Dark Brown'],
  [246, 74, 138, 'Deep Rose'], [178, 118, 36, 'Light Brown'],
  [252, 187, 197, 'Salmon Pink'], [254, 55, 15, 'Vermilion'],
  [240, 240, 240, 'White'], [106, 28, 138, 'Violet'],
  [168, 221, 196, 'Seacrest'], [37, 132, 187, 'Sky Blue'],
  [254, 179, 67, 'Pumpkin'], [255, 243, 107, 'Cream Yellow'],
  [208, 166, 96, 'Khaki'], [209, 84, 0, 'Clay Brown'],
  [102, 186, 73, 'Leaf Green'], [19, 74, 70, 'Peacock Blue'],
  [135, 135, 135, 'Gray'], [216, 204, 198, 'Warm Gray'],
  [67, 86, 7, 'Dark Olive'], [253, 217, 222, 'Flesh Pink'],
  [249, 147, 188, 'Pink'], [0, 56, 34, 'Deep Green'],
  [178, 175, 212, 'Lavender'], [104, 106, 176, 'Wisteria Violet'],
  [239, 227, 185, 'Beige'], [247, 56, 102, 'Carmine'],
  [181, 75, 100, 'Amber Red'], [19, 43, 26, 'Olive Green'],
  [199, 1, 86, 'Dark Fuchsia'], [254, 158, 50, 'Tangerine'],
  [168, 222, 235, 'Light Blue'], [0, 103, 62, 'Emerald Green'],
  [78, 41, 144, 'Purple'], [47, 126, 32, 'Moss Green'],
  [255, 204, 204, 'Flesh Pink'], [255, 217, 17, 'Harvest Gold'],
  [9, 91, 166, 'Electric Blue'], [240, 249, 112, 'Lemon Yellow'],
  [227, 243, 91, 'Fresh Green'], [255, 153, 0, 'Orange'],
  [255, 240, 141, 'Cream Yellow'], [255, 200, 200, 'Applique']
]);

export const BUNDLED_ATTRIBUTION = Object.freeze({
  credit: 'Chicago History Museum, Historical Florals pack, digitized by Sewstine',
  url: 'https://www.chicagohistory.org/historical-florals/',
  terms: 'Personal, noncommercial use only (commercial use strictly prohibited).'
});
