import { once } from 'node:events';
import { createServer, type AddressInfo, type Server } from 'node:net';
import type * as Fs from 'node:fs';
import type * as Os from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';

/** La page du jeu est-elle construite ? Dépend du PC, donc simulé ici. */
let hasPage = true;

vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof Fs>()),
  existsSync: () => hasPage,
}));

vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof Os>()),
  networkInterfaces: () => ({
    'Wi-Fi': [{ family: 'IPv4', internal: false, address: '192.168.1.20' }],
  }),
}));

/** Un port que personne n'écoute. */
async function freePort(): Promise<number> {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/** Ces tests lancent le vrai `src/index.ts`, celui de `npm start`. */
describe('démarrage du serveur', () => {
  let port: number;
  let logs: string[];
  /** À fermer après chaque test, dans l'ordre. */
  let opened: Server[];

  beforeEach(async () => {
    hasPage = true;
    logs = [];
    opened = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => void logs.push(line));
    port = await freePort();
    vi.stubEnv('PORT', String(port));
    vi.stubEnv('PUBLIC_URL', '');
    vi.resetModules(); // `index.ts` démarre à son chargement : il doit être rechargé
  });

  afterEach(async () => {
    for (const server of opened) {
      await new Promise((resolve) => server.close(resolve));
    }
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function start(): Promise<void> {
    const { server } = await import('../src/index.js');
    opened.push(server);
    await once(server, 'listening');
  }

  /** Lien d'invitation donné à un joueur qui héberge une partie. */
  async function hostedInviteUrl(): Promise<unknown> {
    const client = new WebSocket(`ws://localhost:${port}`);
    await once(client, 'open');
    client.send(
      JSON.stringify({ type: 'CREATE_ROOM', playerName: 'Alice', visibility: 'private' }),
    );
    const [data] = await once(client, 'message');
    client.close();
    await once(client, 'close');
    return JSON.parse(String(data)).inviteUrl;
  }

  it('écoute sur PORT, affiche les adresses du jeu et donne un lien du réseau local', async () => {
    await start();

    expect(logs).toEqual([
      `Serveur démarré, en écoute sur le port ${port}`,
      `Sur ce PC : http://localhost:${port}`,
      `Pour les autres joueurs du réseau : http://192.168.1.20:${port}`,
    ]);
    expect(await hostedInviteUrl()).toMatch(
      new RegExp(`^http://192\\.168\\.1\\.20:${port}/#partie=\\w+$`),
    );
  });

  it('donne l’adresse de PUBLIC_URL quand elle est définie', async () => {
    vi.stubEnv('PUBLIC_URL', 'https://jeu.test/');
    await start();

    expect(await hostedInviteUrl()).toMatch(/^https:\/\/jeu\.test\/#partie=\w+$/);
  });

  it('sans page construite, accepte les joueurs mais ne donne aucun lien', async () => {
    hasPage = false;
    await start();

    expect(logs).toEqual([
      `Serveur démarré, en écoute sur le port ${port}`,
      'Page du jeu non construite : seules les connexions WebSocket sont servies.',
    ]);
    expect(await hostedInviteUrl()).toBeNull();
  });

  it('si le port est déjà pris, le dit et s’arrête', async () => {
    const other = createServer().listen(port);
    opened.push(other);
    await once(other, 'listening');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    await import('../src/index.js');
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));

    expect(error).toHaveBeenCalledWith(
      `Le port ${port} est déjà utilisé : le serveur tourne sans doute déjà.`,
    );
  });
});
