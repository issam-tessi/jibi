#!/usr/bin/env node
/**
 * Renders the My GTA app icon PNGs from the mark's geometry (no dependencies).
 * The mark: a striped neon sun setting behind a palm, over a teal sea line, on night purple.
 * The same geometry lives in assets/expo.icon (SVG layers) and src/components/logo.tsx.
 *
 *   node scripts/render-icons.mjs [file.png]
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export const MARK = {
  bgTop: '#1A0630',
  bgBottom: '#3A0F5C',
  sun: { cx: 512, cy: 520, r: 280 },
  /** Sun bands, top to bottom: [band ends at y, color]. */
  bands: [
    [430, '#FFD23F'],
    [500, '#FFA41C'],
    [560, '#FF6B3D'],
    [620, '#FF3C83'],
    [680, '#EE2A8C'],
    [9999, '#C81E8A'],
  ],
  /** Horizontal cuts through the lower sun, widening toward the horizon: [top, bottom]. */
  gaps: [
    [560, 574],
    [620, 640],
    [680, 706],
    [738, 770],
  ],
  sea: [
    { y: 812, half: 362, thick: 28 },
    { y: 862, half: 250, thick: 16 },
  ],
  seaColor: '#2EC4D6',
  palmColor: '#12041F',
  /** Quadratic curves [from, control, to, width]: trunk first, then fronds. */
  palm: [
    [[690, 812], [702, 620], [652, 446], 46],
    [[652, 440], [560, 372], [454, 446], 52],
    [[652, 440], [604, 322], [506, 300], 48],
    [[652, 440], [722, 318], [826, 324], 48],
    [[652, 440], [770, 404], [842, 500], 52],
    [[652, 440], [596, 452], [560, 540], 40],
  ],
};

const SS = 4; // supersampling per axis

// ----- signed distance functions (1024 space) -----
const circle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
/** Horizontal capsule centred on (cx, cy). */
const capsule = (x, y, cx, cy, half, thick) => Math.hypot(Math.max(Math.abs(x - cx) - half, 0), y - cy) - thick / 2;
function segment(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
const quadPoints = ([p0, c, p1], n = 28) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]];
  });
const palmPolys = MARK.palm.map(([a, c, b, w]) => ({ pts: quadPoints([a, c, b]), w }));
function palm(x, y) {
  let d = Infinity;
  for (const { pts, w } of palmPolys) {
    for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segment(x, y, pts[i], pts[i + 1]) - w / 2);
  }
  return d;
}
function sun(x, y) {
  const { cx, cy, r } = MARK.sun;
  let d = circle(x, y, cx, cy, r);
  for (const [top, bottom] of MARK.gaps) {
    const inside = Math.min(y - top, bottom - y); // >0 inside the gap
    d = Math.max(d, inside);
  }
  return d;
}
const bandColor = (y) => hex(MARK.bands.find(([end]) => y < end)[1]);

/** Layers, back to front: each returns [sdf, rgb] for a 1024-space point. */
function layers(x, y, { background, foreground, mono }) {
  const out = [];
  if (background) {
    const t = Math.min(1, Math.max(0, y / 1024));
    const a = hex(MARK.bgTop), b = hex(MARK.bgBottom);
    out.push([-1, a.map((c, i) => c + (b[i] - c) * t)]);
  }
  if (foreground) {
    const white = [255, 255, 255];
    out.push([sun(x, y), mono ? white : bandColor(y)]);
    for (const l of MARK.sea) out.push([capsule(x, y, 512, l.y, l.half, l.thick), mono ? white : hex(MARK.seaColor)]);
    if (!mono) out.push([palm(x, y), hex(MARK.palmColor)]);
  }
  return out;
}

/**
 * Render a size×size RGBA image. `scale` maps the 1024 artwork into a smaller centred area
 * (Android adaptive icons keep the mark inside the middle 66%).
 */
function render(size, opts) {
  const { scale = 1, roundCorners = 0 } = opts;
  const px = new Uint8Array(size * size * 4);
  const k = 1024 / size;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = (i + (sx + 0.5) / SS) * k;
          const Y = (j + (sy + 0.5) / SS) * k;
          // map into artwork space around the centre
          const ax = 512 + (X - 512) / scale;
          const ay = 512 + (Y - 512) / scale;
          let cr = 0, cg = 0, cb = 0, ca = 0;
          const stack = [
            ...(opts.background ? layers(X, Y, { background: true }) : []),
            ...(opts.foreground ? layers(ax, ay, { foreground: true, mono: opts.mono }) : []),
          ];
          for (const [d, rgb] of stack) {
            if (d > 0) continue;
            // source-over, all layers opaque
            cr = rgb[0]; cg = rgb[1]; cb = rgb[2]; ca = 1;
          }
          if (roundCorners) {
            // squircle-ish rounded rect mask for flat previews (favicon / in-app logo only)
            const R = roundCorners;
            const qx = Math.max(Math.abs(X - 512) - (512 - R), 0);
            const qy = Math.max(Math.abs(Y - 512) - (512 - R), 0);
            if (Math.hypot(qx, qy) > R) ca = 0;
          }
          r += cr * ca; g += cg * ca; b += cb * ca; a += ca;
        }
      }
      const n = SS * SS;
      const o = (j * size + i) * 4;
      px[o] = a ? Math.round(r / a) : 0;
      px[o + 1] = a ? Math.round(g / a) : 0;
      px[o + 2] = a ? Math.round(b / a) : 0;
      px[o + 3] = Math.round((a / n) * 255);
    }
  }
  return px;
}

function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = (name, size, opts, dir = '../assets/images/') => {
  writeFileSync(new URL(`${dir}${name}`, import.meta.url), png(size, render(size, opts)));
  console.log('wrote', name);
};

const only = process.argv[2];
const jobs = {
  'icon.png': () => out('icon.png', 1024, { background: true, foreground: true }),
  'splash-icon.png': () => out('splash-icon.png', 512, { background: true, foreground: true, roundCorners: 230 }),
  'favicon.png': () => out('favicon.png', 96, { background: true, foreground: true, roundCorners: 220 }),
  'android-icon-foreground.png': () => out('android-icon-foreground.png', 512, { foreground: true, scale: 0.6 }),
  'android-icon-background.png': () => out('android-icon-background.png', 512, { background: true }),
  'android-icon-monochrome.png': () =>
    out('android-icon-monochrome.png', 432, { foreground: true, mono: true, scale: 0.62 }),
  // Web app (Add to Home Screen): full-bleed squares, the OS rounds them
  'apple-touch-icon.png': () => out('apple-touch-icon.png', 180, { background: true, foreground: true }, '../public/'),
  'icon-192.png': () => out('icon-192.png', 192, { background: true, foreground: true }, '../public/'),
  'icon-512.png': () => out('icon-512.png', 512, { background: true, foreground: true }, '../public/'),
};
for (const [name, job] of Object.entries(jobs)) if (!only || only === name) job();
