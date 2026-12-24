import { connect as connectTcp, type AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, type WebSocketServer } from 'ws';
import { GameEngine } from '../src/game/GameEngine.js';
import { startConnectionManager } from '../src/network/connectionManager.js';

describe('startConnectionManager', () => {
  let engine: GameEngine;
  let server: WebSocketServer;
  const clients: WebSocket[] = [];

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    engine = new GameEngine();
    server = startConnectionManager(0, engine);
    await new Promise((resolve) => server.once('listening', resolve));
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) {
      client.terminate();
    }
    await new Promise((resolve) => server.close(resolve));
    vi.restoreAllMocks();
  });

  async function connect(): Promise<WebSocket> {
    const { port } = server.address() as AddressInfo;
    const client = new WebSocket(`ws://localhost:${port}`);
    clients.push(client);
    await new Promise((resolve, reject) => {
      client.once('open', resolve);
      client.once('error', reject);
    });
    return client;
  }

  /**
   * Attend que le serveur ait traité ce que ce client a déjà envoyé : il répond au ping
   * dans l'ordre des trames reçues, donc après les messages qui le précèdent.
   */
  async function flush(client: WebSocket): Promise<void> {
    await new Promise((resolve) => {
      client.once('pong', resolve);
      client.ping();
    });
  }

  async function join(playerName: string): Promise<{ client: WebSocket; playerId: string }> {
    const known = new Set(engine.buildLobbyStatus().players.map((p) => p.playerId));
    const client = await connect();
    client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName }));
    await flush(client);

    const joined = engine.buildLobbyStatus().players.find((p) => !known.has(p.playerId));
    if (!joined) {
      throw new Error(`${playerName} n'a pas pu rejoindre le lobby`);
    }
    return { client, playerId: joined.playerId };
  }

  /** Lance la partie, avec un second joueur si besoin. */
  async function startGame(): Promise<void> {
    if (engine.getPlayersCount() < 2) {
      await join('Zoé');
    }
    engine.startGame();
  }

  describe('messages invalides', () => {
    it.each(['null', '42', '"texte"', 'true', '[]', '{', ''])(
      'ignore %j sans interrompre le traitement du client',
      async (payload) => {
        const client = await connect();

        client.send(payload);
        await flush(client);

        client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice' }));
        await flush(client);
        expect(engine.getPlayersCount()).toBe(1);
      },
    );
  });

  describe('validation des messages', () => {
    it.each([
      ['un pseudo absent', { type: 'JOIN_LOBBY' }],
      ['un pseudo vide', { type: 'JOIN_LOBBY', playerName: '   ' }],
      ['un pseudo trop long', { type: 'JOIN_LOBBY', playerName: 'A'.repeat(16) }],
      ['un pseudo non textuel', { type: 'JOIN_LOBBY', playerName: { toString: 1, valueOf: 1 } }],
      ['un type inconnu', { type: 'INCONNU' }],
    ])('refuse %s', async (_cas, message) => {
      const client = await connect();

      client.send(JSON.stringify(message));
      await flush(client);

      expect(engine.getPlayersCount()).toBe(0);
    });

    it('retire les espaces autour du pseudo', async () => {
      await join('  Alice  ');

      expect(engine.buildLobbyStatus().players[0]?.playerName).toBe('Alice');
    });

    it.each(['zzz', '', null, 3])('ne diffuse pas la direction invalide %j', async (direction) => {
      const { client, playerId } = await join('Alice');
      const movePlayer = vi.spyOn(engine, 'movePlayer');

      client.send(JSON.stringify({ type: 'MOVE', playerId, direction }));
      await flush(client);

      expect(movePlayer).not.toHaveBeenCalled();
    });
  });

  describe('erreurs de protocole', () => {
    /** Ouvre une connexion WebSocket sans la bibliothèque `ws`, qui refuse d'envoyer une trame invalide. */
    async function sendRawFrame(frame: Buffer): Promise<void> {
      const { port } = server.address() as AddressInfo;
      const socket = connectTcp(port, 'localhost');
      const closed = new Promise((resolve) => socket.once('close', resolve));
      socket.on('error', () => {});
      socket.once('data', () => socket.write(frame));
      socket.write(
        [
          'GET / HTTP/1.1',
          'Host: localhost',
          'Upgrade: websocket',
          'Connection: Upgrade',
          'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
          'Sec-WebSocket-Version: 13',
          '\r\n',
        ].join('\r\n'),
      );
      await closed;
    }

    it('ferme le client fautif sans interrompre les autres', async () => {
      const { client, playerId } = await join('Alice');
      await startGame();

      // Trame texte non masquée : interdite pour un client par la RFC 6455.
      await sendRawFrame(Buffer.from([0x81, 0x01, 0x41]));

      client.send(JSON.stringify({ type: 'MOVE', playerId, direction: 'right' }));
      await flush(client);
      expect(engine.getPlayer(playerId)?.col).toBe(2);
    });

    it('ferme la connexion qui envoie un message trop volumineux', async () => {
      const client = await connect();
      const closed = new Promise<number>((resolve) => client.once('close', resolve));

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'A'.repeat(2000) }));

      expect(await closed).toBe(1009);
    });
  });

  describe('identité du joueur', () => {
    it('déplace le joueur rattaché au socket', async () => {
      const { client, playerId } = await join('Alice');
      await startGame();

      client.send(JSON.stringify({ type: 'MOVE', playerId, direction: 'right' }));
      await flush(client);

      expect(engine.getPlayer(playerId)?.col).toBe(2);
    });

    it("refuse le MOVE d'un socket qui n'a pas rejoint le lobby", async () => {
      const { playerId } = await join('Alice');
      await startGame();
      const intruder = await connect();

      intruder.send(JSON.stringify({ type: 'MOVE', playerId, direction: 'right' }));
      await flush(intruder);

      expect(engine.getPlayer(playerId)?.col).toBe(1);
    });

    it("refuse le PLACE_BOMB d'un socket qui n'a pas rejoint le lobby", async () => {
      const { playerId } = await join('Alice');
      const placeBomb = vi.spyOn(engine, 'placeBomb');
      const intruder = await connect();

      intruder.send(JSON.stringify({ type: 'PLACE_BOMB', playerId }));
      await flush(intruder);

      expect(placeBomb).not.toHaveBeenCalled();
    });

    it("n'agit jamais sur un autre joueur, même avec son identifiant", async () => {
      const alice = await join('Alice');
      const bob = await join('Bob');
      await startGame();
      const bobCol = engine.getPlayer(bob.playerId)?.col;

      alice.client.send(
        JSON.stringify({ type: 'MOVE', playerId: bob.playerId, direction: 'left' }),
      );
      await flush(alice.client);

      expect(engine.getPlayer(bob.playerId)?.col).toBe(bobCol);
      expect(engine.getPlayer(alice.playerId)?.col).toBe(1);
    });
  });

  describe('lancement de la partie', () => {
    it("ignore le START_GAME d'un client hors du salon", async () => {
      await join('Alice');
      await join('Bob');
      const intruder = await connect();

      intruder.send(JSON.stringify({ type: 'START_GAME' }));
      await flush(intruder);

      expect(engine.phase).toBe('lobby');
    });

    it("lance la partie à la demande d'un joueur du salon", async () => {
      await join('Alice');
      const { client } = await join('Bob');

      client.send(JSON.stringify({ type: 'START_GAME' }));
      await flush(client);

      expect(engine.phase).toBe('playing');
    });

    it('annonce la victoire quand la connexion adverse se ferme', async () => {
      const alice = await join('Alice');
      const bob = await join('Bob');
      const received: { type: string; winnerId?: string }[] = [];
      alice.client.on('message', (data) => received.push(JSON.parse(data.toString())));
      await startGame();

      bob.client.close();

      await vi.waitFor(() =>
        expect(received.find(({ type }) => type === 'GAME_OVER')?.winnerId).toBe(alice.playerId),
      );
    });

    it('garde en jeu un joueur qui redemande à rejoindre en pleine partie', async () => {
      const { client, playerId } = await join('Alice');
      await startGame();
      await flush(client);
      const received: unknown[] = [];
      client.on('message', (data) => received.push(JSON.parse(data.toString())));

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2' }));
      await flush(client);

      expect(received).toEqual([{ type: 'JOIN_REJECTED', reason: 'game_in_progress' }]);
      expect(engine.getPlayer(playerId)?.playerName).toBe('Alice');
      expect(engine.phase).toBe('playing');
    });
  });

  describe('JOIN_LOBBY répété', () => {
    it("remplace le joueur du socket : l'ancien disparaît, le nouveau pseudo est pris en compte", async () => {
      const { client, playerId } = await join('Alice');

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2' }));
      await flush(client);

      expect(engine.buildLobbyStatus().players.map((p) => p.playerName)).toEqual(['Alice2']);
      expect(engine.getPlayer(playerId)).toBeUndefined();
    });

    it("annonce le nouvel identifiant au client, qui en a besoin pour jouer", async () => {
      const { client, playerId } = await join('Alice');
      const received: { type: string; playerId?: string }[] = [];
      client.on('message', (data) => received.push(JSON.parse(data.toString())));

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2' }));
      await flush(client);

      const joined = received.find((message) => message.type === 'PLAYER_JOINED');
      expect(joined?.playerId).toBeDefined();
      expect(joined?.playerId).not.toBe(playerId);
    });

    it('continue de déplacer le joueur du socket après le remplacement', async () => {
      const { client } = await join('Alice');

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2' }));
      await flush(client);
      const newId = engine.buildLobbyStatus().players[0]?.playerId as string;
      await startGame();
      client.send(JSON.stringify({ type: 'MOVE', playerId: newId, direction: 'right' }));
      await flush(client);

      expect(engine.getPlayer(newId)?.col).toBe(2);
    });

    it('libère la place du joueur à la fermeture du socket', async () => {
      const { client } = await join('Alice');

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2' }));
      await flush(client);
      client.close();

      await vi.waitFor(() => expect(engine.getPlayersCount()).toBe(0));
    });
  });
});
