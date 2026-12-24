import { describe, expect, it } from 'vitest';
import {
  parseServerAddress,
  ServerAddress,
  type AddressStorage,
  type ServerAddressOptions,
} from '../../src/serverAddress';

const DEFAULT_URL = 'ws://localhost:3000';

/** Stockage en mémoire, comme `localStorage` d'un lancement à l'autre. */
function memoryStorage(): AddressStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

const createAddress = (options: Partial<ServerAddressOptions> = {}) =>
  new ServerAddress({ defaultUrl: DEFAULT_URL, canChoose: true, ...options });

describe('parseServerAddress', () => {
  it.each([
    ['192.168.1.20', 'ws://192.168.1.20:3000'],
    ['  192.168.1.20:4000 ', 'ws://192.168.1.20:4000'],
    ['pc-de-bob', 'ws://pc-de-bob:3000'],
    ['192.168.1.20/', 'ws://192.168.1.20:3000'],
    ['ws://192.168.1.20:3000', 'ws://192.168.1.20:3000'],
    ['http://192.168.1.20:3000/#partie=K7M2P', 'ws://192.168.1.20:3000'],
    ['https://jeu.example/#partie=K7M2P', 'wss://jeu.example'],
  ])('« %s » désigne %s', (text, expected) => {
    expect(parseServerAddress(text)).toBe(expected);
  });

  it.each(['', '   ', 'pas une adresse', 'ftp://192.168.1.20', '192.168.1.20:99999'])(
    '« %s » n’est pas une adresse',
    (text) => {
      expect(parseServerAddress(text)).toBeNull();
    },
  );
});

describe('ServerAddress', () => {
  it('part de l’adresse par défaut, puis suit le choix du joueur', () => {
    const server = createAddress();
    expect(server.url).toBe(DEFAULT_URL);

    expect(server.choose('192.168.1.20')).toBe(true);
    expect(server.url).toBe('ws://192.168.1.20:3000');
  });

  it('garde l’adresse actuelle si la saisie n’en est pas une', () => {
    const server = createAddress();

    expect(server.choose('pas une adresse')).toBe(false);
    expect(server.url).toBe(DEFAULT_URL);
  });

  it('retient le choix au lancement suivant', () => {
    const storage = memoryStorage();
    createAddress({ storage }).choose('192.168.1.20');

    expect(createAddress({ storage }).url).toBe('ws://192.168.1.20:3000');
  });

  it('page servie par le serveur de jeu : l’adresse s’impose, même si une autre est retenue', () => {
    const storage = memoryStorage();
    createAddress({ storage }).choose('192.168.1.20');
    const server = createAddress({ storage, canChoose: false });

    expect(server.url).toBe(DEFAULT_URL);
    expect(server.choose('192.168.1.30')).toBe(false);
    expect(server.url).toBe(DEFAULT_URL);
  });

  it('fonctionne sans stockage : le choix vaut pour ce lancement', () => {
    const refuse = () => {
      throw new Error('stockage interdit');
    };
    const server = createAddress({ storage: { getItem: refuse, setItem: refuse } });

    expect(server.url).toBe(DEFAULT_URL);
    expect(server.choose('192.168.1.20')).toBe(true);
    expect(server.url).toBe('ws://192.168.1.20:3000');
  });
});
