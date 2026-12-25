import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { startConnectionManager } from './network/connectionManager.js';
import { lanAddresses } from './network/lanAddress.js';
import { servePage } from './network/staticPage.js';

const PORT = Number(process.env.PORT) || 3000;

/** Le client construit par `npm run build`, absent de l'image Docker. */
const CLIENT_DIR = fileURLToPath(new URL('../../client/dist', import.meta.url));
const hasPage = existsSync(CLIENT_DIR);

/** Adresse donnée aux invités. Relue à chaque partie : elle change avec le réseau. */
function pageUrl(port: number): string | null {
  // PUBLIC_URL remplace l'adresse détectée, si le PC a plusieurs réseaux par exemple.
  if (process.env.PUBLIC_URL) {
    return process.env.PUBLIC_URL.replace(/\/+$/, '');
  }
  const [address = 'localhost'] = lanAddresses(networkInterfaces());
  return hasPage ? `http://${address}:${port}` : null;
}

/** Exporté pour que les tests puissent l’arrêter. */
export const server = startConnectionManager(PORT, { servePage: servePage(CLIENT_DIR), pageUrl });

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? `Le port ${PORT} est déjà utilisé : le serveur tourne sans doute déjà.`
      : error,
  );
  process.exit(1);
});

server.on('listening', () => {
  if (!hasPage) {
    console.log('Page du jeu non construite : seules les connexions WebSocket sont servies.');
    return;
  }
  console.log(`Sur ce PC : http://localhost:${PORT}`);
  for (const address of lanAddresses(networkInterfaces())) {
    console.log(`Pour les autres joueurs du réseau : http://${address}:${PORT}`);
  }
});
