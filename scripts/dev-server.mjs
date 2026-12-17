// Server di sviluppo locale: serve i file statici e instrada /api/* alle funzioni Vercel (firma Web Request/Response).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const port = Number(process.env.PORT || 3000);

const envFile = join(root, '.env.development.local');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };

async function handleApi(req, res, pathname) {
  const file = join(root, normalize(pathname).replace(/^\/+/, '') + '.js');
  if (!file.startsWith(join(root, 'api')) || pathname.includes('/_') || !existsSync(file)) {
    res.writeHead(404).end('Not found');
    return;
  }
  const mod = await import(pathToFileURL(file).href + `?t=${(await stat(file)).mtimeMs}`);
  const handler = mod[req.method];
  if (!handler) {
    res.writeHead(405).end('Method not allowed');
    return;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const request = new Request(`http://localhost:${port}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
  });
  const response = await handler(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname.startsWith('/api/')) return await handleApi(req, res, pathname);
    const rel = normalize(pathname === '/' ? '/index.html' : pathname).replace(/^\/+/, '');
    const file = join(root, rel);
    if (!file.startsWith(root) || rel.startsWith('node_modules') || rel.startsWith('.')) return res.writeHead(404).end('Not found');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch (err) {
    if (err.code === 'ENOENT') return res.writeHead(404).end('Not found');
    console.error(err);
    res.writeHead(500).end('Errore server');
  }
}).listen(port, () => console.log(`Smart Phone House in ascolto su http://localhost:${port}`));
