#!/usr/bin/env node
// Builds data/photos/index.json and data/photos/img/<id>.webp from list.js.
// Public domain and CC0 pictures from Wikimedia Commons only (see README.md).
// Node only, no dependency. Requests run one at a time, at least 1.5 s apart.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '../../../data/photos');
const IMG = join(OUT, 'img');
const CACHE = join(HERE, '.cache');
const RAW = join(CACHE, 'raw');
const UA = 'image-collector/1.0';
const GAP_MS = 1500;
const MAX_TRIES = 6;
const SIZE = 400;
const CATS = new Set(['venue', 'athlete', 'action', 'equipment', 'place']);
const GRAVITIES = new Set(['center', 'north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest']);
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
// Copyright-free only: public domain and CC0. Everything else (CC BY, CC BY-SA, GFDL...) is rejected.
const ALLOWED = /^(Public domain|PD-[A-Za-z0-9.-]+|Public Domain Mark[ A-Za-z0-9.]*|CC0( 1\.0)?)$/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJSON = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fallback);
const save = (p, v) => writeFileSync(p, JSON.stringify(v, null, 1) + '\n');
const sha1 = (s) => createHash('sha1').update(s).digest('hex');

let lastAt = 0;
// One request at a time, GAP_MS apart; honours Retry-After on 429/503, up to MAX_TRIES.
async function politeGet(url) {
  for (let attempt = 1; ; attempt++) {
    const wait = lastAt + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastAt = Date.now();
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status === 429 || res.status === 503) {
      if (attempt >= MAX_TRIES) throw new Error(`HTTP ${res.status} after ${attempt} tries`);
      const retry = Number(res.headers.get('retry-after'));
      const delay = retry > 0 ? retry * 1000 : 5000 * 2 ** (attempt - 1);
      console.warn(`  HTTP ${res.status}, waiting ${Math.round(delay / 1000)} s`);
      await sleep(delay);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.slice(0, 120)}`);
    return res;
  }
}

async function api(base, params) {
  const url = `${base}?${new URLSearchParams({ ...params, format: 'json', formatversion: '2' })}`;
  return (await politeGet(url)).json();
}

const stripHtml = (s) =>
  (s || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

// Wikidata P18 for each Q-id that has no file name in list.js.
async function resolveWikidata(qids, cache) {
  const todo = [...new Set(qids.filter((q) => !(q in cache)))];
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    const data = await api(WIKIDATA, { action: 'wbgetentities', ids: batch.join('|'), props: 'claims' });
    for (const q of batch) {
      const claim = data.entities?.[q]?.claims?.P18?.[0];
      cache[q] = claim ? claim.mainsnak.datavalue.value : null;
    }
    save(join(CACHE, 'wikidata.json'), cache);
  }
  return cache;
}

// imageinfo for a batch of 40 titles; the result is cached per title.
async function fetchInfo(titles, cache) {
  const todo = titles.filter((t) => !(t in cache));
  for (let i = 0; i < todo.length; i += 40) {
    const batch = todo.slice(i, i + 40);
    const data = await api(COMMONS, {
      action: 'query',
      titles: batch.map((t) => 'File:' + t).join('|'),
      prop: 'imageinfo',
      iiprop: 'url|size|extmetadata',
      iiurlwidth: '500',
      redirects: '1',
    });
    const alias = new Map();
    for (const n of [...(data.query.normalized || []), ...(data.query.redirects || [])]) alias.set(n.from, n.to);
    const pages = new Map(data.query.pages.map((p) => [p.title, p]));
    for (const t of batch) {
      let key = 'File:' + t;
      while (alias.has(key)) key = alias.get(key);
      const page = pages.get(key);
      if (!page || page.missing || !page.imageinfo) {
        console.error(`  not found on Commons: ${t}`);
        continue;
      }
      const ii = page.imageinfo[0];
      const m = ii.extmetadata || {};
      const v = (k) => m[k]?.value;
      cache[t] = {
        title: key.replace(/^File:/, ''),
        width: ii.width,
        height: ii.height,
        url: ii.url,
        thumburl: ii.thumburl,
        licence: v('LicenseShortName') || '',
        copyrighted: v('Copyrighted') || '',
        restrictions: v('Restrictions') || '',
        licenceUrl: v('LicenseUrl') || '',
        artist: stripHtml(v('Artist')),
        credit: stripHtml(v('Credit')),
      };
    }
    save(join(CACHE, 'info.json'), cache);
  }
  return cache;
}

function licenceUrl(licence) {
  if (/^CC0/.test(licence)) return 'https://creativecommons.org/publicdomain/zero/1.0';
  return null; // public domain: no licence URL
}

// Commons serves only some thumbnail widths (500 and the standard steps below); other widths answer 400.
const STEPS = [500, 960, 1280, 1500, 1920, 2560];

// Smallest step whose short side stays >= SIZE (so the 400 px crop is not an upscale), else the original.
function downloadUrl(info) {
  const short = Math.min(info.width, info.height);
  const need = Math.ceil((SIZE * info.width) / short);
  const step = STEPS.find((s) => s >= need);
  if (!step || step >= info.width || !info.thumburl) return info.url;
  return info.thumburl.replace('/500px-', `/${step}px-`);
}

async function download(info) {
  const url = downloadUrl(info);
  const ext = extname(new URL(url).pathname).toLowerCase() || '.img';
  const file = join(RAW, sha1(url) + ext);
  if (!existsSync(file)) {
    let res;
    try {
      res = await politeGet(url);
    } catch (err) {
      if (url === info.url || !info.url) throw err;
      console.warn(`  thumbnail refused, using the original: ${url.slice(0, 100)}`);
      return download({ ...info, thumburl: null });
    }
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return file;
}

const convert = (args) =>
  new Promise((resolveP, reject) =>
    execFile('convert', args, (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolveP(stdout))),
  );

async function toWebp(src, dest, gravity) {
  await convert([
    `${src}[0]`,
    '-auto-orient',
    '-background', 'white',
    '-flatten',
    '-resize', `${SIZE}x${SIZE}^`,
    '-gravity', gravity,
    '-crop', `${SIZE}x${SIZE}+0+0`,
    '+repage',
    '-strip',
    '-quality', '75',
    dest,
  ]);
}

async function main() {
  const { default: list } = await import(pathToFileURL(join(HERE, 'list.js')).href);
  mkdirSync(RAW, { recursive: true });
  mkdirSync(IMG, { recursive: true });
  const errors = [];
  const ids = new Set();
  const sources = new Map();

  for (const it of list) {
    if (!/^[a-z0-9-]+$/.test(it.id)) errors.push(`${it.id}: bad id`);
    if (ids.has(it.id)) errors.push(`${it.id}: duplicate id`);
    ids.add(it.id);
    if (!CATS.has(it.cat)) errors.push(`${it.id}: bad cat ${it.cat}`);
    for (const l of ['en', 'fr', 'de']) if (!it.name?.[l]) errors.push(`${it.id}: no name.${l}`);
    if (it.gravity && !GRAVITIES.has(it.gravity)) errors.push(`${it.id}: bad gravity ${it.gravity}`);
    if (!it.file && !it.wikidata) errors.push(`${it.id}: needs file or wikidata`);
  }
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }

  const wdCache = readJSON(join(CACHE, 'wikidata.json'), {});
  const infoCache = readJSON(join(CACHE, 'info.json'), {});
  const convCache = readJSON(join(CACHE, 'converted.json'), {});

  await resolveWikidata(list.filter((it) => !it.file).map((it) => it.wikidata), wdCache);
  const files = list.map((it) => {
    if (it.file) return it.file.replace(/^File:/, '').trim();
    const f = wdCache[it.wikidata];
    if (!f) errors.push(`${it.id}: no P18 on ${it.wikidata}`);
    return f ? f.trim() : null;
  });
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  await fetchInfo([...new Set(files)], infoCache);

  const index = [];
  const rejects = [];
  const keep = new Set();
  for (let n = 0; n < list.length; n++) {
    const it = list[n];
    const title = files[n];
    const info = infoCache[title];
    const fail = (why) => rejects.push(`${it.id} [${title}]: ${why}`);
    if (!info) {
      fail('not on Commons');
      continue;
    }
    if (sources.has(info.title)) {
      fail(`same file as ${sources.get(info.title)}`);
      continue;
    }
    const licence = info.licence;
    if (!ALLOWED.test(licence)) {
      fail(`licence not allowed: "${licence}"`);
      continue;
    }
    if (info.copyrighted === 'True' && !/^CC0/.test(licence)) {
      fail('marked copyrighted, and not CC0');
      continue;
    }
    if (info.restrictions) {
      fail(`has restrictions, check by hand: "${info.restrictions.slice(0, 120)}"`);
      continue;
    }
    if (Math.min(info.width, info.height) < SIZE) {
      fail(`too small ${info.width}x${info.height}`);
      continue;
    }
    const name = info.artist || info.credit;
    const author = !name || /^((anonymous\s*)?(unknown( author)?\s*)+|own work|cc0|tennis racket)$/i.test(name) ? 'Unknown' : name;
    sources.set(info.title, it.id);
    keep.add(it.id);

    const gravity = it.gravity || 'center';
    const dest = join(IMG, `${it.id}.webp`);
    const stamp = `${info.title}|${gravity}|${downloadUrl(info)}`;
    if (!(existsSync(dest) && convCache[it.id] === stamp)) {
      process.stdout.write(`  convert ${it.id}\n`);
      const src = await download(info);
      await toWebp(src, dest, gravity);
      convCache[it.id] = stamp;
      save(join(CACHE, 'converted.json'), convCache);
    }

    index.push({
      id: it.id,
      cat: it.cat,
      name: { en: it.name.en, fr: it.name.fr, de: it.name.de },
      credit: {
        author,
        licence,
        licenceUrl: licenceUrl(licence),
        source: `https://commons.wikimedia.org/wiki/File:${encodeURI(info.title.replace(/ /g, '_')).replace(/[#?]/g, encodeURIComponent)}`,
      },
    });
  }

  if (rejects.length) {
    console.error(`${rejects.length} rejected:\n  ${rejects.join('\n  ')}`);
    console.error('index.json not written: fix list.js and rerun.');
    process.exit(1);
  }

  index.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const f of readdirSync(IMG)) if (!keep.has(f.replace(/\.webp$/, ''))) rmSync(join(IMG, f));
  writeFileSync(join(OUT, 'index.json'), JSON.stringify(index) + '\n');

  const size = (p) => statSync(p).size;
  const total = index.reduce((s, e) => s + size(join(IMG, e.id + '.webp')), 0);
  const count = (key) => index.reduce((m, e) => ((m[key(e)] = (m[key(e)] || 0) + 1), m), {});
  console.log(`${index.length} entries; ${(total / 1048576).toFixed(2)} MB of images`);
  console.log('by category:', JSON.stringify(count((e) => e.cat)));
  console.log('by licence:', JSON.stringify(count((e) => e.credit.licence)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
