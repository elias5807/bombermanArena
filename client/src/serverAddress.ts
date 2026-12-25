import { CAN_CHOOSE_SERVER, SERVER_URL } from './config';

/** Port du serveur de jeu, quand une adresse saisie n'en donne pas. */
const DEFAULT_PORT = 3000;

const STORAGE_KEY = 'bombergreviste.serveur';

/** Schéma WebSocket qui correspond au schéma d'une adresse ou d'un lien d'invitation. */
const SOCKET_PROTOCOLS: Readonly<Record<string, string | undefined>> = {
  'ws:': 'ws:',
  'http:': 'ws:',
  'wss:': 'wss:',
  'https:': 'wss:',
};

/**
 * L'URL WebSocket que désigne `text` : une adresse (`192.168.1.20`, `192.168.1.20:3000`), une URL
 * ou un lien d'invitation. `null` si ce n'est rien de tout cela.
 */
export function parseServerAddress(text: string): string | null {
  const address = text.trim();
  // Chromium encode les espaces d'une adresse au lieu de la refuser.
  if (/\s/.test(address)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(address) ? address : `ws://${withPort(address)}`);
  } catch {
    return null;
  }
  const protocol = SOCKET_PROTOCOLS[url.protocol];
  return protocol ? `${protocol}//${url.host}` : null;
}

/** Une adresse sans schéma, avec le port par défaut si elle n'en a pas. */
function withPort(address: string): string {
  const [host] = address.split('/');
  return /:\d+$/.test(host) ? host : `${host}:${DEFAULT_PORT}`;
}

/** Ce qu'il faut du stockage du navigateur pour retenir l'adresse. */
export type AddressStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface ServerAddressOptions {
  /** Adresse utilisée tant que le joueur n'en a pas choisi. */
  defaultUrl: string;
  /** `false` quand l'adresse s'impose : la page vient déjà du serveur de jeu. */
  canChoose: boolean;
  /** Retient l'adresse choisie d'un lancement à l'autre. */
  storage?: AddressStorage;
}

/**
 * Adresse du serveur de jeu, lue à chaque ouverture de connexion. Dans l'application de bureau,
 * le joueur peut la changer pour rejoindre une partie hébergée sur un autre PC.
 */
export class ServerAddress {
  readonly canChoose: boolean;
  private current: string;
  private readonly storage: AddressStorage | undefined;

  constructor({ defaultUrl, canChoose, storage }: ServerAddressOptions) {
    this.canChoose = canChoose;
    this.storage = storage;
    this.current = (canChoose && this.readStored()) || defaultUrl;
  }

  /** L'URL WebSocket du serveur. */
  get url(): string {
    return this.current;
  }

  /**
   * Choisit le serveur que désigne `text` (voir `parseServerAddress`) et retient ce choix. La
   * connexion en cours ne change pas : c'est à l'appelant de la rouvrir.
   *
   * @returns `false` si `text` n'est pas une adresse, ou si l'adresse ne se choisit pas.
   */
  choose(text: string): boolean {
    const url = this.canChoose ? parseServerAddress(text) : null;
    if (!url) {
      return false;
    }
    this.current = url;
    try {
      this.storage?.setItem(STORAGE_KEY, url);
    } catch {
      // Stockage plein ou interdit : l'adresse vaut pour ce lancement seulement.
    }
    return true;
  }

  private readStored(): string | null {
    try {
      return parseServerAddress(this.storage?.getItem(STORAGE_KEY) ?? '');
    } catch {
      return null;
    }
  }
}

/** L'adresse que l'application utilise, d'après la configuration. */
export const serverAddress = new ServerAddress({
  defaultUrl: SERVER_URL,
  canChoose: CAN_CHOOSE_SERVER,
  storage: globalThis.localStorage,
});
