import { fileURLToPath } from 'node:url';
import { build, type Rolldown } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Le dossier `client/`, racine du build Vite. */
const CLIENT_DIR = fileURLToPath(new URL('../..', import.meta.url));

/** Construit le client en mémoire (rien n'est écrit) et donne les modules de chaque fichier produit. */
async function bundledModules(mode: string): Promise<string[]> {
  const output = (await build({
    root: CLIENT_DIR,
    mode,
    logLevel: 'silent',
    build: { write: false },
  })) as Rolldown.RolldownOutput;
  return output.output.flatMap((file) =>
    file.type === 'chunk' ? file.moduleIds.map((id) => id.replaceAll('\\', '/')) : [],
  );
}

const MOCK_MODULES = [
  'src/network/MockServerAdapter.ts',
  'src/mocks/fixtures/game-session.fixture.ts',
];

describe('build du client', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // Une variable du shell passe avant les fichiers `.env` : on l'écarte pour ne lire qu'eux.
  it('npm run build (mode server) laisse le serveur simulé et ses scénarios hors du build', async () => {
    vi.stubEnv('VITE_CONNECTION_MODE', undefined);

    const modules = await bundledModules('production');

    expect(modules).toContainEqual(expect.stringMatching(/src\/App\.ts$/));
    for (const mock of MOCK_MODULES) {
      expect(modules).not.toContainEqual(expect.stringContaining(mock));
    }
  }, 30_000);

  it('vite build --mode mock garde le serveur simulé et le scénario game-session', async () => {
    vi.stubEnv('VITE_CONNECTION_MODE', undefined);

    const modules = await bundledModules('mock');

    for (const mock of MOCK_MODULES) {
      expect(modules).toContainEqual(expect.stringContaining(mock));
    }
  }, 30_000);
});
