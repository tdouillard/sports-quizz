/* Build-time map generator for the Career map game. Node 20+, no dependency.
   Downloads Natural Earth admin-0 countries (public domain) once into scripts/maps/.cache/ (git-ignored), then writes
   maps/<region>.json: { region, source, viewBox, proj, paths: [one 'd' per country] }.
   Projection and region boxes come from src/games/career-map/projection.js (shared with the client).
   Usage: node scripts/maps/build.js [--force]   (re-downloads the sources with --force) */

import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGIONS, projectionOf, projectPoint } from '../../src/games/career-map/projection.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, '.cache');
const OUT = join(HERE, '..', '..', 'maps');
const FORCE = process.argv.includes('--force');
const BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';
const SOURCES = {
  '50m': `ne_50m_admin_0_countries.geojson`,
  '110m': `ne_110m_admin_0_countries.geojson`,
};
const MAX_BYTES = 300 * 1024;
const CLIP_MARGIN = 3; // viewBox units kept around the frame so edges are not cut at the border
const SIMPLIFY = { world: 0.3, default: 0.3 }; // Douglas–Peucker tolerance, viewBox units

async function source(scale) {
  const file = join(CACHE, SOURCES[scale]);
  if (!FORCE) {
    try { await stat(file); return JSON.parse(await readFile(file, 'utf8')); } catch { /* not cached yet */ }
  }
  const url = `${BASE}/${SOURCES[scale]}`;
  console.log(`download ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const text = await res.text();
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, text);
  return JSON.parse(text);
}

/** Polygons of a feature as arrays of rings ([lng, lat][]). */
function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

/** Sutherland–Hodgman: clips a ring ([x, y][]) to the rectangle. Works in projected units (projection is linear). */
function clipRing(ring, box) {
  const edges = [
    { inside: (p) => p[0] >= box.x0, cut: (a, b) => intersectX(a, b, box.x0) },
    { inside: (p) => p[0] <= box.x1, cut: (a, b) => intersectX(a, b, box.x1) },
    { inside: (p) => p[1] >= box.y0, cut: (a, b) => intersectY(a, b, box.y0) },
    { inside: (p) => p[1] <= box.y1, cut: (a, b) => intersectY(a, b, box.y1) },
  ];
  let out = ring;
  for (const { inside, cut } of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      if (inside(cur)) {
        if (!inside(prev)) out.push(cut(prev, cur));
        out.push(cur);
      } else if (inside(prev)) {
        out.push(cut(prev, cur));
      }
    }
    if (!out.length) break;
  }
  return out;
}
function intersectX(a, b, x) {
  const t = (x - a[0]) / (b[0] - a[0]);
  return [x, a[1] + t * (b[1] - a[1])];
}
function intersectY(a, b, y) {
  const t = (y - a[1]) / (b[1] - a[1]);
  return [a[0] + t * (b[0] - a[0]), y];
}

/** Douglas–Peucker on a polyline (closed rings keep their first point = last point). */
function simplify(points, tol) {
  const n = points.length;
  if (n < 4) return points;
  const keep = new Uint8Array(n);
  keep[0] = 1; keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let maxD = 0; let idx = -1;
    for (let k = i + 1; k < j; k++) {
      const d = perpDist(points[k], points[i], points[j]);
      if (d > maxD) { maxD = d; idx = k; }
    }
    if (idx >= 0 && maxD > tol) { keep[idx] = 1; stack.push([i, idx], [idx, j]); }
  }
  return points.filter((_, k) => keep[k]);
}
function perpDist(p, a, b) {
  const dx = b[0] - a[0]; const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** 'M x y L x y … Z' with one decimal, consecutive duplicates removed. Null when the ring degenerates. */
function ringToD(points) {
  const rounded = [];
  for (const [x, y] of points) {
    const p = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    const last = rounded[rounded.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) rounded.push(p);
  }
  if (rounded.length > 1) {
    const f = rounded[0]; const l = rounded[rounded.length - 1];
    if (f[0] === l[0] && f[1] === l[1]) rounded.pop();
  }
  if (rounded.length < 3) return null;
  return `M${rounded.map(([x, y]) => `${x} ${y}`).join('L')}Z`;
}

function buildRegion(region, geo) {
  const proj = projectionOf(region);
  const W = proj.width; const H = proj.height;
  const box = { x0: -CLIP_MARGIN, x1: W + CLIP_MARGIN, y0: -CLIP_MARGIN, y1: H + CLIP_MARGIN };
  const tol = SIMPLIFY[region] ?? SIMPLIFY.default;
  const paths = [];
  for (const feature of geo.features) {
    const pieces = [];
    for (const polygon of polygonsOf(feature.geometry)) {
      for (const ring of polygon) {
        const projected = ring.map(([lng, lat]) => projectPoint(lat, lng, proj));
        const clipped = clipRing(projected, box);
        if (clipped.length < 3) continue;
        const d = ringToD(simplify(clipped, tol));
        if (d) pieces.push(d);
      }
    }
    if (pieces.length) paths.push(pieces.join(''));
  }
  return {
    region,
    source: 'Natural Earth 1:' + (region === 'world' ? '110m' : '50m') + ' admin-0 countries (public domain)',
    viewBox: `0 0 ${W} ${H}`,
    proj,
    paths,
  };
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const cache = {};
  for (const region of Object.keys(REGIONS)) {
    const scale = region === 'world' ? '110m' : '50m';
    cache[scale] ??= await source(scale);
    const data = buildRegion(region, cache[scale]);
    const text = JSON.stringify(data);
    const file = join(OUT, `${region}.json`);
    await writeFile(file, text);
    const kb = Math.round(Buffer.byteLength(text) / 1024);
    console.log(`${region}: ${data.paths.length} countries, ${kb} KB${kb * 1024 > MAX_BYTES ? '  (over 300 KB: raise SIMPLIFY)' : ''}`);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
