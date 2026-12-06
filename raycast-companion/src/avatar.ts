import { Image } from '@raycast/api';
import { deflateSync } from 'node:zlib';

const PALETTE: [number, number, number][] = [
  [26, 115, 232],  // Blue
  [24, 128, 56],   // Green
  [227, 116, 0],   // Orange
  [132, 48, 206],  // Purple
  [0, 123, 131],   // Teal
  [217, 48, 37],   // Red
  [63, 81, 181]    // Indigo
];

// Clean 5x7 bitmap glyphs for A-Z, 0-9
const GLYPHS: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110']
};

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(tag: string, data: Uint8Array): Uint8Array {
  const tagBuf = new TextEncoder().encode(tag);
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, data.length, false);
  const body = concatBytes([tagBuf, data]);
  const crc = new Uint8Array(4);
  new DataView(crc.buffer).setUint32(0, crc32(body), false);
  return concatBytes([len, body, crc]);
}

function pickColor(seed: string): [number, number, number] {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

function getInitialChar(name: string, email: string): string {
  const source = (name || email || 'G').trim().toUpperCase();
  const match = source.match(/[A-Z0-9]/);
  return match ? match[0] : 'G';
}

const avatarCache = new Map<string, Image.ImageLike>();

export function getSenderAvatar(name: string, email = ''): Image.ImageLike {
  const letter = getInitialChar(name, email);
  const [cr, cg, cb] = pickColor(email || name || letter);
  const cacheKey = `${letter}:${cr},${cg},${cb}`;
  const cached = avatarCache.get(cacheKey);
  if (cached) return cached;

  const size = 64;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 1;
  const glyph = GLYPHS[letter] || GLYPHS.G;
  const scale = 4; // 5x7 -> 20x28 centered in 64x64
  const gx0 = Math.floor((size - 5 * scale) / 2);
  const gy0 = Math.floor((size - 7 * scale) / 2);

  const raw = new Uint8Array(size * (1 + size * 4));
  for (let y = 0; y < size; y += 1) {
    const rowOff = y * (1 + size * 4);
    raw[rowOff] = 0;
    for (let x = 0; x < size; x += 1) {
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const alpha = Math.max(0, Math.min(1, radius + 0.5 - dist));
      const pOff = rowOff + 1 + x * 4;
      if (alpha <= 0) {
        raw[pOff] = 0;
        raw[pOff + 1] = 0;
        raw[pOff + 2] = 0;
        raw[pOff + 3] = 0;
        continue;
      }

      const gx = Math.floor((x - gx0) / scale);
      const gy = Math.floor((y - gy0) / scale);
      const isGlyph = gy >= 0 && gy < 7 && gx >= 0 && gx < 5 && glyph[gy][gx] === '1';

      raw[pOff] = isGlyph ? 255 : cr;
      raw[pOff + 1] = isGlyph ? 255 : cg;
      raw[pOff + 2] = isGlyph ? 255 : cb;
      raw[pOff + 3] = Math.round(alpha * 255);
    }
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, size, false);
  ihdrView.setUint32(4, size, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = new Uint8Array(deflateSync(raw, { level: 6 }));
  const png = concatBytes([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', new Uint8Array(0))
  ]);

  let bin = '';
  for (let i = 0; i < png.length; i += 1) {
    bin += String.fromCharCode(png[i]);
  }
  const img: Image.ImageLike = {
    source: `data:image/png;base64,${btoa(bin)}`,
    mask: Image.Mask.Circle
  };
  avatarCache.set(cacheKey, img);
  return img;
}
