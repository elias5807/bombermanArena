import { readFile } from 'node:fs/promises';
import type { RequestListener } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** `assets/index-Bx3k9_aQ.js`, contrairement à `assets/sprites/sol.png`. */
const HASHED_FILE = /^\/assets\/[^/]+-[\w-]{8}\.\w+$/;

/** La même politique que l'exécutable (`client/src-tauri/tauri.conf.json`), sans ce qui lui est propre. */
const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' data: ws: wss:",
    'worker-src blob:',
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

/**
 * Sert `/sante` (contrôle de l'état du serveur) et les fichiers de `directory` (le client
 * construit), et rien d'autre : un chemin qui en sort,
 * un fichier absent ou un type inconnu donne une erreur 404.
 */
export function servePage(directory: string): RequestListener {
  const root = resolve(directory);

  return async (request, response) => {
    const fail = (status: number) => {
      response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(status === 404 ? 'Page introuvable' : 'Requête refusée');
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      fail(405);
      return;
    }

    let path: string;
    try {
      path = decodeURIComponent((request.url ?? '/').split('?')[0] ?? '/');
    } catch {
      fail(400);
      return;
    }

    if (path === '/sante') {
      response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('ok');
      return;
    }

    const file = resolve(join(root, path === '/' ? 'index.html' : path));
    const contentType = CONTENT_TYPES[extname(file)];
    if (!file.startsWith(root + sep) || !contentType) {
      fail(404);
      return;
    }

    try {
      const content = await readFile(file);
      response.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': contentType,
        'Content-Length': content.length,
        // Seuls les fichiers construits par Vite ont une empreinte dans leur nom.
        'Cache-Control': HASHED_FILE.test(path)
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch {
      fail(404);
    }
  };
}
