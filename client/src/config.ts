/**
 * URL par défaut du serveur WebSocket (serveur lancé en local sur le port 3000).
 */
export const DEFAULT_SERVER_URL = 'ws://localhost:3000';

/** Origine de la page dans l'exécutable Windows : personne n'y écoute. */
const TAURI_HOST = 'tauri.localhost';

type PageLocation = Pick<Location, 'protocol' | 'host'>;

/** `true` si la page `location` est celle de l'exécutable : aucun serveur de jeu ne l'a servie. */
export function isAppPage({ protocol, host }: PageLocation): boolean {
  return host === TAURI_HOST || (protocol !== 'http:' && protocol !== 'https:');
}

/**
 * URL du serveur qui a servi la page `location` : chez un invité, c'est le PC du créateur de la
 * partie. Dans l'exécutable, la page vient d'un fichier : c'est `DEFAULT_SERVER_URL`.
 */
export function pageServerUrl(location: PageLocation): string {
  if (isAppPage(location)) {
    return DEFAULT_SERVER_URL;
  }
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
}

/**
 * URL du serveur WebSocket auquel le client se connecte : le serveur qui a servi la page, ou
 * `DEFAULT_SERVER_URL` en développement, où c'est Vite qui la sert. Le joueur peut en choisir une
 * autre si `CAN_CHOOSE_SERVER` (voir `serverAddress.ts`).
 *
 * Surchargeable au build via la variable `VITE_SERVER_URL`
 * (ex. `VITE_SERVER_URL=ws://serveur:3000 npm run build`). Vite l'injecte à la
 * compilation : elle n'est pas modifiable une fois le client construit.
 */
export const SERVER_URL: string =
  import.meta.env.VITE_SERVER_URL ||
  (import.meta.env.PROD ? pageServerUrl(window.location) : DEFAULT_SERVER_URL);

/** Connexions possibles : serveur simulé (`mock`, hors ligne) ou serveur réel (`server`). */
export type ConnectionMode = 'mock' | 'server';

/**
 * Connexion par défaut : le serveur réel, en développement comme dans l'exécutable.
 * Le serveur simulé se demande explicitement (`npm run dev:mock`).
 */
export const DEFAULT_CONNECTION_MODE: ConnectionMode = 'server';

function readConnectionMode(value: string | undefined): ConnectionMode {
  if (!value) {
    return DEFAULT_CONNECTION_MODE;
  }
  if (value === 'mock' || value === 'server') {
    return value;
  }
  console.warn(
    `[config] VITE_CONNECTION_MODE="${value}" n'est ni "mock" ni "server" : ` +
      `mode "${DEFAULT_CONNECTION_MODE}" utilisé.`,
  );
  return DEFAULT_CONNECTION_MODE;
}

/**
 * Connexion que l'application ouvre au démarrage. Seul `App.ts` la lit : le
 * reste du client ne sait pas si le serveur est réel ou simulé.
 *
 * Surchargeable via la variable `VITE_CONNECTION_MODE`, dans les mêmes
 * conditions que `SERVER_URL`. `npm run dev:mock` la règle sur `mock` (fichier
 * `.env.mock`, lu par `vite --mode mock`).
 */
export const CONNECTION_MODE: ConnectionMode = readConnectionMode(
  import.meta.env.VITE_CONNECTION_MODE,
);

/**
 * `true` si le joueur peut choisir le serveur : dans l'exécutable et en développement. Une page
 * servie par le serveur de jeu ne parle qu'à lui, et le serveur simulé n'a pas d'adresse.
 */
export const CAN_CHOOSE_SERVER: boolean =
  CONNECTION_MODE === 'server' && (!import.meta.env.PROD || isAppPage(window.location));
