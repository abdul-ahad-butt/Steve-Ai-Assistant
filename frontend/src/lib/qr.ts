/**
 * Lightweight, zero-dependency Byte-mode QR Code matrix encoder (Version 2-6, ECC Level M).
 * Produces crisp scannable QR SVG modules for /install/:projectId URLs with zero external packages.
 */

const EXP_TABLE = new Uint8Array(512);
const LOG_TABLE = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP_TABLE[i] = x;
    EXP_TABLE[i + 255] = x;
    LOG_TABLE[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP_TABLE[(LOG_TABLE[a] + LOG_TABLE[b]) % 255];
}

function getRsGeneratorPoly(ecCount: number): number[] {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = EXP_TABLE[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function computeRsEc(data: number[], ecCount: number): number[] {
  const gen = getRsGeneratorPoly(ecCount);
  const res = new Array(data.length + ecCount).fill(0);
  for (let i = 0; i < data.length; i++) res[i] = data[i];
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(coef, gen[j]);
      }
    }
  }
  return res.slice(data.length);
}

interface QrVersionSpec {
  version: number;
  size: number;
  dataBytes: number;
  ecBytesPerBlock: number;
  blocks: number;
  alignCenters: number[];
}

// Version 2-6 Level-L specs cover up to 134 UTF-8 bytes cleanly (every /install/:projectId URL fits comfortably)
const QR_SPECS: QrVersionSpec[] = [
  { version: 2, size: 25, dataBytes: 44, ecBytesPerBlock: 10, blocks: 1, alignCenters: [6, 18] },
  { version: 3, size: 29, dataBytes: 70, ecBytesPerBlock: 15, blocks: 1, alignCenters: [6, 22] },
  { version: 4, size: 33, dataBytes: 100, ecBytesPerBlock: 20, blocks: 1, alignCenters: [6, 26] },
  { version: 5, size: 37, dataBytes: 134, ecBytesPerBlock: 26, blocks: 1, alignCenters: [6, 30] },
  { version: 6, size: 41, dataBytes: 172, ecBytesPerBlock: 18, blocks: 2, alignCenters: [6, 34] },
];

export function encodeQrMatrix(text: string): boolean[][] {
  const utf8 = Array.from(new TextEncoder().encode(text));
  const spec =
    QR_SPECS.find((s) => utf8.length + 3 <= s.dataBytes) || QR_SPECS[QR_SPECS.length - 1];
  const payload = utf8.slice(0, spec.dataBytes - 3);

  // Build bit buffer: Mode=0100 (Byte), CharCount(8 bits), bytes, Terminator(0000), pad bytes
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  for (let i = 0; i < 4 && bits.length < spec.dataBytes * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byteVal = 0;
    for (let b = 0; b < 8; b++) byteVal = (byteVal << 1) | bits[i + b];
    codewords.push(byteVal);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < spec.dataBytes) {
    codewords.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  // Split blocks if needed & append RS ECC
  const blockSize = Math.floor(spec.dataBytes / spec.blocks);
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (let b = 0; b < spec.blocks; b++) {
    const chunk = codewords.slice(offset, offset + blockSize);
    offset += blockSize;
    dataBlocks.push(chunk);
    ecBlocks.push(computeRsEc(chunk, spec.ecBytesPerBlock));
  }

  const interleaved: number[] = [];
  for (let i = 0; i < blockSize; i++) {
    for (let b = 0; b < spec.blocks; b++) interleaved.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecBytesPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) interleaved.push(ecBlocks[b][i]);
  }

  const size = spec.size;
  const grid: Array<Array<boolean | null>> = Array.from({ length: size }, () =>
    Array<boolean | null>(size).fill(null)
  );
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setModule = (r: number, c: number, dark: boolean, fn = true) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r][c] = dark;
    if (fn) isFunc[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setModule(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment pattern
  const drawAlign = (cr: number, cc: number) => {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
        setModule(cr + dr, cc + dc, dark);
      }
    }
  };
  const centers = spec.alignCenters;
  for (const cr of centers) {
    for (const cc of centers) {
      if ((cr === 6 && cc === 6) || (cr === 6 && cc === size - 7) || (cr === size - 7 && cc === 6)) {
        continue;
      }
      drawAlign(cr, cc);
    }
  }

  // Timing patterns & dark module
  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0);
    setModule(i, 6, i % 2 === 0);
  }
  setModule(size - 8, 8, true);

  // Reserve format info cells (Level L, Mask 0 -> 15 bits = 0x77c4 precomputed BCH)
  const reserveFormat = () => {
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        isFunc[8][i] = true;
        isFunc[i][8] = true;
      }
    }
    for (let i = size - 8; i < size; i++) isFunc[8][i] = true;
    for (let i = size - 7; i < size; i++) isFunc[i][8] = true;
  };
  reserveFormat();

  // Place data bits in upward/downward zigzag with Mask 0: (r + c) % 2 === 0
  const allBits: number[] = [];
  for (const cw of interleaved) {
    for (let b = 7; b >= 0; b--) allBits.push((cw >> b) & 1);
  }
  let bitIdx = 0;
  let up = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = up ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (!isFunc[r][c]) {
          const rawBit = bitIdx < allBits.length ? allBits[bitIdx++] === 1 : false;
          const masked = ((r + c) & 1) === 0 ? !rawBit : rawBit;
          grid[r][c] = masked;
        }
      }
    }
    up = !up;
  }

  // Write format string for Error Correction L (01) + Mask 0 (000) -> 0x77c4 (MSB first)
  const formatVal = 0x77c4;
  for (let i = 0; i <= 5; i++) {
    const bit = ((formatVal >> (14 - i)) & 1) === 1;
    grid[8][i] = bit;
    grid[size - 1 - i][8] = bit;
  }
  grid[8][7] = ((formatVal >> 8) & 1) === 1;
  grid[size - 7][8] = ((formatVal >> 8) & 1) === 1;
  grid[8][8] = ((formatVal >> 7) & 1) === 1;
  grid[8][size - 8] = ((formatVal >> 7) & 1) === 1;
  grid[7][8] = ((formatVal >> 6) & 1) === 1;
  grid[8][size - 7] = ((formatVal >> 6) & 1) === 1;
  for (let i = 0; i < 6; i++) {
    const bit = ((formatVal >> (5 - i)) & 1) === 1;
    grid[5 - i][8] = bit;
    grid[8][size - 6 + i] = bit;
  }

  return grid.map((row) => row.map((cell) => Boolean(cell)));
}
