#!/usr/bin/env node
// Checks data/photos: every entry has its WebP, every WebP has an entry, ids and sources are unique,
// images are 400x400 WebP, licences are public domain or CC0 only, author and source are present,
// and the total image size stays under 9 MB. Exits 1 on any failure.

import { execFile } from 'node:child_process';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '../../../data/photos');
const IMG = join(OUT, 'img');
const MAX_BYTES = 9 * 1024 * 1024;
const LICENCE = /^(Public domain|PD-[A-Za-z0-9.-]+|Public Domain Mark[ A-Za-z0-9.]*|CC0( 1\.0)?)$/;
const CATS = new Set(['venue', 'athlete', 'action', 'equipment', 'place']);
const failures = [];
const fail = (msg) => failures.push(msg);

const index = JSON.parse(readFileSync(join(OUT, 'index.json'), 'utf8'));
if (!Array.isArray(index)) throw new Error('index.json is not an array');

const ids = new Set();
const sources = new Map();
for (const e of index) {
  const tag = e.id;
  if (!/^[a-z0-9-]+$/.test(e.id)) fail(`${tag}: bad id`);
  if (ids.has(e.id)) fail(`${tag}: duplicate id`);
  ids.add(e.id);
  if (!CATS.has(e.cat)) fail(`${tag}: bad cat ${e.cat}`);
  for (const l of ['en', 'fr', 'de']) if (!e.name?.[l]) fail(`${tag}: no name.${l}`);
  const c = e.credit || {};
  if (!LICENCE.test(c.licence || '')) fail(`${tag}: licence not public domain / CC0: "${c.licence}"`);
  if (/^CC0/.test(c.licence || '') && c.licenceUrl !== 'https://creativecommons.org/publicdomain/zero/1.0') fail(`${tag}: bad CC0 url`);
  if (/^(Public domain|PD-|Public Domain Mark)/.test(c.licence || '') && c.licenceUrl !== null) fail(`${tag}: public domain entry must have licenceUrl null`);
  if (!c.author || /<|>/.test(c.author) || /&[a-z#0-9]+;/i.test(c.author)) fail(`${tag}: author missing or not plain text`);
  if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^<>"\s]+$/.test(c.source || '')) fail(`${tag}: bad source`);
  if (sources.has(c.source)) fail(`${tag}: same source as ${sources.get(c.source)}`);
  sources.set(c.source, tag);
}

const files = readdirSync(IMG).filter((f) => f.endsWith('.webp'));
for (const f of readdirSync(IMG)) if (!f.endsWith('.webp')) fail(`img/${f}: not a .webp`);
for (const id of ids) if (!files.includes(`${id}.webp`)) fail(`${id}: no img/${id}.webp`);
for (const f of files) if (!ids.has(f.replace(/\.webp$/, ''))) fail(`img/${f}: no index entry`);

let total = 0;
for (const f of files) {
  const p = join(IMG, f);
  total += statSync(p).size;
  if (!existsSync(p)) continue;
  const { stdout } = await run('identify', ['-format', '%w %h %m', p + '[0]']);
  const [w, h, fmt] = stdout.trim().split(' ');
  if (w !== '400' || h !== '400') fail(`${f}: ${w}x${h}, expected 400x400`);
  if (fmt !== 'WEBP') fail(`${f}: format ${fmt}, expected WEBP`);
}
if (total > MAX_BYTES) fail(`total ${total} bytes > 9 MB`);

console.log(`${index.length} entries, ${files.length} images, ${(total / 1048576).toFixed(2)} MB`);
if (failures.length) {
  console.error(`FAILED (${failures.length}):\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('OK');
