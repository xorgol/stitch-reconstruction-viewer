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
  PROJECT: 'project',
  HISTORICAL: 'historical'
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

export const RenderOrder = Object.freeze({
  FABRIC: 0,
  TRANSFER_OVERLAY: 1,
  GUIDE_LINES: 2,
  COMPLETED_THREADS: 3,
  ACTIVE_THREAD: 4,
  HOLE_MARKERS: 10
});

export const EmbroideryFormat = Object.freeze({
  DST: 'dst',
  EXP: 'exp',
  PES: 'pes',
  PEC: 'pec'
});

export const THEME_STORAGE_KEY = 'stitch_viewer_theme';
export const DISPLAY_PREFS_STORAGE_KEY = 'stitch_display_prefs_v1';
export const TUTORIAL_PROGRESS_STORAGE_KEY = 'stitch_tutorial_progress_v1';
export const TUTORIAL_PREFS_STORAGE_KEY = 'stitch_tutorial_prefs_v1';

export const ClothWeavePattern = Object.freeze({
  PLAIN: 'plain',
  TWILL: 'twill',
  SATIN: 'satin',
  AIDA: 'aida',
  VELVET: 'velvet',
  ORGANZA: 'organza'
});

export const ClothPreset = Object.freeze({
  DESIGN_DEFAULT: 'design_default',
  NATURAL_LINEN: 'natural_linen',
  IVORY_SILK: 'ivory_silk',
  SUZHOU_ORGANZA: 'suzhou_organza',
  AIDA_14CT: 'aida_14ct',
  INDIGO_DENIM: 'indigo_denim',
  MIDNIGHT_VELVET: 'midnight_velvet',
  SAGE_COTTON: 'sage_cotton'
});

export const CLOTH_PRESET_ORDER = Object.freeze([
  ClothPreset.DESIGN_DEFAULT,
  ClothPreset.NATURAL_LINEN,
  ClothPreset.IVORY_SILK,
  ClothPreset.SUZHOU_ORGANZA,
  ClothPreset.AIDA_14CT,
  ClothPreset.INDIGO_DENIM,
  ClothPreset.MIDNIGHT_VELVET,
  ClothPreset.SAGE_COTTON
]);

export const CLOTH_CATALOG = Object.freeze({
  [ClothPreset.DESIGN_DEFAULT]: {
    label: 'Design default (linen)',
    weave: ClothWeavePattern.PLAIN,
    color: null,
    yarns: 48,
    repeatMm: 16,
    normalStrength: 3.2,
    normalScale: 0.85,
    roughness: 0.94,
    sheen: 0.1,
    sheenRoughness: 0.85,
    sheenColor: '#f5efe2',
    envMapIntensity: 0.22,
    defaultOpacity: 1.0
  },
  [ClothPreset.NATURAL_LINEN]: {
    label: 'Natural flax linen',
    weave: ClothWeavePattern.PLAIN,
    color: '#d6c7a6',
    yarns: 44,
    repeatMm: 16,
    normalStrength: 3.4,
    normalScale: 0.9,
    roughness: 0.94,
    sheen: 0.12,
    sheenRoughness: 0.85,
    sheenColor: '#f3ead6',
    envMapIntensity: 0.22,
    defaultOpacity: 1.0
  },
  [ClothPreset.IVORY_SILK]: {
    label: 'Ivory silk satin',
    weave: ClothWeavePattern.SATIN,
    color: '#f1ece0',
    yarns: 72,
    repeatMm: 10,
    normalStrength: 1.4,
    normalScale: 0.45,
    roughness: 0.42,
    sheen: 0.65,
    sheenRoughness: 0.34,
    sheenColor: '#ffffff',
    envMapIntensity: 0.52,
    defaultOpacity: 1.0
  },
  [ClothPreset.SUZHOU_ORGANZA]: {
    label: 'Sheer silk organza',
    weave: ClothWeavePattern.ORGANZA,
    color: '#ebe7df',
    yarns: 64,
    repeatMm: 14,
    normalStrength: 2.2,
    normalScale: 0.65,
    roughness: 0.52,
    sheen: 0.55,
    sheenRoughness: 0.38,
    sheenColor: '#f8f5ee',
    envMapIntensity: 0.42,
    defaultOpacity: 0.36
  },
  [ClothPreset.AIDA_14CT]: {
    label: 'Aida 14-ct cotton',
    weave: ClothWeavePattern.AIDA,
    color: '#ede6d4',
    yarns: 24,
    repeatMm: 10.9,
    normalStrength: 4.4,
    normalScale: 1.05,
    roughness: 0.93,
    sheen: 0.14,
    sheenRoughness: 0.85,
    sheenColor: '#f8f4e8',
    envMapIntensity: 0.2,
    defaultOpacity: 1.0
  },
  [ClothPreset.INDIGO_DENIM]: {
    label: 'Indigo denim twill',
    weave: ClothWeavePattern.TWILL,
    color: '#2d415c',
    yarns: 56,
    repeatMm: 14,
    normalStrength: 3.5,
    normalScale: 0.95,
    roughness: 0.91,
    sheen: 0.18,
    sheenRoughness: 0.82,
    sheenColor: '#7e97ba',
    envMapIntensity: 0.24,
    defaultOpacity: 1.0
  },
  [ClothPreset.MIDNIGHT_VELVET]: {
    label: 'Midnight velvet',
    weave: ClothWeavePattern.VELVET,
    color: '#1c2130',
    yarns: 64,
    repeatMm: 12,
    normalStrength: 2.0,
    normalScale: 0.6,
    roughness: 0.96,
    sheen: 0.95,
    sheenRoughness: 0.62,
    sheenColor: '#5c6fa3',
    envMapIntensity: 0.18,
    defaultOpacity: 1.0
  },
  [ClothPreset.SAGE_COTTON]: {
    label: 'Sage plain cotton',
    weave: ClothWeavePattern.PLAIN,
    color: '#9aa68f',
    yarns: 60,
    repeatMm: 13,
    normalStrength: 2.5,
    normalScale: 0.72,
    roughness: 0.92,
    sheen: 0.18,
    sheenRoughness: 0.82,
    sheenColor: '#dce3d4',
    envMapIntensity: 0.22,
    defaultOpacity: 1.0
  }
});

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
export const MULTI_STRAND_PLUNGE_RADIUS_FACTOR = 1.55;
export const MULTI_STRAND_PLUNGE_MIN_DEPTH_MM = 0.36;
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
export const DEFAULT_CLOTH_OPACITY = 1.0;
export const MIN_CLOTH_OPACITY = 0.0;
export const MAX_CLOTH_OPACITY = 1.0;
export const CLOTH_HIDE_OPACITY_EPSILON = 0.01;
export const CLOTH_SHADOW_MIN_OPACITY = 0.15;
export const CLOTH_PICK_MIN_OPACITY = 0.75;
export const TRANSFER_LINE_COLOR = 'rgba(56, 114, 178, 0.44)';
export const TRANSFER_LINE_WIDTH_PX = 2.6;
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

/* Chicago History Museum tutorial configuration */
export const CHM_TUTORIAL_DESIGN_ID = 'flower-spray-3';
export const CHM_BLOSSOM_EXCERPT_STEP_INDICES = Object.freeze([13, 14, 15, 20]);
export const CHM_FABRIC_IVORY_COLOR = '#f1ece0';
export const CHM_TRANSFER_MAX_PATHS = 64;
export const CHM_TRANSFER_MAX_POINTS_PER_PATH = 28;
export const CHM_EXCERPT_HOOP_MARGIN_MM = 14;
