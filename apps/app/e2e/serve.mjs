// Servidor de las pruebas E2E: sirve dist/ como Cloudflare, con dist/_headers y comprimido.
// Uso: node e2e/serve.mjs [puerto]
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../dist', import.meta.url));
const port = Number(process.argv[2] ?? 4173);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Lee `_headers`: una línea sin sangría es la ruta; las que siguen, sus encabezados. */
function parseHeaders(text) {
  const rules = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '' || line.startsWith('#')) continue;
    if (/^\s/.test(line)) {
      const colon = line.indexOf(':');
      rules.at(-1).headers.push([line.slice(0, colon).trim(), line.slice(colon + 1).trim()]);
    } else {
      rules.push({ pattern: line.trim(), headers: [] });
    }
  }
  return rules;
}

function matches(pattern, path) {
  return pattern.endsWith('*') ? path.startsWith(pattern.slice(0, -1)) : pattern === path;
}

function parsePath(url) {
  try {
    return decodeURIComponent(new URL(url, 'http://127.0.0.1').pathname);
  } catch {
    return undefined;
  }
}

/** El archivo pedido, o `index.html` para una ruta de la app. */
async function findFile(path) {
  const file = join(root, path);
  // Una ruta con bytes nulos o fuera de la carpeta no existe.
  if (extname(file) !== '' && file.startsWith(root + sep) && !file.includes('\0')) {
    try {
      return { file, body: await readFile(file) };
    } catch {
      // Sin ese archivo: Cloudflare responde con la app.
    }
  }
  const index = join(root, 'index.html');
  return { file: index, body: await readFile(index) };
}

const rules = parseHeaders(await readFile(join(root, '_headers'), 'utf8'));

createServer(async (request, response) => {
  const path = parsePath(request.url);
  if (path === undefined) {
    response.writeHead(400).end();
    return;
  }
  const { file, body } = await findFile(path);
  for (const { pattern, headers } of rules) {
    if (matches(pattern, path))
      for (const [name, value] of headers) response.setHeader(name, value);
  }
  response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  if (request.headers['accept-encoding']?.includes('gzip')) {
    response.setHeader('Content-Encoding', 'gzip').end(gzipSync(body));
  } else {
    response.end(body);
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Listo en http://127.0.0.1:${String(port)}`);
});
