import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/* Local static server (same files GitHub Pages would publish). npm start → http://localhost:3030 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.jpg': 'image/jpeg',
};
const PUBLIC = /^\/(index\.html|sw\.js|manifest\.webmanifest|CHANGELOG\.md|assets\/|play\/|src\/|styles\/|vendor\/|data\/|puzzles\/|maps\/|tests\/fixtures\/)/;

createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT) || !PUBLIC.test(path)) return res.writeHead(404).end('Not found');
  try {
    if ((await stat(file)).isDirectory()) return res.writeHead(302, { Location: `${path}/` }).end();
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(Number(process.env.PORT) || 3030, () => console.log(`http://localhost:${Number(process.env.PORT) || 3030}`));
