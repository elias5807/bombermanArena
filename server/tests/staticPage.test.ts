import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, request, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { servePage } from '../src/network/staticPage.js';

describe('servePage', () => {
  let folder: string;
  let server: Server;

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'page-'));
    await mkdir(join(folder, 'dist', 'assets', 'sprites'), { recursive: true });
    await writeFile(join(folder, 'secret.html'), 'secret');
    await writeFile(join(folder, 'dist', 'index.html'), '<h1>Jeu</h1>');
    await writeFile(join(folder, 'dist', 'notes.txt'), 'type non servi');
    await writeFile(join(folder, 'dist', 'assets', 'index-Bx3k9_aQ.js'), 'js');
    await writeFile(join(folder, 'dist', 'assets', 'sprites', 'sol.png'), 'png');
    server = createServer(servePage(join(folder, 'dist')));
    await new Promise<void>((resolve) => server.listen(0, resolve));
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(folder, { recursive: true });
  });

  /** Sans `fetch`, qui simplifie les `..` avant l'envoi. */
  async function get(path: string, method = 'GET') {
    const { port } = server.address() as AddressInfo;
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      request({ port, path, method, agent: false }, resolve).on('error', reject).end();
    });
    let body = '';
    for await (const chunk of response) {
      body += String(chunk);
    }
    return { status: response.statusCode, headers: response.headers, body };
  }

  it('sert la page avec sa politique de sécurité', async () => {
    const { status, headers, body } = await get('/?x=1');

    expect(status).toBe(200);
    expect(body).toBe('<h1>Jeu</h1>');
    expect(headers['content-type']).toBe('text/html; charset=utf-8');
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['cache-control']).toBe('no-cache');
  });

  it('ne garde longtemps en cache que les fichiers au nom unique', async () => {
    expect((await get('/assets/index-Bx3k9_aQ.js')).headers['cache-control']).toContain(
      'immutable',
    );
    expect((await get('/assets/sprites/sol.png')).headers['cache-control']).toBe('no-cache');
  });

  it('répond à /sante', async () => {
    expect(await get('/sante')).toMatchObject({ status: 200, body: 'ok' });
  });

  it.each([
    '/absent.html',
    '/notes.txt',
    '/assets',
    '/../secret.html',
    '/%2e%2e/secret.html',
    '/..%5csecret.html',
    '/%00.html',
  ])('répond 404 à %s', async (path) => {
    const { status, body } = await get(path);

    expect(status).toBe(404);
    expect(body).not.toContain('secret');
  });

  it('refuse une adresse mal encodée et une autre méthode que GET ou HEAD', async () => {
    expect((await get('/%zz')).status).toBe(400);
    expect((await get('/', 'POST')).status).toBe(405);
    expect(await get('/', 'HEAD')).toMatchObject({ status: 200, body: '' });
  });
});
