/**
 * Pure-JS QR Code generator (Byte mode, ECC Level L, Versions 1..10).
 * Generates standards-compliant ISO/IEC 18004 QR matrices and compact SVG markup
 * with zero external dependencies.
 */

// GF(256) tables with primitive polynomial 0x11d (285)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, eccLen) {
  const gen = rsGeneratorPoly(eccLen);
  const res = new Uint8Array(eccLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[eccLen - 1] = 0;
    for (let j = 0; j < eccLen; j++) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

// Version 1..10 Error Correction Level L specs:
// [totalCodewords, ecCodewordsPerBlock, group1Blocks, group1DataCw, group2Blocks, group2DataCw]
const VERSION_L_SPECS = {
  1: [26, 7, 1, 19, 0, 0],
  2: [44, 10, 1, 34, 0, 0],
  3: [70, 15, 1, 55, 0, 0],
  4: [100, 20, 1, 80, 0, 0],
  5: [134, 26, 1, 108, 0, 0],
  6: [172, 18, 2, 68, 0, 0],
  7: [196, 20, 2, 78, 0, 0],
  8: [242, 24, 2, 97, 0, 0],
  9: [292, 30, 2, 116, 0, 0],
  10: [346, 18, 2, 68, 2, 69],
};

const ALIGNMENT_CENTERS = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

function selectVersion(byteLen) {
  for (let v = 1; v <= 10; v++) {
    const [, , g1b, g1d, g2b, g2d] = VERSION_L_SPECS[v];
    const dataCw = g1b * g1d + g2b * g2d;
    const countBits = v <= 9 ? 8 : 16;
    const headerBits = 4 + countBits;
    const capacityBytes = Math.floor((dataCw * 8 - headerBits) / 8);
    if (byteLen <= capacityBytes) return v;
  }
  throw new Error('Conteúdo muito grande para o QR Code (limite versão 10).');
}

function encodeDataBytes(bytes, version) {
  const [, ecCw, g1b, g1d, g2b, g2d] = VERSION_L_SPECS[version];
  const totalDataCw = g1b * g1d + g2b * g2d;
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator: 0100
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  // Terminator (up to 4 zeros)
  const remaining = totalDataCw * 8 - bits.length;
  const term = Math.min(4, Math.max(0, remaining));
  pushBits(0, term);

  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataCw.push(val);
  }

  // Pad codewords 0xEC, 0x11
  let toggle = 0;
  while (dataCw.length < totalDataCw) {
    dataCw.push(toggle === 0 ? 0xec : 0x11);
    toggle ^= 1;
  }

  // Split into blocks and compute ECC
  const dataBlocks = [];
  const eccBlocks = [];
  let offset = 0;
  for (let i = 0; i < g1b; i++) {
    const block = Uint8Array.from(dataCw.slice(offset, offset + g1d));
    offset += g1d;
    dataBlocks.push(block);
    eccBlocks.push(rsComputeEcc(block, ecCw));
  }
  for (let i = 0; i < g2b; i++) {
    const block = Uint8Array.from(dataCw.slice(offset, offset + g2d));
    offset += g2d;
    dataBlocks.push(block);
    eccBlocks.push(rsComputeEcc(block, ecCw));
  }

  // Interleave codewords
  const interleaved = [];
  const maxDataLen = Math.max(g1d, g2d);
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) interleaved.push(block[i]);
    }
  }
  for (let i = 0; i < ecCw; i++) {
    for (const block of eccBlocks) {
      interleaved.push(block[i]);
    }
  }

  const outBits = [];
  for (const cw of interleaved) {
    for (let i = 7; i >= 0; i--) outBits.push((cw >>> i) & 1);
  }
  return outBits;
}

function getFormatBits(mask) {
  // Error correction level L = 01
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function getVersionBits(version) {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function createEmptyMatrix(size) {
  return {
    size,
    modules: Array.from({ length: size }, () => new Uint8Array(size)),
    reserved: Array.from({ length: size }, () => new Uint8Array(size)),
  };
}

function setModule(m, r, c, val, reserve = true) {
  if (r < 0 || c < 0 || r >= m.size || c >= m.size) return;
  m.modules[r][c] = val ? 1 : 0;
  if (reserve) m.reserved[r][c] = 1;
}

function placeFinder(m, row, col) {
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || c < 0 || r >= m.size || c >= m.size) continue;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      setModule(m, r, c, inOuter && (onBorder || inCenter), true);
    }
  }
}

function placeAlignment(m, row, col) {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setModule(m, row + dr, col + dc, dist === 0 || dist === 2, true);
    }
  }
}

function reserveFunctionPatterns(m, version) {
  const s = m.size;
  placeFinder(m, 0, 0);
  placeFinder(m, 0, s - 7);
  placeFinder(m, s - 7, 0);

  // Alignment patterns
  const centers = ALIGNMENT_CENTERS[version];
  for (const r of centers) {
    for (const c of centers) {
      if (m.reserved[r][c]) continue;
      placeAlignment(m, r, c);
    }
  }

  // Timing patterns
  for (let i = 8; i < s - 8; i++) {
    setModule(m, 6, i, i % 2 === 0, true);
    setModule(m, i, 6, i % 2 === 0, true);
  }

  // Dark module
  setModule(m, s - 8, 8, 1, true);

  // Reserve format info areas
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setModule(m, 8, i, 0, true);
      setModule(m, i, 8, 0, true);
    }
  }
  for (let i = 0; i < 8; i++) {
    setModule(m, 8, s - 1 - i, 0, true);
  }
  for (let i = 0; i < 7; i++) {
    setModule(m, s - 1 - i, 8, 0, true);
  }

  // Version info for v >= 7
  if (version >= 7) {
    const bits = getVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const val = (bits >>> i) & 1;
      const r = Math.floor(i / 3);
      const c = s - 11 + (i % 3);
      setModule(m, r, c, val, true);
      setModule(m, c, r, val, true);
    }
  }
}

function applyFormatInfo(m, mask) {
  const s = m.size;
  const bits = getFormatBits(mask);
  // Per ISO/IEC 18004: bit 14 is MSB, bit 0 is LSB.
  // Top-left copy: row 8 left-to-right (bits 14..7), then col 8 bottom-to-top (bits 6..0)
  for (let i = 0; i <= 5; i++) setModule(m, 8, i, (bits >>> (14 - i)) & 1, true);
  setModule(m, 8, 7, (bits >>> 8) & 1, true);
  setModule(m, 8, 8, (bits >>> 7) & 1, true);
  setModule(m, 7, 8, (bits >>> 6) & 1, true);
  for (let i = 9; i < 15; i++) setModule(m, 14 - i, 8, (bits >>> (14 - i)) & 1, true);

  // Split copy: col 8 bottom-to-top (bits 14..8), row 8 left-to-right (bits 7..0)
  for (let i = 0; i < 7; i++) setModule(m, s - 1 - i, 8, (bits >>> (14 - i)) & 1, true);
  for (let i = 0; i < 8; i++) setModule(m, 8, s - 8 + i, (bits >>> (7 - i)) & 1, true);
  setModule(m, s - 8, 8, 1, true);
}

function placeDataBits(m, dataBits) {
  const s = m.size;
  let bitIdx = 0;
  let up = true;
  for (let col = s - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < s; i++) {
      const r = up ? s - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!m.reserved[r][c]) {
          m.modules[r][c] = bitIdx < dataBits.length ? dataBits[bitIdx++] : 0;
        }
      }
    }
    up = !up;
  }
}

function maskCond(mask, r, c) {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function cloneAndMask(base, mask) {
  const s = base.size;
  const copy = {
    size: s,
    modules: base.modules.map((row) => row.slice()),
    reserved: base.reserved,
  };
  for (let r = 0; r < s; r++) {
    for (let c = 0; c < s; c++) {
      if (!copy.reserved[r][c] && maskCond(mask, r, c)) {
        copy.modules[r][c] ^= 1;
      }
    }
  }
  applyFormatInfo(copy, mask);
  return copy;
}

function penaltyScore(m) {
  const s = m.size;
  const grid = m.modules;
  let score = 0;

  // Rule 1: runs of 5+
  for (let r = 0; r < s; r++) {
    let run = 1;
    for (let c = 1; c < s; c++) {
      if (grid[r][c] === grid[r][c - 1]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let c = 0; c < s; c++) {
    let run = 1;
    for (let r = 1; r < s; r++) {
      if (grid[r][c] === grid[r - 1][c]) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < s - 1; r++) {
    for (let c = 0; c < s - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Rule 3: finder-like patterns
  const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let r = 0; r < s; r++) {
    for (let c = 0; c <= s - 11; c++) {
      let m1 = true;
      let m2 = true;
      for (let k = 0; k < 11; k++) {
        if (grid[r][c + k] !== p1[k]) m1 = false;
        if (grid[r][c + k] !== p2[k]) m2 = false;
      }
      if (m1 || m2) score += 40;
    }
  }
  for (let c = 0; c < s; c++) {
    for (let r = 0; r <= s - 11; r++) {
      let m1 = true;
      let m2 = true;
      for (let k = 0; k < 11; k++) {
        if (grid[r + k][c] !== p1[k]) m1 = false;
        if (grid[r + k][c] !== p2[k]) m2 = false;
      }
      if (m1 || m2) score += 40;
    }
  }

  // Rule 4: dark ratio
  let dark = 0;
  for (let r = 0; r < s; r++) {
    for (let c = 0; c < s; c++) dark += grid[r][c];
  }
  const pct = (dark * 100) / (s * s);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  score += k * 10;

  return score;
}

export function generateQrMatrix(text) {
  const bytes = Buffer.from(String(text), 'utf8');
  const version = selectVersion(bytes.length);
  const size = version * 4 + 17;
  const base = createEmptyMatrix(size);
  reserveFunctionPatterns(base, version);
  const dataBits = encodeDataBytes(bytes, version);
  placeDataBits(base, dataBits);

  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = cloneAndMask(base, mask);
    const sc = penaltyScore(candidate);
    if (sc < bestScore) {
      bestScore = sc;
      best = candidate;
    }
  }
  return best.modules;
}

export function generateQrSvg(text, { margin = 2, dark = '#2c1d18', light = '#ffffff' } = {}) {
  const matrix = generateQrMatrix(text);
  const n = matrix.length;
  const total = n + margin * 2;
  const parts = [];
  for (let r = 0; r < n; r++) {
    let start = -1;
    for (let c = 0; c <= n; c++) {
      const active = c < n && matrix[r][c] === 1;
      if (active && start === -1) {
        start = c;
      } else if (!active && start !== -1) {
        parts.push(`M${start + margin},${r + margin}h${c - start}v1h-${c - start}z`);
        start = -1;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR Code Pix"><rect width="${total}" height="${total}" fill="${light}"/><path d="${parts.join('')}" fill="${dark}"/></svg>`;
}
