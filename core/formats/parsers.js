/**
 * Layer 1 (pure JS): Binary embroidery file parsers for DST, EXP, PES, and PEC.
 */

import {
  DST_COLOR_MASK,
  DST_EOF_MASK,
  DST_HEADER_BYTES,
  DST_JUMP_MASK,
  DST_RECORD_BYTES,
  DST_SEQUIN_MASK,
  EXP_CMD_COLOR,
  EXP_CMD_MOVE,
  EXP_CMD_STITCH,
  EXP_ESCAPE,
  EmbroideryFormat,
  PEC_COLOR_TABLE_OFFSET,
  PEC_FIXED_PALETTE_BLOCK,
  PEC_HEADER_PREFIX,
  PEC_PALETTE,
  PEC_STITCH_HEADER_EXTRA,
  PES_HEADER_PREFIX,
  TENTHS_MM_PER_MM
} from '../constants.js';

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

export function readDST(bytes) {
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

export function readEXP(bytes) {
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

export function readPEC(bytes, offset) {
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

export function readPES(bytes) {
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

export function parseEmbroideryFile(fileName, buffer) {
  const bytes = new Uint8Array(buffer);
  const ext = fileName.split('.').pop().toLowerCase();

  if (ext === EmbroideryFormat.DST) return readDST(bytes);
  if (ext === EmbroideryFormat.EXP) return readEXP(bytes);
  if (ext === EmbroideryFormat.PES || ext === EmbroideryFormat.PEC) return readPES(bytes);

  throw new Error(`Unsupported format .${ext} (use DST, EXP, PES, or JSON).`);
}
