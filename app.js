(function () {
  'use strict';

  /* ========================================================================
     Constants & Enums
     ======================================================================== */

  const Certainty = Object.freeze({
    OBSERVED: 'observed',
    INFERRED: 'inferred',
    HYPOTHESIS: 'hypothesis',
    UNREVIEWED: 'unreviewed'
  });

  const CERTAINTY_META = Object.freeze({
    [Certainty.OBSERVED]: { color: '#10b981', label: 'Observed', opacity: 1.0 },
    [Certainty.INFERRED]: { color: '#f59e0b', label: 'Inferred', opacity: 0.92 },
    [Certainty.HYPOTHESIS]: { color: '#ec4899', label: 'Hypothesis', opacity: 0.52 },
    [Certainty.UNREVIEWED]: { color: '#64748b', label: 'Not yet reviewed', opacity: 1.0 }
  });

  const EDITABLE_CERTAINTIES = Object.freeze([
    Certainty.OBSERVED,
    Certainty.INFERRED,
    Certainty.HYPOTHESIS
  ]);

  const ReadingMode = Object.freeze({
    HAND: 'hand',
    MACHINE: 'machine'
  });

  const BuildMode = Object.freeze({
    RESET_CAMERA: 'reset_camera',
    KEEP_CAMERA: 'keep_camera'
  });

  const CameraView = Object.freeze({
    FRONT: 'front',
    BACK: 'back',
    TOP: 'top'
  });

  const MarkScope = Object.freeze({
    SINGLE_STITCH: 'single_stitch',
    WHOLE_STEP: 'whole_step'
  });

  const MessageTarget = Object.freeze({
    IMPORT: 'import',
    JSON_PANEL: 'json_panel'
  });

  const ThemeMode = Object.freeze({
    DARK: 'dark',
    LIGHT: 'light'
  });

  const THEME_STORAGE_KEY = 'stitch_viewer_theme';

  const EmbroideryFormat = Object.freeze({
    DST: 'dst',
    EXP: 'exp',
    PES: 'pes',
    PEC: 'pec'
  });

  const DST_HEADER_BYTES = 512;
  const DST_RECORD_BYTES = 3;
  const DST_EOF_MASK = 0xF3;
  const DST_COLOR_MASK = 0xC3;
  const DST_SEQUIN_MASK = 0x43;
  const DST_JUMP_MASK = 0x83;

  const EXP_ESCAPE = 0x80;
  const EXP_CMD_COLOR = 0x01;
  const EXP_CMD_STITCH = 0x02;
  const EXP_CMD_MOVE = 0x04;

  const PEC_HEADER_PREFIX = '#PEC0001';
  const PES_HEADER_PREFIX = '#PES';
  const PEC_COLOR_TABLE_OFFSET = 48;
  const PEC_FIXED_PALETTE_BLOCK = 0x1D0;
  const PEC_STITCH_HEADER_EXTRA = 3 + 0x0B;

  const TENTHS_MM_PER_MM = 10;
  const MIN_SEGMENT_LENGTH_MM = 0.05;
  const FABRIC_MARGIN_MM = 24;
  const DEFAULT_FABRIC_SIZE_MM = 100;
  const DEFAULT_FABRIC_COLOR = '#d6c7a6';
  const DEFAULT_THREAD_WIDTH_MM = 0.5;
  const IMPORT_THREAD_WIDTH_MM = 0.4;
  const MAX_INLINE_JSON_CHARS = 400000;
  const TARGET_PLAYBACK_SECONDS = 60;

  const TUBE_RADIAL_SEGMENTS = 7;
  const TUBE_INDICES_PER_SEGMENT = TUBE_RADIAL_SEGMENTS * 6;
  const LINEN_TEXTURE_SIZE = 512;
  const LINEN_WEAVE_CELLS = 32;
  const SHADOW_MAP_SIZE = 2048;
  const STAGE_BG_COLOR = '#0b0e14';
  const HIGHLIGHT_COLOR = '#fbbf24';
  const POINTER_CLICK_THRESHOLD_PX = 5;

  const DEFAULT_PALETTE = Object.freeze([
    '#3b82f6', '#10b981', '#f59e0b', '#ec4899',
    '#8b5cf6', '#14b8a6', '#f97316', '#6366f1'
  ]);

  const PEC_PALETTE = Object.freeze([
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

  const BUNDLED_ATTRIBUTION = Object.freeze({
    credit: 'Chicago History Museum, Historical Florals pack, digitized by Sewstine',
    url: 'https://www.chicagohistory.org/historical-florals/',
    terms: 'Personal, noncommercial use only (commercial use strictly prohibited).'
  });

  const BUNDLED_DESIGNS = Object.freeze([
    {
      id: 'flower-spray-1',
      label: 'Flower spray 1',
      file: 'designs/flower-spray-1.dst',
      orig: 'chm-flowers1.DST',
      stitches: 38068,
      colours: [
        ['#2f7e20', 'Moss Green'], ['#435607', 'Dark Olive'], ['#70bc1f', 'Lime Green'],
        ['#2f7e20', 'Moss Green'], ['#fcbbc5', 'Salmon Pink'], ['#ed171f', 'Red'],
        ['#fcbbc5', 'Salmon Pink'], ['#c70156', 'Dark Fuchsia'], ['#2f7e20', 'Moss Green'],
        ['#435607', 'Dark Olive'], ['#70bc1f', 'Lime Green'], ['#ed171f', 'Red'],
        ['#c70156', 'Dark Fuchsia'], ['#ed171f', 'Red'], ['#c70156', 'Dark Fuchsia'],
        ['#ed171f', 'Red'], ['#c70156', 'Dark Fuchsia'], ['#ed171f', 'Red'],
        ['#fcbbc5', 'Salmon Pink'], ['#f993bc', 'Pink'], ['#c70156', 'Dark Fuchsia'],
        ['#ed171f', 'Red'], ['#2f7e20', 'Moss Green'], ['#fcbbc5', 'Salmon Pink'],
        ['#a8deeb', 'Light Blue'], ['#686ab0', 'Wisteria Violet'], ['#0e1f7c', 'Prussian Blue'],
        ['#c70156', 'Dark Fuchsia'], ['#ed171f', 'Red'], ['#70bc1f', 'Lime Green'],
        ['#2f7e20', 'Moss Green'], ['#f993bc', 'Pink'], ['#70bc1f', 'Lime Green'],
        ['#feba35', 'Orange'], ['#fff36b', 'Cream Yellow'], ['#c70156', 'Dark Fuchsia'],
        ['#435607', 'Dark Olive'], ['#c70156', 'Dark Fuchsia'], ['#feba35', 'Orange'],
        ['#fff36b', 'Cream Yellow'], ['#c70156', 'Dark Fuchsia'], ['#feba35', 'Orange'],
        ['#c70156', 'Dark Fuchsia'], ['#2f7e20', 'Moss Green'], ['#feba35', 'Orange'],
        ['#fff36b', 'Cream Yellow'], ['#ed171f', 'Red'], ['#f993bc', 'Pink'],
        ['#ed171f', 'Red'], ['#a8deeb', 'Light Blue'], ['#686ab0', 'Wisteria Violet'],
        ['#0e1f7c', 'Prussian Blue'], ['#a8deeb', 'Light Blue'], ['#686ab0', 'Wisteria Violet'],
        ['#0e1f7c', 'Prussian Blue'], ['#2f7e20', 'Moss Green'], ['#f993bc', 'Pink'],
        ['#c70156', 'Dark Fuchsia'], ['#ed171f', 'Red'], ['#f993bc', 'Pink'],
        ['#c70156', 'Dark Fuchsia'], ['#feba35', 'Orange']
      ]
    },
    {
      id: 'flower-spray-2',
      label: 'Flower spray 2',
      file: 'designs/flower-spray-2.dst',
      orig: 'chm-flowers2.DST',
      stitches: 39774,
      colours: [
        ['#2f7e20', 'Moss Green'], ['#435607', 'Dark Olive'], ['#70bc1f', 'Lime Green'],
        ['#2f7e20', 'Moss Green'], ['#fcbbc5', 'Salmon Pink'], ['#ed171f', 'Red'],
        ['#f993bc', 'Pink'], ['#c70156', 'Dark Fuchsia'], ['#fcbbc5', 'Salmon Pink'],
        ['#f993bc', 'Pink'], ['#c70156', 'Dark Fuchsia'], ['#fcbbc5', 'Salmon Pink'],
        ['#f993bc', 'Pink'], ['#c70156', 'Dark Fuchsia'], ['#2f7e20', 'Moss Green'],
        ['#435607', 'Dark Olive'], ['#70bc1f', 'Lime Green'], ['#ed171f', 'Red'],
        ['#c70156', 'Dark Fuchsia'], ['#ed171f', 'Red'], ['#c70156', 'Dark Fuchsia'],
        ['#ed171f', 'Red'], ['#c70156', 'Dark Fuchsia'], ['#ed171f', 'Red'],
        ['#fcbbc5', 'Salmon Pink'], ['#f993bc', 'Pink'], ['#c70156', 'Dark Fuchsia'],
        ['#ed171f', 'Red'], ['#2f7e20', 'Moss Green'], ['#fcbbc5', 'Salmon Pink'],
        ['#0e1f7c', 'Prussian Blue'], ['#c70156', 'Dark Fuchsia'], ['#686ab0', 'Wisteria Violet'],
        ['#a8deeb', 'Light Blue'], ['#686ab0', 'Wisteria Violet'], ['#0e1f7c', 'Prussian Blue'],
        ['#2f7e20', 'Moss Green'], ['#ed171f', 'Red'], ['#c70156', 'Dark Fuchsia']
      ]
    },
    {
      id: 'flower-spray-3',
      label: 'Flower spray 3',
      file: 'designs/flower-spray-3.dst',
      orig: 'chm-flowers3.DST',
      stitches: 16054,
      colours: [
        ['#2f7e20', 'Moss Green'], ['#70bc1f', 'Lime Green'], ['#2f7e20', 'Moss Green'],
        ['#435607', 'Dark Olive'], ['#ed171f', 'Red'], ['#c70156', 'Dark Fuchsia'],
        ['#f993bc', 'Pink'], ['#ed171f', 'Red'], ['#2f7e20', 'Moss Green'],
        ['#fcbbc5', 'Salmon Pink'], ['#c70156', 'Dark Fuchsia'], ['#ed171f', 'Red'],
        ['#70bc1f', 'Lime Green'], ['#feba35', 'Orange'], ['#fff36b', 'Cream Yellow'],
        ['#c70156', 'Dark Fuchsia'], ['#435607', 'Dark Olive'], ['#c70156', 'Dark Fuchsia'],
        ['#feba35', 'Orange'], ['#fff36b', 'Cream Yellow'], ['#c70156', 'Dark Fuchsia'],
        ['#feba35', 'Orange'], ['#c70156', 'Dark Fuchsia'], ['#2f7e20', 'Moss Green'],
        ['#feba35', 'Orange'], ['#fff36b', 'Cream Yellow'], ['#f993bc', 'Pink'],
        ['#ed171f', 'Red'], ['#2f7e20', 'Moss Green'], ['#f993bc', 'Pink'],
        ['#ed171f', 'Red'], ['#c70156', 'Dark Fuchsia']
      ]
    },
    {
      id: 'vine-1',
      label: 'Connecting vine 1',
      file: 'designs/vine-1.dst',
      orig: 'connecting bits 1.DST',
      stitches: 6651,
      colours: [
        ['#f0f0f0', 'White'], ['#f993bc', 'Pink'], ['#70bc1f', 'Lime Green'],
        ['#2f7e20', 'Moss Green'], ['#f0f0f0', 'White'], ['#f993bc', 'Pink'],
        ['#70bc1f', 'Lime Green'], ['#435607', 'Dark Olive'], ['#f993bc', 'Pink'],
        ['#2f7e20', 'Moss Green']
      ]
    },
    {
      id: 'vine-2',
      label: 'Connecting vine 2',
      file: 'designs/vine-2.dst',
      orig: 'connecting bits2.DST',
      stitches: 3644,
      colours: [
        ['#2f7e20', 'Moss Green'], ['#f0f0f0', 'White'], ['#70bc1f', 'Lime Green'],
        ['#f993bc', 'Pink'], ['#2f7e20', 'Moss Green'], ['#f0f0f0', 'White'],
        ['#f993bc', 'Pink'], ['#70bc1f', 'Lime Green'], ['#435607', 'Dark Olive'],
        ['#2f7e20', 'Moss Green']
      ]
    }
  ]);

  /* ========================================================================
     Embroidery File Parsers (DST, EXP, PES, PEC)
     ======================================================================== */

  function createStitchRecorder() {
    let x = 0;
    let y = 0;
    let activeRun = null;
    const blocks = [{ runs: [], threadIndex: 0 }];

    function flushRun() {
      if (activeRun && activeRun.length > 1) {
        blocks[blocks.length - 1].runs.push(activeRun);
      }
      activeRun = null;
    }

    return {
      stitch(dx, dy) {
        if (!activeRun) {
          activeRun = [[x, y]];
        }
        x += dx;
        y += dy;
        activeRun.push([x, y]);
      },
      move(dx, dy) {
        flushRun();
        x += dx;
        y += dy;
      },
      colorChange(dx = 0, dy = 0) {
        flushRun();
        blocks.push({ runs: [], threadIndex: blocks.length });
        x += dx;
        y += dy;
      },
      finish() {
        flushRun();
        return blocks
          .filter(block => block.runs.length > 0)
          .map(block => ({
            ti: block.threadIndex,
            runs: block.runs.map(run =>
              run.map(([px, py]) => [px / TENTHS_MM_PER_MM, py / TENTHS_MM_PER_MM])
            )
          }));
      }
    };
  }

  function readDST(bytes) {
    if (bytes.length < DST_HEADER_BYTES) {
      throw new Error('DST file header is incomplete.');
    }

    const recorder = createStitchRecorder();
    const bit = (byte, pos) => (byte >> pos) & 1;
    let name = '';
    const threads = [];

    const headerText = new TextDecoder('latin1').decode(bytes.subarray(0, DST_HEADER_BYTES));
    headerText.split(/[\r\n]/).forEach(line => {
      const key = line.slice(0, 2);
      const val = line.slice(3).trim();

      if (key === 'LA') {
        name = val.replace(/\0/g, '').trim();
        return;
      }

      if (key === 'TC') {
        const parts = val.split(',').map(part => part.trim());
        if (/^#?[0-9a-f]{6}$/i.test(parts[0])) {
          threads.push({
            color: '#' + parts[0].replace('#', ''),
            name: parts[1] || ''
          });
        }
      }
    });

    for (let i = DST_HEADER_BYTES; i + 2 < bytes.length; i += DST_RECORD_BYTES) {
      const b0 = bytes[i];
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];

      const dx =
        bit(b2, 2) * 81 - bit(b2, 3) * 81 +
        bit(b1, 2) * 27 - bit(b1, 3) * 27 +
        bit(b0, 2) * 9 - bit(b0, 3) * 9 +
        bit(b1, 0) * 3 - bit(b1, 1) * 3 +
        bit(b0, 0) - bit(b0, 1);

      const dy =
        bit(b2, 5) * 81 - bit(b2, 4) * 81 +
        bit(b1, 5) * 27 - bit(b1, 4) * 27 +
        bit(b0, 5) * 9 - bit(b0, 4) * 9 +
        bit(b1, 7) * 3 - bit(b1, 6) * 3 +
        bit(b0, 7) - bit(b0, 6);

      if ((b2 & DST_EOF_MASK) === DST_EOF_MASK) {
        break;
      }

      if ((b2 & DST_COLOR_MASK) === DST_COLOR_MASK) {
        recorder.colorChange(dx, dy);
        continue;
      }

      if ((b2 & DST_SEQUIN_MASK) === DST_SEQUIN_MASK || (b2 & DST_JUMP_MASK) === DST_JUMP_MASK) {
        recorder.move(dx, dy);
        continue;
      }

      recorder.stitch(dx, dy);
    }

    return {
      format: 'DST',
      name,
      threads: threads.length > 0 ? threads : null,
      blocks: recorder.finish()
    };
  }

  function readEXP(bytes) {
    const recorder = createStitchRecorder();
    const signed8 = value => (value > 127 ? value - 256 : value);

    for (let i = 0; i + 1 < bytes.length;) {
      const a = bytes[i];
      const b = bytes[i + 1];
      i += 2;

      if (a !== EXP_ESCAPE) {
        recorder.stitch(signed8(a), signed8(b));
        continue;
      }

      if (i + 1 >= bytes.length) {
        break;
      }

      const dx = signed8(bytes[i]);
      const dy = signed8(bytes[i + 1]);
      i += 2;

      if (b === EXP_ESCAPE) {
        recorder.move(0, 0);
      } else if (b === EXP_CMD_STITCH) {
        recorder.stitch(dx, dy);
      } else if (b === EXP_CMD_MOVE) {
        recorder.move(dx, dy);
      } else if (b === EXP_CMD_COLOR) {
        recorder.colorChange(dx, dy);
      } else {
        break;
      }
    }

    return {
      format: 'EXP',
      name: '',
      threads: null,
      blocks: recorder.finish()
    };
  }

  function readPEC(bytes, offset) {
    if (offset + PEC_COLOR_TABLE_OFFSET + 1 >= bytes.length) {
      throw new Error('PEC data block is truncated.');
    }

    const recorder = createStitchRecorder();
    const signed12 = value => {
      const masked = value & 0xFFF;
      return masked > 0x7FF ? masked - 0x1000 : masked;
    };
    const signed7 = value => (value > 63 ? value - 128 : value);

    const name = new TextDecoder('latin1')
      .decode(bytes.subarray(offset + 3, offset + 19))
      .replace(/\0/g, '')
      .trim();

    const colorCount = bytes[offset + PEC_COLOR_TABLE_OFFSET];
    const colorIndices = Array.from(
      bytes.subarray(offset + 49, offset + 49 + colorCount + 1)
    );

    let cursor = offset + 49 + colorCount + 1 + (PEC_FIXED_PALETTE_BLOCK - colorCount) + PEC_STITCH_HEADER_EXTRA;

    while (cursor + 1 < bytes.length) {
      const v1 = bytes[cursor++];
      let v2 = bytes[cursor++];

      if (v1 === 0xFF && v2 === 0x00) {
        break;
      }

      if (v1 === 0xFE && v2 === 0xB0) {
        cursor++;
        recorder.colorChange();
        continue;
      }

      let isJump = false;
      let isTrim = false;
      let dx;
      let dy;

      if (v1 & 0x80) {
        if (v1 & 0x20) isTrim = true;
        if (v1 & 0x10) isJump = true;
        dx = signed12((v1 << 8) | v2);
        if (cursor >= bytes.length) break;
        v2 = bytes[cursor++];
      } else {
        dx = signed7(v1);
      }

      if (v2 & 0x80) {
        if (v2 & 0x20) isTrim = true;
        if (v2 & 0x10) isJump = true;
        if (cursor >= bytes.length) break;
        dy = signed12((v2 << 8) | bytes[cursor++]);
      } else {
        dy = signed7(v2);
      }

      if (isJump || isTrim) {
        recorder.move(dx, -dy);
      } else {
        recorder.stitch(dx, -dy);
      }
    }

    const threads = colorIndices.map(index => {
      const entry = PEC_PALETTE[index % PEC_PALETTE.length] || [128, 128, 128, 'Unknown'];
      const hex = '#' + entry.slice(0, 3).map(n => n.toString(16).padStart(2, '0')).join('');
      return { color: hex, name: entry[3] };
    });

    return {
      name,
      threads,
      blocks: recorder.finish()
    };
  }

  function readPES(bytes) {
    const signature = new TextDecoder('latin1').decode(bytes.subarray(0, 8));

    if (signature === PEC_HEADER_PREFIX) {
      return Object.assign(readPEC(bytes, 8), { format: 'PEC' });
    }

    if (!signature.startsWith(PES_HEADER_PREFIX)) {
      throw new Error('Not a valid PES or PEC file.');
    }

    const pecOffset = (
      bytes[8] |
      (bytes[9] << 8) |
      (bytes[10] << 16) |
      (bytes[11] << 24)
    ) >>> 0;

    return Object.assign(readPEC(bytes, pecOffset), {
      format: 'PES ' + signature.slice(4)
    });
  }

  function parseEmbroideryFile(fileName, buffer) {
    const bytes = new Uint8Array(buffer);
    const ext = fileName.split('.').pop().toLowerCase();

    if (ext === EmbroideryFormat.DST) return readDST(bytes);
    if (ext === EmbroideryFormat.EXP) return readEXP(bytes);
    if (ext === EmbroideryFormat.PES || ext === EmbroideryFormat.PEC) return readPES(bytes);

    throw new Error(`Unsupported format .${ext} (use DST, EXP, PES, or JSON).`);
  }

  /* ========================================================================
     Graph Conversion, Validation & Illustrative Sample
     ======================================================================== */

  function convertMachineDataToGraph(parsedFile, fileName, readingMode) {
    const isHand = readingMode === ReadingMode.HAND;
    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;

    parsedFile.blocks.forEach(block => {
      block.runs.forEach(run => {
        run.forEach(([x, y]) => {
          xMin = Math.min(xMin, x);
          xMax = Math.max(xMax, x);
          yMin = Math.min(yMin, y);
          yMax = Math.max(yMax, y);
        });
      });
    });

    if (xMin > xMax) {
      throw new Error('The file contains no stitches.');
    }

    const centerX = (xMin + xMax) / 2;
    const centerY = (yMin + yMax) / 2;
    const toCenteredPoint = ([x, y]) => [
      +(x - centerX).toFixed(2),
      +(y - centerY).toFixed(2)
    ];

    const threads = {};
    const steps = [];
    let totalStitches = 0;

    parsedFile.blocks.forEach((block, blockIndex) => {
      const paletteMatch = parsedFile.threads && parsedFile.threads[block.ti];
      const threadMeta = paletteMatch || {
        color: DEFAULT_PALETTE[block.ti % DEFAULT_PALETTE.length],
        name: `Colour ${block.ti + 1}`
      };

      const threadKey = `t${blockIndex}`;
      threads[threadKey] = {
        name: threadMeta.name || `Colour ${block.ti + 1}`,
        color: threadMeta.color,
        width: IMPORT_THREAD_WIDTH_MM,
        material: 'silk'
      };

      const stitches = [];
      const stride = isHand ? 2 : 1;

      block.runs.forEach(run => {
        let isRunStart = true;

        for (let k = 0; k + 1 < run.length; k += stride) {
          const a = run[k];
          const b = run[k + 1];

          if (Math.hypot(b[0] - a[0], b[1] - a[1]) < MIN_SEGMENT_LENGTH_MM) {
            continue;
          }

          const stitch = {
            front: [toCenteredPoint(a), toCenteredPoint(b)],
            certainty: Certainty.UNREVIEWED
          };

          if (isRunStart) {
            stitch.start = true;
            isRunStart = false;
          }

          stitches.push(stitch);
        }
      });

      if (stitches.length === 0) {
        return;
      }

      totalStitches += stitches.length;
      const evidenceSource = parsedFile.credit
        ? `${parsedFile.credit}; file ${fileName}, colour block ${block.ti + 1}`
        : `File ${fileName} (${parsedFile.format}), colour block ${block.ti + 1}`;

      steps.push({
        title: `Colour block ${steps.length + 1}: ${threads[threadKey].name}`,
        technique: isHand ? 'Machine path, read as hand stitching' : 'Machine path',
        thread: threadKey,
        note: isHand
          ? 'Needle holes are taken in working order. Alternate segments are drawn on the back of the ground as hand travels; inspect against the physical object.'
          : 'Every segment between needle holes is drawn on the front, matching machine lockstitch paths; inspect against the physical object.',
        evidence: evidenceSource,
        stitches
      });
    });

    const cleanName = parsedFile.name && parsedFile.name !== 'Untitled' ? parsedFile.name : '';
    const title = parsedFile.title || cleanName || fileName.replace(/\.[^.]+$/, '');
    const widthMm = (xMax - xMin).toFixed(0);
    const heightMm = (yMax - yMin).toFixed(0);

    return {
      title,
      subtitle: `${parsedFile.format} file · ${totalStitches} stitches · ${widthMm} × ${heightMm} mm`,
      units: 'mm',
      source: {
        file: fileName,
        format: parsedFile.format,
        reading: readingMode,
        credit: parsedFile.credit || null,
        ...(parsedFile.creditUrl ? { url: parsedFile.creditUrl } : {}),
        ...(parsedFile.terms ? { terms: parsedFile.terms } : {})
      },
      fabric: {
        width: Math.ceil(xMax - xMin + FABRIC_MARGIN_MM),
        height: Math.ceil(yMax - yMin + FABRIC_MARGIN_MM),
        color: DEFAULT_FABRIC_COLOR
      },
      threads,
      steps
    };
  }

  function validateStitchGraph(graph) {
    if (!graph || typeof graph !== 'object' || Array.isArray(graph)) {
      throw new Error('Root JSON value must be an object.');
    }

    if (!graph.threads || typeof graph.threads !== 'object' || Array.isArray(graph.threads)) {
      throw new Error('Needs a "threads" object.');
    }

    if (!Array.isArray(graph.steps)) {
      throw new Error('Needs a "steps" array.');
    }

    graph.steps.forEach((step, stepIndex) => {
      if (!step || !Array.isArray(step.stitches)) {
        throw new Error(`Step ${stepIndex + 1} has no "stitches" array.`);
      }

      step.stitches.forEach((stitch, stitchIndex) => {
        if (!stitch || !Array.isArray(stitch.front) || stitch.front.length < 2) {
          throw new Error(`Step ${stepIndex + 1}, stitch ${stitchIndex + 1}: "front" needs at least two points.`);
        }

        const validPoints = stitch.front.every(pt =>
          Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])
        );
        if (!validPoints) {
          throw new Error(`Step ${stepIndex + 1}, stitch ${stitchIndex + 1}: invalid coordinate in "front".`);
        }
      });
    });
  }

  function buildIllustrativeSample() {
    const point = (x, y, h) => (
      h == null
        ? [+x.toFixed(2), +y.toFixed(2)]
        : [+x.toFixed(2), +y.toFixed(2), +h.toFixed(2)]
    );
    const flowerCenter = [0, 13];

    const bezier = t => {
      const p0 = [0, -32];
      const p1 = [7, -16];
      const p2 = [0, -1];
      const u = 1 - t;
      return [
        u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
        u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]
      ];
    };

    const stem = [];
    const dt = 0.12;
    for (let t = 0, k = 0; t + dt <= 1.0001; t += dt / 2, k++) {
      const a = bezier(t);
      const b = bezier(Math.min(1, t + dt));
      const offset = k % 2 ? 0.13 : -0.13;
      stem.push({
        front: [point(a[0] + offset, a[1]), point(b[0] + offset, b[1])],
        certainty: Certainty.OBSERVED
      });
    }

    const buildSatinLeaf = (base, tip, width, count, getCertainty) => {
      const axis = [tip[0] - base[0], tip[1] - base[1]];
      const length = Math.hypot(axis[0], axis[1]);
      const dir = [axis[0] / length, axis[1] / length];
      const normal = [-dir[1], dir[0]];
      const stitches = [];
      const slant = 0.7;

      for (let i = 0; i < count; i++) {
        const s = 0.05 + 0.9 * i / (count - 1);
        const w = width * Math.sin(Math.PI * Math.pow(s, 0.8)) + 0.2;
        const mid = [base[0] + axis[0] * s, base[1] + axis[1] * s];
        stitches.push({
          front: [
            point(mid[0] - normal[0] * w - dir[0] * slant, mid[1] - normal[1] * w - dir[1] * slant),
            point(mid[0] + normal[0] * w + dir[0] * slant, mid[1] + normal[1] * w + dir[1] * slant)
          ],
          certainty: getCertainty(s)
        });
      }
      return stitches;
    };

    const leafLeft = buildSatinLeaf([0, -13], [-15, -5], 3.4, 21, () => Certainty.OBSERVED);
    const leafRight = buildSatinLeaf(
      [0.6, -21],
      [14, -14],
      3.2,
      20,
      s => (s > 0.62 ? Certainty.INFERRED : Certainty.OBSERVED)
    );

    const petals = [];
    for (let i = 0; i < 6; i++) {
      const angle = Math.PI / 2 + i * Math.PI / 3;
      const dir = [Math.cos(angle), Math.sin(angle)];
      const ortho = [-dir[1], dir[0]];
      const at = (r, s) => [
        flowerCenter[0] + dir[0] * r + ortho[0] * s,
        flowerCenter[1] + dir[1] * r + ortho[1] * s
      ];

      const loopLen = 8.5;
      const loopWidth = 2.6;
      const innerR = 2.4;
      const cert = i === 4 ? Certainty.INFERRED : Certainty.OBSERVED;

      petals.push({
        front: [
          at(innerR, 0.2),
          at(innerR + loopLen * 0.35, loopWidth * 0.9),
          at(innerR + loopLen * 0.8, loopWidth * 0.7),
          at(innerR + loopLen, 0),
          at(innerR + loopLen * 0.8, -loopWidth * 0.7),
          at(innerR + loopLen * 0.35, -loopWidth * 0.9),
          at(innerR, -0.2)
        ].map(pt => point(...pt)),
        certainty: cert,
        note: 'Loop'
      });

      petals.push({
        front: [
          point(...at(innerR + loopLen - 0.6, 0)),
          point(...at(innerR + loopLen + 0.15, 0), 0.8),
          point(...at(innerR + loopLen + 0.9, 0))
        ],
        certainty: cert,
        note: 'Tie over loop tip'
      });
    }

    const knotCenters = [
      [0, 0], [1.5, 0.6], [-1.4, 0.8], [0.5, -1.4],
      [-0.8, -1.2], [1.6, -0.8], [-1.7, -0.4]
    ];
    const knots = knotCenters.map(([kx, ky], idx) => {
      const center = [flowerCenter[0] + kx, flowerCenter[1] + ky];
      const pts = [point(center[0] + 0.4, center[1])];
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI * 4;
        pts.push(point(center[0] + 0.42 * Math.cos(a), center[1] + 0.42 * Math.sin(a), 0.35 + 0.045 * k));
      }
      pts.push(point(center[0] + 0.05, center[1] + 0.3));
      return {
        front: pts,
        certainty: idx < 5 ? Certainty.INFERRED : Certainty.HYPOTHESIS
      };
    });

    const ringRadius = 13.2;
    const arcPoints = (degStart, degEnd, radius) => {
      const out = [];
      const segments = Math.ceil(Math.abs(degEnd - degStart) / 6);
      for (let i = 0; i <= segments; i++) {
        const rad = ((degStart + (degEnd - degStart) * i / segments) * Math.PI) / 180;
        out.push(point(flowerCenter[0] + radius * Math.cos(rad), flowerCenter[1] + radius * Math.sin(rad)));
      }
      return out;
    };

    const laidGold = [
      { front: arcPoints(-90, 160, ringRadius), certainty: Certainty.OBSERVED },
      {
        front: arcPoints(160, 268, ringRadius),
        certainty: Certainty.HYPOTHESIS,
        start: true,
        note: 'Lost section, continued by symmetry'
      }
    ];

    const couchingTacks = [];
    for (let deg = -84; deg <= 264; deg += 10) {
      const rad = (deg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      let cert = Certainty.OBSERVED;
      if (deg > 160) {
        cert = Certainty.HYPOTHESIS;
      } else if (deg >= 55 && deg <= 85) {
        cert = Certainty.INFERRED;
      }

      couchingTacks.push({
        front: [
          point(flowerCenter[0] + (ringRadius - 0.9) * cos, flowerCenter[1] + (ringRadius - 0.9) * sin),
          point(flowerCenter[0] + ringRadius * cos, flowerCenter[1] + ringRadius * sin, 1.05),
          point(flowerCenter[0] + (ringRadius + 0.9) * cos, flowerCenter[1] + (ringRadius + 0.9) * sin)
        ],
        certainty: cert
      });
    }

    return {
      title: 'Flower sprig, reconstruction',
      subtitle: 'Illustrative sample · 7 steps',
      units: 'mm',
      fabric: { width: 90, height: 90, color: DEFAULT_FABRIC_COLOR },
      threads: {
        stem: { name: 'Silk floss, dark green', color: '#3f5a2e', width: 0.6, material: 'silk' },
        leaf: { name: 'Silk floss, sage green', color: '#6f8a45', width: 0.55, material: 'silk' },
        petal: { name: 'Silk floss, madder red', color: '#a8433b', width: 0.6, material: 'silk' },
        knot: { name: 'Silk floss, ochre', color: '#cf9a33', width: 0.65, material: 'silk' },
        gold: { name: 'Gilt membrane thread', color: '#e0b257', width: 0.9, material: 'metal' },
        couch: { name: 'Silk, red (couching)', color: '#8a2626', width: 0.22, material: 'silk' }
      },
      steps: [
        {
          title: 'Stem',
          technique: 'Stem stitch',
          thread: 'stem',
          note: 'Worked from the base upwards. Each stitch comes up halfway along the previous one, always on the same side, giving the twisted rope line.',
          evidence: 'Front F-03 under raking light; back B-03 shows short diagonal travels.',
          stitches: stem
        },
        {
          title: 'Left leaf',
          technique: 'Slanted satin stitch',
          thread: 'leaf',
          note: 'Stitches slant about 20° to the vein and are worked base to tip, with long travels on the back (true satin, not surface satin).',
          evidence: 'RTI set 2, normal map; back B-05.',
          stitches: leafLeft
        },
        {
          title: 'Right leaf',
          technique: 'Slanted satin stitch',
          thread: 'leaf',
          note: 'Same technique as the left leaf. The tip is abraded: the last stitches are inferred from needle holes left in the ground.',
          evidence: 'Macro M-11: needle holes at about 0.7 mm pitch.',
          stitches: leafRight
        },
        {
          title: 'Petals',
          technique: 'Detached chain (lazy daisy)',
          thread: 'petal',
          note: 'Six loops, each tied at the tip with one small stitch. The lower-right petal is worn; its loop shape is inferred from the surviving tie.',
          evidence: 'Photogrammetry mesh P-1; macro M-14.',
          stitches: petals
        },
        {
          title: 'Flower centre',
          technique: 'French knots, two wraps',
          thread: 'knot',
          note: 'Heavily worn. Five knot positions are read from holes; two more are a hypothesis added to match the density of comparable pieces.',
          evidence: 'Macro M-15; comparison with object ref. C-2.',
          stitches: knots
        },
        {
          title: 'Gold outline',
          technique: 'Laid metal thread',
          thread: 'gold',
          note: 'A single pass of gilt membrane thread, ends plunged to the back. The lower-left arc is lost; its course is a hypothesis based on symmetry.',
          evidence: 'Front F-01; XRF spot reading confirms gilding.',
          stitches: laidGold
        },
        {
          title: 'Couching',
          technique: 'Couching',
          thread: 'couch',
          note: 'Red silk tying stitches roughly every 2.3 mm. Pitch measured on the surviving arc and extended into the lost area.',
          evidence: 'Macro M-20; back B-01 shows only the couching silk.',
          stitches: couchingTacks
        }
      ]
    };
  }

  /* ========================================================================
     DOM Helpers & Application State
     ======================================================================== */

  const $ = selector => document.querySelector(selector);

  const appState = {
    data: null,
    flatStitches: [],
    stepStartIndices: [],
    stepGroups: [],
    sceneGroup: null,
    fabricMesh: null,
    progress: 0,
    playing: false,
    lastAppliedProgress: -1,
    partialStitch: null,
    selectedItem: null,
    shownStepIndex: -1,
    cameraPresets: {},
    lastBounds: null,
    cameraAnimation: null,
    parsedSource: null,
    parsedFileName: '',
    activeLoadToken: 0,
    dragDepth: 0,
    options: {
      focusCurrentStep: true,
      colorByCertainty: false,
      translucentGround: false,
      showBackTravels: true,
      speedStitchesPerSec: 2,
      readingMode: ReadingMode.HAND
    }
  };

  /* ========================================================================
     3D Engine (Three.js)
     ======================================================================== */

  const stageEl = $('#stage');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stageEl.prepend(renderer.domElement);
  $('#load').remove();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(STAGE_BG_COLOR);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 2000);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.addEventListener('start', () => {
    // Yield immediately when the user drags/zooms during a preset transition.
    appState.cameraAnimation = null;
  });

  // Procedural studio environment map for realistic silk & metallic reflections.
  (function initEnvironment() {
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
    envTex.encoding = THREE.sRGBEncoding;
    scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(envTex).texture;
    envTex.dispose();
  })();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a3a, 0.2));

  const keyLight = new THREE.DirectionalLight(0xfff4e6, 0.85);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight, keyLight.target);

  const undersideLight = new THREE.DirectionalLight(0xffffff, 0.5);
  scene.add(undersideLight);

  const UNIT_CYLINDER = new THREE.CylinderGeometry(1, 1, 1, TUBE_RADIAL_SEGMENTS, 1, false);
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const tmpMatrix = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpPoint = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  const toWorldVec = (x, y, h) => new THREE.Vector3(x, h, -y);

  function composeSegmentMatrix(a, b, radius) {
    tmpDir.subVectors(b, a);
    const len = Math.max(tmpDir.length(), 1e-4);
    tmpDir.divideScalar(len);
    tmpQuat.setFromUnitVectors(Y_AXIS, tmpDir);
    tmpMid.addVectors(a, b).multiplyScalar(0.5);
    tmpScale.set(radius, len + radius * 0.4, radius);
    return tmpMatrix.compose(tmpMid, tmpQuat, tmpScale);
  }

  function createLinenTexture(color) {
    const canvas = document.createElement('canvas');
    canvas.width = LINEN_TEXTURE_SIZE;
    canvas.height = LINEN_TEXTURE_SIZE;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, LINEN_TEXTURE_SIZE, LINEN_TEXTURE_SIZE);

    const cell = LINEN_TEXTURE_SIZE / LINEN_WEAVE_CELLS;
    for (let i = 0; i < LINEN_WEAVE_CELLS; i++) {
      for (let j = 0; j < LINEN_WEAVE_CELLS; j++) {
        const isWarp = (i + j) % 2 === 1;
        const alpha = 0.05 + Math.random() * 0.07;
        ctx.fillStyle = isWarp ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
        if (isWarp) {
          ctx.fillRect(i * cell + 1.5, j * cell, cell - 3, cell);
        } else {
          ctx.fillRect(i * cell, j * cell + 1.5, cell, cell - 3);
        }
      }
    }

    for (let k = 0; k < 36; k++) {
      ctx.strokeStyle = `rgba(60,40,10,${Math.random() * 0.07})`;
      ctx.lineWidth = 1 + Math.random() * 3;
      const y = Math.random() * LINEN_TEXTURE_SIZE;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LINEN_TEXTURE_SIZE, y + Math.random() * 4 - 2);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return texture;
  }

  function createFrontTubeCurve(points, radius) {
    const vectors = [];
    const lastIdx = points.length - 1;
    const dip = -radius * 0.7;
    const lift = radius * 1.15;

    points.forEach((pt, idx) => {
      const h = pt[2] != null ? pt[2] : lift;
      if (idx === 0) {
        vectors.push(toWorldVec(pt[0], pt[1], dip));
        vectors.push(toWorldVec(pt[0], pt[1], Math.min(h, lift)));
      } else if (idx === lastIdx) {
        vectors.push(toWorldVec(pt[0], pt[1], Math.min(h, lift)));
        vectors.push(toWorldVec(pt[0], pt[1], dip));
      } else {
        vectors.push(toWorldVec(pt[0], pt[1], h));
      }
    });

    return new THREE.CatmullRomCurve3(vectors, false, 'centripetal');
  }

  const needleMesh = (function createNeedle() {
    const group = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({
      color: 0xd8dde3,
      metalness: 1,
      roughness: 0.22
    });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 15, 12), steel);
    shaft.position.y = 8.1;

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.2, 12), steel);
    tip.rotation.x = Math.PI;
    tip.position.y = 0.6;

    shaft.castShadow = true;
    tip.castShadow = true;
    group.add(shaft, tip);
    group.visible = false;
    scene.add(group);
    return group;
  })();

  function setMaterialOpacity(material, opacity) {
    material.opacity = opacity;
    material.transparent = opacity < 1;
    material.depthWrite = opacity >= 1;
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

  function disposeCurrentSceneGroup() {
    if (!appState.sceneGroup) {
      return;
    }

    appState.sceneGroup.traverse(obj => {
      if (obj.geometry && obj.geometry !== UNIT_CYLINDER) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        if (obj.material.map) {
          obj.material.map.dispose();
        }
        obj.material.dispose();
      }
      if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
        obj.dispose();
      }
    });

    scene.remove(appState.sceneGroup);
    appState.sceneGroup = null;
  }

  function buildScene(graph, buildMode) {
    disposeCurrentSceneGroup();

    appState.data = graph;
    appState.sceneGroup = new THREE.Group();
    scene.add(appState.sceneGroup);

    appState.flatStitches = [];
    appState.stepStartIndices = [];
    appState.stepGroups = [];
    appState.partialStitch = null;
    appState.selectedItem = null;

    const fabricW = (graph.fabric && graph.fabric.width) || DEFAULT_FABRIC_SIZE_MM;
    const fabricH = (graph.fabric && graph.fabric.height) || DEFAULT_FABRIC_SIZE_MM;
    const linenTex = createLinenTexture((graph.fabric && graph.fabric.color) || DEFAULT_FABRIC_COLOR);
    linenTex.repeat.set(fabricW / 16, fabricH / 16);

    appState.fabricMesh = new THREE.Mesh(
      new THREE.BoxGeometry(fabricW, 0.3, fabricH),
      new THREE.MeshStandardMaterial({
        map: linenTex,
        roughness: 0.95,
        transparent: true,
        envMapIntensity: 0.3
      })
    );
    appState.fabricMesh.position.y = -0.15;
    appState.fabricMesh.receiveShadow = true;
    appState.sceneGroup.add(appState.fabricMesh);

    const totalStitches = graph.steps.reduce((sum, step) => sum + step.stitches.length, 0);
    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;

    graph.steps.forEach((step, stepIndex) => {
      appState.stepStartIndices.push(appState.flatStitches.length);
      const stepGroup = {
        si: stepIndex,
        segmentsByCert: {},
        backItems: [],
        tubes: [],
        segmentMeshes: [],
        backMesh: null
      };
      appState.stepGroups.push(stepGroup);

      let prevStitch = null;

      step.stitches.forEach((stitch, localIndex) => {
        const threadKey = stitch.thread || step.thread;
        const thread = graph.threads[threadKey] || { color: '#999999', width: DEFAULT_THREAD_WIDTH_MM };
        const radius = (thread.width || DEFAULT_THREAD_WIDTH_MM) / 2;
        const flatIndex = appState.flatStitches.length;
        const cert = CERTAINTY_META[stitch.certainty] ? stitch.certainty : Certainty.OBSERVED;

        const item = {
          st: stitch,
          s: step,
          si: stepIndex,
          k: localIndex,
          tk: threadKey,
          th: thread,
          r: radius,
          idx: flatIndex,
          cert
        };

        stitch.front.forEach(([px, py]) => {
          xMin = Math.min(xMin, px);
          xMax = Math.max(xMax, px);
          yMin = Math.min(yMin, py);
          yMax = Math.max(yMax, py);
        });

        if (stitch.front.length === 2) {
          // Slight progressive z-lift prevents coplanar z-fighting on overlapping stitches.
          const layerLift = radius * 0.55 + (0.3 * flatIndex) / Math.max(1, totalStitches);
          const [ptA, ptB] = stitch.front;
          item.kind = 'seg';
          item.A = toWorldVec(ptA[0], ptA[1], layerLift);
          item.B = toWorldVec(ptB[0], ptB[1], layerLift);

          if (!stepGroup.segmentsByCert[cert]) {
            stepGroup.segmentsByCert[cert] = [];
          }
          stepGroup.segmentsByCert[cert].push(item);
        } else {
          item.kind = 'tube';
          item.curve = createFrontTubeCurve(stitch.front, radius);
          item.tubularSegments = Math.max(8, Math.min(220, Math.ceil(item.curve.getLength() / 0.22)));
          item.mesh = new THREE.Mesh(
            new THREE.TubeGeometry(item.curve, item.tubularSegments, radius, TUBE_RADIAL_SEGMENTS, false),
            new THREE.MeshStandardMaterial()
          );
          item.mesh.castShadow = true;
          item.mesh.userData.items = [item];
          appState.sceneGroup.add(item.mesh);
          stepGroup.tubes.push(item);
        }

        if (prevStitch && !stitch.start && prevStitch.tk === threadKey) {
          const prevEnd = prevStitch.end;
          const nextStart = stitch.front[0];
          if (Math.hypot(prevEnd[0] - nextStart[0], prevEnd[1] - nextStart[1]) > MIN_SEGMENT_LENGTH_MM) {
            item.back = {
              A: toWorldVec(prevEnd[0], prevEnd[1], -0.3 - radius * 0.6),
              B: toWorldVec(nextStart[0], nextStart[1], -0.3 - radius * 0.6)
            };
            stepGroup.backItems.push(item);
          }
        }

        appState.flatStitches.push(item);
        prevStitch = {
          end: stitch.front[stitch.front.length - 1],
          tk: threadKey
        };
      });

      for (const certKey in stepGroup.segmentsByCert) {
        const items = stepGroup.segmentsByCert[certKey];
        const mesh = new THREE.InstancedMesh(UNIT_CYLINDER, new THREE.MeshStandardMaterial(), items.length);

        items.forEach((item, instanceIdx) => {
          item.mesh = mesh;
          item.j = instanceIdx;
          mesh.setMatrixAt(instanceIdx, composeSegmentMatrix(item.A, item.B, item.r));
          mesh.setColorAt(instanceIdx, tmpColor.set('#ffffff'));
        });

        mesh.castShadow = true;
        mesh.count = 0;
        mesh.userData.items = items;
        mesh.userData.metal = (graph.threads[step.thread] || {}).material === 'metal';
        appState.sceneGroup.add(mesh);
        stepGroup.segmentMeshes.push({
          mesh,
          cert: certKey,
          idxs: Int32Array.from(items, item => item.idx)
        });
      }

      if (stepGroup.backItems.length > 0) {
        const backMesh = new THREE.InstancedMesh(
          UNIT_CYLINDER,
          new THREE.MeshStandardMaterial({ roughness: 0.6 }),
          stepGroup.backItems.length
        );

        stepGroup.backItems.forEach((item, instanceIdx) => {
          backMesh.setMatrixAt(instanceIdx, composeSegmentMatrix(item.back.A, item.back.B, item.r * 0.85));
          backMesh.setColorAt(instanceIdx, tmpColor.set('#ffffff'));
        });

        backMesh.castShadow = true;
        backMesh.count = 0;
        backMesh.userData.items = stepGroup.backItems;
        backMesh.userData.back = true;
        appState.sceneGroup.add(backMesh);
        stepGroup.backMesh = {
          mesh: backMesh,
          idxs: Int32Array.from(stepGroup.backItems, item => item.idx)
        };
      }
    });

    appState.stepStartIndices.push(appState.flatStitches.length);
    appState.lastBounds = { fabricW, fabricH, xMin, xMax, yMin, yMax };

    if (buildMode === BuildMode.RESET_CAMERA) {
      resetCameraForBounds(fabricW, fabricH, xMin, xMax, yMin, yMax);
      appState.progress = 0;
    }

    appState.progress = Math.min(appState.progress, appState.flatStitches.length);
    updateHeaderAndMetadata(graph);
    buildStepNavigation();
    paintScene();
    appState.lastAppliedProgress = -1;
    selectStitch(null);
    applyPlaybackProgress(true);
  }

  function resetCameraForBounds(fabricW, fabricH, xMin, xMax, yMin, yMax) {
    const size = Math.max(fabricW, fabricH);
    const centerX = xMin < xMax ? (xMin + xMax) / 2 : 0;
    const centerY = xMin < xMax ? (yMin + yMax) / 2 : 0;

    controls.target.set(centerX, 0, -centerY);
    appState.cameraPresets = {
      [CameraView.FRONT]: [0, size * 1.02, size * 0.8],
      [CameraView.BACK]: [0, -size * 1.02, size * 0.8],
      [CameraView.TOP]: [0, size * 2, 0.01]
    };

    camera.position
      .set(centerX, 0, -centerY)
      .add(new THREE.Vector3(...appState.cameraPresets[CameraView.FRONT]));
    camera.near = size / 300;
    camera.far = size * 30;
    camera.updateProjectionMatrix();
    controls.maxDistance = size * 5;

    keyLight.position.set(-size * 0.5, size * 0.9, size * 0.4);
    keyLight.target.position.set(0, 0, 0);
    Object.assign(keyLight.shadow.camera, {
      left: -size * 0.6,
      right: size * 0.6,
      top: size * 0.6,
      bottom: -size * 0.6,
      near: 1,
      far: size * 3
    });
    keyLight.shadow.camera.updateProjectionMatrix();

    undersideLight.position.set(size * 0.3, -size * 0.9, -size * 0.2);
    needleMesh.scale.setScalar(Math.max(1, size / 90));

    document.querySelectorAll('.camera-group button[data-v]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.v === CameraView.FRONT));
    });
  }

  function resolveItemColor(item) {
    return appState.options.colorByCertainty
      ? CERTAINTY_META[item.cert].color
      : item.th.color;
  }

  function paintSingleItem(item, isHighlighted) {
    const color = isHighlighted ? HIGHLIGHT_COLOR : resolveItemColor(item);
    if (item.kind === 'seg') {
      item.mesh.setColorAt(item.j, tmpColor.set(color));
      item.mesh.instanceColor.needsUpdate = true;
      return;
    }

    item.mesh.material.color.set(color);
    item.mesh.material.emissive.set(isHighlighted ? 0x553300 : 0x000000);
  }

  function paintScene() {
    for (const stepGroup of appState.stepGroups) {
      for (const segGroup of stepGroup.segmentMeshes) {
        const mesh = segGroup.mesh;
        const isMetal = mesh.userData.metal && !appState.options.colorByCertainty;
        Object.assign(mesh.material, {
          metalness: isMetal ? 0.95 : 0,
          roughness: isMetal ? 0.28 : 0.5,
          envMapIntensity: isMetal ? 1.1 : 0.3
        });

        mesh.userData.items.forEach((item, j) => {
          mesh.setColorAt(j, tmpColor.set(resolveItemColor(item)));
        });
        mesh.instanceColor.needsUpdate = true;
      }

      if (stepGroup.backMesh) {
        const backMesh = stepGroup.backMesh.mesh;
        backMesh.userData.items.forEach((item, j) => {
          backMesh.setColorAt(j, tmpColor.set(resolveItemColor(item)).multiplyScalar(0.7));
        });
        backMesh.instanceColor.needsUpdate = true;
      }

      for (const item of stepGroup.tubes) {
        const isMetal = item.th.material === 'metal' && !appState.options.colorByCertainty;
        Object.assign(item.mesh.material, {
          metalness: isMetal ? 0.95 : 0,
          roughness: isMetal ? 0.28 : 0.5,
          envMapIntensity: isMetal ? 1.1 : 0.3
        });
        item.mesh.material.color.set(resolveItemColor(item));
      }
    }

    if (appState.selectedItem) {
      paintSingleItem(appState.selectedItem, true);
    }

    if (appState.fabricMesh) {
      setMaterialOpacity(appState.fabricMesh.material, appState.options.translucentGround ? 0.35 : 1);
    }
    appState.lastAppliedProgress = -1;
  }

  function stepIndexOfStitch(flatIndex) {
    const starts = appState.stepStartIndices;
    for (let s = 0; s < starts.length - 1; s++) {
      if (flatIndex < starts[s + 1]) {
        return s;
      }
    }
    return Math.max(0, starts.length - 2);
  }

  function applyPlaybackProgress(force) {
    if (!force && appState.progress === appState.lastAppliedProgress) {
      return;
    }

    appState.lastAppliedProgress = appState.progress;
    const total = appState.flatStitches.length;
    const floorProgress = Math.floor(appState.progress);
    const frac = appState.progress - floorProgress;
    const currentItem = floorProgress < total && frac > 0 ? appState.flatStitches[floorProgress] : null;
    const currentStep = stepIndexOfStitch(Math.max(0, Math.min(total - 1, floorProgress)));

    if (appState.partialStitch && appState.partialStitch !== currentItem && appState.partialStitch.kind === 'seg') {
      const prev = appState.partialStitch;
      prev.mesh.setMatrixAt(prev.j, composeSegmentMatrix(prev.A, prev.B, prev.r));
      prev.mesh.instanceMatrix.needsUpdate = true;
    }

    for (const stepGroup of appState.stepGroups) {
      const stepOpacity = appState.options.focusCurrentStep && stepGroup.si !== currentStep ? 0.28 : 1;

      for (const segGroup of stepGroup.segmentMeshes) {
        segGroup.mesh.count = lowerBound(segGroup.idxs, appState.progress);
        setMaterialOpacity(segGroup.mesh.material, CERTAINTY_META[segGroup.cert].opacity * stepOpacity);
      }

      if (stepGroup.backMesh) {
        stepGroup.backMesh.mesh.count = lowerBound(stepGroup.backMesh.idxs, appState.progress);
        stepGroup.backMesh.mesh.visible = appState.options.showBackTravels;
        setMaterialOpacity(stepGroup.backMesh.mesh.material, stepOpacity);
      }

      for (const item of stepGroup.tubes) {
        const fill = appState.progress >= item.idx + 1
          ? 1
          : appState.progress > item.idx
            ? appState.progress - item.idx
            : 0;
        item.mesh.visible = fill > 0;
        item.mesh.geometry.setDrawRange(
          0,
          fill >= 1 ? Infinity : Math.floor(fill * item.tubularSegments) * TUBE_INDICES_PER_SEGMENT
        );
        setMaterialOpacity(item.mesh.material, CERTAINTY_META[item.cert].opacity * stepOpacity);
      }
    }

    appState.partialStitch = currentItem;

    if (currentItem) {
      let needlePos;
      let tangent;

      if (currentItem.kind === 'seg') {
        tmpPoint.lerpVectors(currentItem.A, currentItem.B, frac);
        currentItem.mesh.setMatrixAt(currentItem.j, composeSegmentMatrix(currentItem.A, tmpPoint, currentItem.r));
        currentItem.mesh.instanceMatrix.needsUpdate = true;
        needlePos = tmpPoint.clone();
        tangent = currentItem.B.clone().sub(currentItem.A).normalize();
      } else {
        const clampedT = Math.min(0.999, frac);
        needlePos = currentItem.curve.getPointAt(clampedT);
        tangent = currentItem.curve.getTangentAt(clampedT);
      }

      needleMesh.position.copy(needlePos);
      needleMesh.quaternion.setFromUnitVectors(
        Y_AXIS,
        tangent.negate().multiplyScalar(0.6).add(Y_AXIS).normalize()
      );
      needleMesh.visible = true;
    } else {
      needleMesh.visible = false;
    }

    $('#tl').value = appState.progress;
    $('#count').textContent = `Stitch ${Math.min(total, Math.ceil(appState.progress))} / ${total}`;
    renderStepDetails(currentStep);
  }

  /* ========================================================================
     UI Updates & Selection
     ======================================================================== */

  function updateHeaderAndMetadata(graph) {
    $('#title').textContent = graph.title || 'Untitled reconstruction';
    $('#sub').textContent = (graph.subtitle ? `${graph.subtitle} · ` : '') + 'Drag to orbit · Scroll or pinch to zoom · Tap or click a stitch';
    $('#tl').max = appState.flatStitches.length;

    const jsonString = JSON.stringify(graph);
    const jsonEditor = $('#json');
    if (jsonString.length < MAX_INLINE_JSON_CHARS) {
      jsonEditor.value = JSON.stringify(graph, null, 1);
      jsonEditor.placeholder = '';
    } else {
      jsonEditor.value = '';
      jsonEditor.placeholder = `This stitch graph is ${(jsonString.length / 1024).toFixed(0)} KB, too large to preview inline. Use Copy or Export to download it.`;
    }

    $('#sampleNote').textContent = graph.source
      ? `Showing ${graph.source.file}: ${appState.flatStitches.length} stitches in ${graph.steps.length} colour blocks (${graph.source.reading} reading). Every stitch starts as “not yet reviewed”; click any stitch to annotate.`
      : 'The flower sprig is an illustrative sample, not a digitized museum object.';
  }

  function renderStepDetails(stepIndex) {
    const step = appState.data && appState.data.steps[stepIndex];
    if (!step) {
      appState.shownStepIndex = -1;
      $('#stepK').textContent = 'No steps';
      $('#stepT').textContent = '—';
      $('#stepTech').textContent = '';
      $('#stepSw').style.background = '#64748b';
      $('#stepThread').textContent = '';
      $('#stepNote').textContent = '';
      $('#stepEv').textContent = '';
      $('#stepEv').style.display = 'none';
      $('#legend').textContent = '';
      return;
    }

    const starts = appState.stepStartIndices;
    const stepItems = appState.flatStitches.slice(starts[stepIndex], starts[stepIndex + 1]);

    if (stepIndex !== appState.shownStepIndex) {
      appState.shownStepIndex = stepIndex;
      $('#stepK').textContent = `Step ${stepIndex + 1} of ${appState.data.steps.length} · ${stepItems.length} stitches`;
      $('#stepT').textContent = step.title || '';
      $('#stepTech').textContent = step.technique || '';

      const thread = appState.data.threads[step.thread] || {};
      $('#stepSw').style.background = thread.color || '#64748b';
      $('#stepThread').textContent = thread.name || step.thread || '';
      $('#stepNote').textContent = step.note || '';

      const evEl = $('#stepEv');
      evEl.textContent = step.evidence ? `Evidence: ${step.evidence}` : '';
      evEl.style.display = step.evidence ? '' : 'none';

      const legendEl = $('#legend');
      legendEl.textContent = '';
      const counts = {};
      stepItems.forEach(item => {
        counts[item.cert] = (counts[item.cert] || 0) + 1;
      });

      const bar = document.createElement('div');
      bar.className = 'certainty-bar';
      bar.setAttribute('role', 'img');
      const summaryParts = [];

      for (const key in CERTAINTY_META) {
        if (key === Certainty.UNREVIEWED && !counts[key]) {
          continue;
        }

        const count = counts[key] || 0;
        summaryParts.push(`${count} ${CERTAINTY_META[key].label.toLowerCase()}`);

        const row = document.createElement('div');
        row.className = 'certainty-row';
        const swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.setAttribute('aria-hidden', 'true');
        swatch.style.background = CERTAINTY_META[key].color;

        const label = document.createElement('b');
        label.textContent = CERTAINTY_META[key].label;

        const countSpan = document.createElement('span');
        countSpan.textContent = String(count);

        row.append(swatch, label, countSpan);
        legendEl.append(row);

        if (count) {
          const segment = document.createElement('i');
          segment.style.cssText = `flex:${count};background:${CERTAINTY_META[key].color}`;
          bar.append(segment);
        }
      }

      bar.setAttribute('aria-label', `Certainty breakdown: ${summaryParts.join(', ')}`);
      legendEl.append(bar);
      document.querySelectorAll('#steps button').forEach((btn, idx) => {
        const isCurrent = idx === stepIndex;
        btn.classList.toggle('cur', isCurrent);
        if (isCurrent) {
          btn.setAttribute('aria-current', 'step');
        } else {
          btn.removeAttribute('aria-current');
        }
      });
    }

    document.querySelectorAll('#ticks button').forEach((btn, idx) => {
      const isCurrent = idx === stepIndex;
      btn.classList.toggle('cur', isCurrent);
      btn.classList.toggle('done', appState.progress >= starts[idx + 1]);
      if (isCurrent) {
        btn.setAttribute('aria-current', 'step');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
  }

  function buildStepNavigation() {
    const listEl = $('#steps');
    const ticksEl = $('#ticks');
    listEl.textContent = '';
    ticksEl.textContent = '';
    appState.shownStepIndex = -1;

    appState.data.steps.forEach((step, idx) => {
      const stitchCount = appState.stepStartIndices[idx + 1] - appState.stepStartIndices[idx];

      const li = document.createElement('li');
      const stepBtn = document.createElement('button');
      stepBtn.type = 'button';

      const numSpan = document.createElement('span');
      numSpan.className = 'step-num';
      numSpan.textContent = String(idx + 1);

      const titleSpan = document.createElement('span');
      titleSpan.className = 'step-name';
      titleSpan.textContent = step.title || 'Step';
      const techSmall = document.createElement('small');
      techSmall.textContent = step.technique || '';
      titleSpan.append(techSmall);

      const countSpan = document.createElement('span');
      countSpan.className = 'step-count';
      countSpan.textContent = String(stitchCount);

      stepBtn.append(numSpan, titleSpan, countSpan);
      stepBtn.onclick = () => jumpToStep(idx);
      li.append(stepBtn);
      listEl.append(li);

      const tickBtn = document.createElement('button');
      tickBtn.type = 'button';
      tickBtn.style.flexGrow = String(Math.max(1, stitchCount));
      tickBtn.title = `${idx + 1}. ${step.title || ''}`;
      tickBtn.setAttribute('aria-label', `Jump to step ${idx + 1}: ${step.title || 'Step'} (${stitchCount} stitches)`);
      tickBtn.textContent = step.title || '';
      tickBtn.onclick = () => jumpToStep(idx);
      ticksEl.append(tickBtn);
    });
  }

  function jumpToStep(stepIndex) {
    setPlaying(false);
    const clamped = Math.max(0, Math.min(stepIndex, appState.stepStartIndices.length - 2));
    appState.progress = appState.stepStartIndices[clamped] || 0;
    applyPlaybackProgress(false);
  }

  function setPlaying(shouldPlay) {
    appState.playing = shouldPlay && appState.flatStitches.length > 0;
    if (appState.playing && appState.progress >= appState.flatStitches.length) {
      appState.progress = 0;
    }
    $('#playLabel').textContent = appState.playing ? 'Pause' : 'Play';
    $('#play').setAttribute('aria-label', appState.playing ? 'Pause playback' : 'Play playback');
    $('#playIconPlay').hidden = appState.playing;
    $('#playIconPause').hidden = !appState.playing;
  }

  function selectStitch(item) {
    const bodyEl = $('#selBody');
    const actionsEl = $('#selAct');
    bodyEl.textContent = '';
    actionsEl.textContent = '';

    if (appState.selectedItem) {
      paintSingleItem(appState.selectedItem, false);
    }
    appState.selectedItem = item || null;

    if (!appState.selectedItem) {
      bodyEl.className = 'selected-empty';
      bodyEl.textContent = 'Tap or click any stitch in the 3D view to inspect and annotate its record.';
      actionsEl.hidden = true;
      return;
    }

    bodyEl.className = '';
    const sel = appState.selectedItem;
    paintSingleItem(sel, true);

    const lengthMm = sel.st.front.reduce(
      (sum, pt, idx, arr) => (idx ? sum + Math.hypot(pt[0] - arr[idx - 1][0], pt[1] - arr[idx - 1][1]) : 0),
      0
    );

    const dl = document.createElement('dl');
    dl.className = 'selected-grid';
    const rows = [
      ['Stitch', `#${sel.idx + 1} (step ${sel.si + 1}, no. ${sel.k + 1})`],
      ['Technique', sel.s.technique || '—'],
      ['Thread', sel.th.name || sel.tk],
      ['Length', `${lengthMm.toFixed(1)} mm`],
      ['Certainty', CERTAINTY_META[sel.cert].label]
    ];
    if (sel.st.note) {
      rows.push(['Note', sel.st.note]);
    }

    rows.forEach(([key, val]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = key;
      dd.textContent = val;
      dl.append(dt, dd);
    });
    bodyEl.append(dl);

    const stitchHeading = document.createElement('span');
    stitchHeading.className = 'action-heading';
    stitchHeading.textContent = 'Mark this stitch as:';
    actionsEl.append(stitchHeading);

    EDITABLE_CERTAINTIES.forEach(certKey => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.setAttribute('aria-hidden', 'true');
      sw.style.background = CERTAINTY_META[certKey].color;
      btn.append(sw, CERTAINTY_META[certKey].label);
      btn.setAttribute('aria-pressed', String(sel.cert === certKey));
      btn.onclick = () => markCertainty(certKey, MarkScope.SINGLE_STITCH);
      actionsEl.append(btn);
    });

    const stepHeading = document.createElement('span');
    stepHeading.className = 'action-heading';
    stepHeading.textContent = 'Or mark the entire step:';
    actionsEl.append(stepHeading);

    EDITABLE_CERTAINTIES.forEach(certKey => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `${CERTAINTY_META[certKey].label} (step)`;
      btn.onclick = () => markCertainty(certKey, MarkScope.WHOLE_STEP);
      actionsEl.append(btn);
    });

    actionsEl.hidden = false;
  }

  function markCertainty(certKey, scope) {
    if (!appState.selectedItem) {
      return;
    }

    const selectedIdx = appState.selectedItem.idx;
    if (scope === MarkScope.WHOLE_STEP) {
      appState.selectedItem.s.stitches.forEach(st => {
        st.certainty = certKey;
      });
    } else {
      appState.selectedItem.st.certainty = certKey;
    }

    buildScene(appState.data, BuildMode.KEEP_CAMERA);
    selectStitch(appState.flatStitches[selectedIdx] || null);
  }

  /* ========================================================================
     Raycasting & Picking
     ======================================================================== */

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const activePointers = new Set();
  let pointerDownCoords = null;
  let wasMultiTouchGesture = false;

  function pickStitchAtClientPoint(clientX, clientY) {
    if (!appState.sceneGroup) {
      return;
    }

    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointerNdc, camera);

    const pickables = [];
    appState.sceneGroup.traverse(obj => {
      if (obj.userData.items && obj.visible && (!obj.isInstancedMesh || obj.count > 0)) {
        pickables.push(obj);
      }
    });

    // Include opaque linen ground so back-side travels cannot be clicked through it.
    if (appState.fabricMesh && !appState.options.translucentGround) {
      pickables.push(appState.fabricMesh);
    }

    const hits = raycaster.intersectObjects(pickables);
    if (hits.length === 0 || hits[0].object === appState.fabricMesh) {
      selectStitch(null);
      return;
    }

    const hit = hits[0];
    const items = hit.object.userData.items;
    const itemIndex = hit.instanceId != null ? hit.instanceId : 0;
    selectStitch(items[itemIndex] || null);
  }

  renderer.domElement.addEventListener('pointerdown', e => {
    activePointers.add(e.pointerId);
    if (activePointers.size > 1) {
      wasMultiTouchGesture = true;
      pointerDownCoords = null;
      return;
    }
    wasMultiTouchGesture = false;
    pointerDownCoords = [e.clientX, e.clientY];
  });

  renderer.domElement.addEventListener('pointerup', e => {
    activePointers.delete(e.pointerId);
    if (wasMultiTouchGesture || !pointerDownCoords) {
      if (activePointers.size === 0) {
        wasMultiTouchGesture = false;
      }
      pointerDownCoords = null;
      return;
    }

    const moved = Math.hypot(e.clientX - pointerDownCoords[0], e.clientY - pointerDownCoords[1]);
    pointerDownCoords = null;
    if (moved <= POINTER_CLICK_THRESHOLD_PX) {
      pickStitchAtClientPoint(e.clientX, e.clientY);
    }
  });

  renderer.domElement.addEventListener('pointercancel', e => {
    activePointers.delete(e.pointerId);
    pointerDownCoords = null;
    if (activePointers.size === 0) {
      wasMultiTouchGesture = false;
    }
  });

  /* ========================================================================
     File Loading, Exporting & Bundled Designs
     ======================================================================== */

  function setStatusMessage(target, text) {
    if (target === MessageTarget.IMPORT) {
      $('#impMsg').textContent = text;
      return;
    }
    $('#msg').textContent = text;
  }

  function setSpeedForStitchCount(count) {
    const options = [...$('#speed').options].map(opt => +opt.value);
    const desired = Math.max(0.5, count / TARGET_PLAYBACK_SECONDS);
    let best = options[0];

    for (const opt of options) {
      if (Math.abs(Math.log(opt / desired)) < Math.abs(Math.log(best / desired))) {
        best = opt;
      }
    }

    appState.options.speedStitchesPerSec = best;
    $('#speed').value = String(best);
  }

  function applyParsedEmbroidery(quiet) {
    const graph = convertMachineDataToGraph(
      appState.parsedSource,
      appState.parsedFileName,
      appState.options.readingMode
    );
    buildScene(graph, BuildMode.RESET_CAMERA);
    setSpeedForStitchCount(appState.flatStitches.length);
    $('#rot').disabled = false;

    if (!quiet) {
      const paletteNote = appState.parsedSource.threads
        ? ''
        : ' (no colours in this format, so placeholder colours are used)';
      setStatusMessage(
        MessageTarget.IMPORT,
        `Opened ${appState.parsedFileName}: ${appState.flatStitches.length} stitches, ${graph.steps.length} colour blocks${paletteNote}.`
      );
    }
  }

  function loadStitchGraphText(text, target) {
    try {
      const parsed = JSON.parse(text);
      validateStitchGraph(parsed);
      appState.parsedSource = null;
      appState.parsedFileName = '';
      $('#rot').disabled = true;

      if (target === MessageTarget.IMPORT) {
        $('#design').value = '';
        $('#credit').textContent = '';
      }

      buildScene(parsed, BuildMode.RESET_CAMERA);
      setSpeedForStitchCount(appState.flatStitches.length);
      setStatusMessage(
        target,
        `Loaded ${appState.flatStitches.length} stitches in ${parsed.steps.length} steps.`
      );
    } catch (err) {
      setStatusMessage(target, `Could not load: ${err.message}`);
    }
  }

  async function openUploadedFile(file) {
    if (!file) {
      return;
    }

    setStatusMessage(MessageTarget.IMPORT, `Reading ${file.name}…`);
    try {
      if (/\.json$/i.test(file.name)) {
        loadStitchGraphText(await file.text(), MessageTarget.IMPORT);
        return;
      }

      appState.parsedSource = parseEmbroideryFile(file.name, await file.arrayBuffer());
      appState.parsedFileName = file.name;
      $('#design').value = '';
      $('#credit').textContent = '';
      applyParsedEmbroidery(false);
    } catch (err) {
      setStatusMessage(MessageTarget.IMPORT, `Could not open ${file.name}: ${err.message}`);
    }
  }

  function exportCurrentGraphJson() {
    if (!appState.data) {
      return;
    }

    const baseName = (appState.data.title || 'reconstruction')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'reconstruction';

    const blob = new Blob([JSON.stringify(appState.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${baseName}.stitch-graph.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setStatusMessage(MessageTarget.JSON_PANEL, `Exported ${anchor.download}.`);
  }

  async function loadBundledDesign(designId) {
    const requestToken = ++appState.activeLoadToken;
    setPlaying(false);

    const selectEl = $('#design');
    selectEl.value = designId;
    const creditEl = $('#credit');

    if (designId === 'sample') {
      appState.parsedSource = null;
      appState.parsedFileName = '';
      $('#rot').disabled = true;
      creditEl.textContent = '';
      buildScene(buildIllustrativeSample(), BuildMode.RESET_CAMERA);
      appState.progress = (appState.stepStartIndices[3] || 0) + 5;
      applyPlaybackProgress(true);
      setStatusMessage(MessageTarget.IMPORT, '');
      return;
    }

    const design = BUNDLED_DESIGNS.find(item => item.id === designId);
    if (!design) {
      return;
    }

    setStatusMessage(MessageTarget.IMPORT, `Loading ${design.label}…`);

    try {
      const response = await fetch(`${design.file}.b64.txt`);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const b64Text = (await response.text()).trim();
      if (requestToken !== appState.activeLoadToken) {
        return;
      }

      const binary = atob(b64Text);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      const parsed = parseEmbroideryFile(design.file, bytes.buffer);
      parsed.threads = design.colours.map(([color, name]) => ({ color, name }));
      parsed.title = design.label;
      parsed.credit = BUNDLED_ATTRIBUTION.credit;
      parsed.creditUrl = BUNDLED_ATTRIBUTION.url;
      parsed.terms = BUNDLED_ATTRIBUTION.terms;

      appState.parsedSource = parsed;
      appState.parsedFileName = design.orig;
      applyParsedEmbroidery(true);

      appState.progress = Math.round(appState.flatStitches.length * 0.4);
      applyPlaybackProgress(true);
      setStatusMessage(MessageTarget.IMPORT, '');

      creditEl.textContent = '';
      creditEl.append('Real data: one of five designs in the Chicago History Museum’s free ');
      const link = document.createElement('a');
      link.href = BUNDLED_ATTRIBUTION.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Historical Florals';
      creditEl.append(
        link,
        ' pack, digitized by Sewstine from an 18th-century robe à la française. Stitch geometry from DST, colours from PES. Personal, noncommercial use only.'
      );
    } catch (err) {
      if (requestToken !== appState.activeLoadToken) {
        return;
      }
      setStatusMessage(
        MessageTarget.IMPORT,
        `Could not load ${design.label} (${err.message}). Showing the sample instead.`
      );
      loadBundledDesign('sample');
    }
  }

  /* ========================================================================
     Theme & Event Bindings
     ======================================================================== */

  function applyTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode);
    const toggleBtn = $('#themeToggle');
    const isLight = mode === ThemeMode.LIGHT;
    toggleBtn.textContent = isLight ? 'Dark UI' : 'Light UI';
    toggleBtn.setAttribute('aria-label', isLight ? 'Switch to dark interface' : 'Switch to light interface');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  (function initTheme() {
    let saved = ThemeMode.DARK;
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === ThemeMode.LIGHT || stored === ThemeMode.DARK) {
        saved = stored;
      }
    } catch {
      // Ignore storage errors.
    }
    applyTheme(saved);
  })();

  $('#themeToggle').onclick = () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === ThemeMode.LIGHT ? ThemeMode.DARK : ThemeMode.LIGHT);
  };

  document.querySelectorAll('.camera-group button[data-v]').forEach(btn => {
    btn.onclick = () => {
      const view = btn.dataset.v;
      if (view === 'reset') {
        if (!appState.lastBounds) return;
        appState.cameraAnimation = null;
        const { fabricW, fabricH, xMin, xMax, yMin, yMax } = appState.lastBounds;
        resetCameraForBounds(fabricW, fabricH, xMin, xMax, yMin, yMax);
        return;
      }

      document.querySelectorAll('.camera-group button[data-v]').forEach(other => {
        other.setAttribute('aria-pressed', String(other === btn));
      });

      const presetOffset = appState.cameraPresets[view];
      if (!presetOffset) {
        return;
      }

      const targetPos = new THREE.Vector3(...presetOffset).add(controls.target);
      const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReducedMotion) {
        appState.cameraAnimation = null;
        camera.position.copy(targetPos);
      } else {
        appState.cameraAnimation = {
          from: camera.position.clone(),
          to: targetPos,
          t: 0
        };
      }

      if (view === CameraView.BACK && !appState.options.showBackTravels) {
        appState.options.showBackTravels = true;
        $('#backOn').checked = true;
        appState.lastAppliedProgress = -1;
      }
    };
  });

  $('#play').onclick = () => setPlaying(!appState.playing);

  $('#prev').onclick = () => {
    setPlaying(false);
    appState.progress = Math.max(0, Math.ceil(appState.progress) - 1);
    applyPlaybackProgress(false);
  };

  $('#next').onclick = () => {
    setPlaying(false);
    appState.progress = Math.min(appState.flatStitches.length, Math.floor(appState.progress) + 1);
    applyPlaybackProgress(false);
  };

  $('#prevS').onclick = () => {
    const s = stepIndexOfStitch(Math.max(0, Math.ceil(appState.progress) - 1));
    jumpToStep(appState.progress > appState.stepStartIndices[s] ? s : s - 1);
  };

  $('#nextS').onclick = () => {
    const s = stepIndexOfStitch(Math.floor(appState.progress));
    if (s + 1 < appState.stepStartIndices.length - 1) {
      jumpToStep(s + 1);
      return;
    }
    setPlaying(false);
    appState.progress = appState.flatStitches.length;
    applyPlaybackProgress(false);
  };

  $('#tl').oninput = e => {
    setPlaying(false);
    appState.progress = +e.target.value;
    applyPlaybackProgress(false);
  };

  $('#speed').onchange = e => {
    appState.options.speedStitchesPerSec = +e.target.value;
  };

  $('#focus').onchange = e => {
    appState.options.focusCurrentStep = e.target.checked;
    applyPlaybackProgress(true);
  };

  $('#certMode').onchange = e => {
    appState.options.colorByCertainty = e.target.checked;
    paintScene();
    applyPlaybackProgress(true);
  };

  $('#xray').onchange = e => {
    appState.options.translucentGround = e.target.checked;
    paintScene();
    applyPlaybackProgress(true);
  };

  $('#backOn').onchange = e => {
    appState.options.showBackTravels = e.target.checked;
    applyPlaybackProgress(true);
  };

  document.addEventListener('keydown', e => {
    const target = e.target;
    if (!target) {
      return;
    }

    if (e.code === 'Space') {
      if (target.closest('textarea, input:not([type="range"]), select, button, summary, a')) {
        return;
      }
      e.preventDefault();
      setPlaying(!appState.playing);
      return;
    }

    if (target.closest('textarea, input, select')) {
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      (e.shiftKey ? $('#nextS') : $('#next')).click();
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      (e.shiftKey ? $('#prevS') : $('#prev')).click();
    }
  });

  const handleEmbroideryInput = e => {
    openUploadedFile(e.target.files[0]);
    e.target.value = '';
  };

  $('#embFile').onchange = handleEmbroideryInput;
  $('#topFile').onchange = handleEmbroideryInput;

  $('#hand').onchange = e => {
    appState.options.readingMode = e.target.checked ? ReadingMode.HAND : ReadingMode.MACHINE;
    if (appState.parsedSource) {
      applyParsedEmbroidery(true);
    }
  };

  $('#rot').onclick = () => {
    if (!appState.parsedSource) {
      return;
    }
    appState.parsedSource.blocks.forEach(block => {
      block.runs = block.runs.map(run => run.map(([x, y]) => [y, -x]));
    });
    applyParsedEmbroidery(true);
  };

  $('#loadJ').onclick = () => loadStitchGraphText($('#json').value, MessageTarget.JSON_PANEL);

  $('#copyJ').onclick = async () => {
    const text = $('#json').value || JSON.stringify(appState.data);
    try {
      await navigator.clipboard.writeText(text);
      setStatusMessage(MessageTarget.JSON_PANEL, 'Copied JSON to clipboard.');
    } catch {
      setStatusMessage(MessageTarget.JSON_PANEL, 'Copy was blocked by the browser.');
    }
  };

  $('#exportJ').onclick = exportCurrentGraphJson;

  $('#file').onchange = e => {
    const file = e.target.files[0];
    if (file) {
      file.text().then(text => loadStitchGraphText(text, MessageTarget.JSON_PANEL));
    }
    e.target.value = '';
  };

  window.addEventListener('dragenter', e => {
    e.preventDefault();
    appState.dragDepth++;
    document.body.classList.add('dragover');
  });

  window.addEventListener('dragleave', () => {
    if (--appState.dragDepth <= 0) {
      appState.dragDepth = 0;
      document.body.classList.remove('dragover');
    }
  });

  window.addEventListener('dragover', e => e.preventDefault());

  window.addEventListener('drop', e => {
    e.preventDefault();
    appState.dragDepth = 0;
    document.body.classList.remove('dragover');
    openUploadedFile(e.dataTransfer.files[0]);
  });

  const resizeObserver = new ResizeObserver(() => {
    const width = stageEl.clientWidth;
    const height = stageEl.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  });
  resizeObserver.observe(stageEl);

  /* ========================================================================
     Initialization & Render Loop
     ======================================================================== */

  (function populateDesignPicker() {
    const selectEl = $('#design');
    const appendOption = (value, text) => {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = text;
      selectEl.append(opt);
    };

    BUNDLED_DESIGNS.forEach(design => {
      appendOption(design.id, `${design.label} · ${design.stitches.toLocaleString('en')} machine stitches`);
    });
    appendOption('sample', 'Illustrative sample (invented)');

    const customOpt = document.createElement('option');
    customOpt.value = '';
    customOpt.textContent = 'Custom uploaded file';
    customOpt.hidden = true;
    selectEl.append(customOpt);

    selectEl.onchange = () => loadBundledDesign(selectEl.value);
  })();

  let lastFrameTime = performance.now();
  function animationLoop(now) {
    const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    if (appState.playing) {
      appState.progress = Math.min(
        appState.flatStitches.length,
        appState.progress + dt * appState.options.speedStitchesPerSec
      );
      if (appState.progress >= appState.flatStitches.length) {
        setPlaying(false);
      }
    }

    if (appState.cameraAnimation) {
      appState.cameraAnimation.t = Math.min(1, appState.cameraAnimation.t + dt * 1.6);
      const easeOutCubic = 1 - Math.pow(1 - appState.cameraAnimation.t, 3);
      camera.position.lerpVectors(
        appState.cameraAnimation.from,
        appState.cameraAnimation.to,
        easeOutCubic
      );
      if (appState.cameraAnimation.t >= 1) {
        appState.cameraAnimation = null;
      }
    }

    applyPlaybackProgress(false);
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(animationLoop);
  }

  buildScene(buildIllustrativeSample(), BuildMode.RESET_CAMERA);
  appState.progress = (appState.stepStartIndices[3] || 0) + 5;
  applyPlaybackProgress(true);
  loadBundledDesign('flower-spray-3');
  requestAnimationFrame(animationLoop);
})();
