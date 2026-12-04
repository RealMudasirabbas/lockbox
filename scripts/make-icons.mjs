// Draws the Lockbox icon (a padlock on a deep blue tile) as PNGs, with no image tools needed.
// Usage: node scripts/make-icons.mjs  -> public/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png, favicon.png
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// Shapes in a 0..1 coordinate space. Each returns true if (x, y) is inside.
const roundRect = (x0, y0, x1, y1, r) => (x, y) => {
  const cx = Math.max(x0 + r, Math.min(x, x1 - r));
  const cy = Math.max(y0 + r, Math.min(y, y1 - r));
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const ring = (cx, cy, r0, r1, yMax) => (x, y) => y <= yMax && (x - cx) ** 2 + (y - cy) ** 2 >= r0 * r0 && (x - cx) ** 2 + (y - cy) ** 2 <= r1 * r1;
const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const circle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

const BG = [30, 58, 138]; // deep blue
const LOCK = [255, 255, 255];
const HOLE = [30, 58, 138];

function draw(size, { maskable = false } = {}) {
  const s = maskable ? 0.72 : 0.86; // maskable icons keep the art inside the safe zone
  const o = (1 - s) / 2;
  const T = (f) => (x, y) => f((x - o) / s, (y - o) / s); // place the lock art inside the tile
  const tile = maskable ? () => true : roundRect(0.02, 0.02, 0.98, 0.98, 0.2);
  const shackle = T((x, y) => ring(0.5, 0.36, 0.13, 0.205, 0.42)(x, y) || rect(0.295, 0.36, 0.37, 0.5)(x, y) || rect(0.63, 0.36, 0.705, 0.5)(x, y));
  const body = T(roundRect(0.22, 0.46, 0.78, 0.86, 0.07));
  const keyhole = T((x, y) => circle(0.5, 0.62, 0.055)(x, y) || rect(0.475, 0.62, 0.525, 0.75)(x, y));

  const px = Buffer.alloc(size * size * 4);
  const SS = 4; // 4×4 supersampling for smooth edges
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;
          if (!tile(u, v)) continue;
          const c = keyhole(u, v) ? HOLE : body(u, v) || shackle(u, v) ? LOCK : BG;
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = SS * SS;
      const i = (y * size + x) * 4;
      const cov = a / 255;
      px[i] = cov ? r / cov : 0;
      px[i + 1] = cov ? g / cov : 0;
      px[i + 2] = cov ? b / cov : 0;
      px[i + 3] = a / n;
    }
  }
  return encodePng(size, size, px);
}

mkdirSync(OUT, { recursive: true });
for (const [name, size, opts] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, { maskable: true }],
  ['favicon.png', 64],
]) {
  writeFileSync(path.join(OUT, name), draw(size, opts));
  console.log('wrote', name);
}
