import { connect as connectTcp, type AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import { WebSocket } from 'ws';
import type { GameEngine } from '../src/game/GameEngine.js';
import { PING_INTERVAL_MS, startConnectionManager } from '../src/network/connectionManager.js';
import { MAX_ROOMS, RoomManager, type Room } from '../src/network/roomManager.js';

describe('startConnectionManager', () => {
  let rooms: RoomManager;
  /** Une partie publique déjà ouverte, que `join` rejoint. */
  let room: Room;
  let engine: GameEngine;
  let server: Server;
  const clients: WebSocket[] = [];

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    rooms = new RoomManager();
    room = rooms.create('public')!;
    engine = room.engine;
    server = startConnectionManager(0, { rooms, pageUrl: () => 'http://192.168.1.20:3000' });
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
    client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName, code: room.code }));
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

        client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice', code: room.code }));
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
      ['un code non textuel', { type: 'JOIN_LOBBY', playerName: 'Alice', code: 3 }],
      ['une visibilité inconnue', { type: 'CREATE_ROOM', playerName: 'Alice', visibility: 'x' }],
      ['une partie sans pseudo', { type: 'CREATE_ROOM', visibility: 'public' }],
      ['un type inconnu', { type: 'INCONNU' }],
    ])('refuse %s', async (_cas, message) => {
      const client = await connect();

      client.send(JSON.stringify({ code: room.code, ...message }));
      await flush(client);

      expect(engine.getPlayersCount()).toBe(0);
      expect(rooms.listPublic()).toHaveLength(1);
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

      client.send(
        JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'A'.repeat(2000), code: room.code }),
      );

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

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2', code: room.code }));
      await flush(client);

      expect(received).toEqual([{ type: 'JOIN_REJECTED', reason: 'game_in_progress' }]);
      expect(engine.getPlayer(playerId)?.playerName).toBe('Alice');
      expect(engine.phase).toBe('playing');
    });
  });

  describe('JOIN_LOBBY répété', () => {
    it("remplace le joueur du socket : l'ancien disparaît, le nouveau pseudo est pris en compte", async () => {
      const { client, playerId } = await join('Alice');

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2', code: room.code }));
      await flush(client);

      expect(engine.buildLobbyStatus().players.map((p) => p.playerName)).toEqual(['Alice2']);
      expect(engine.getPlayer(playerId)).toBeUndefined();
    });

    it('annonce le nouvel identifiant au client, qui en a besoin pour jouer', async () => {
      const { client, playerId } = await join('Alice');
      const received: { type: string; playerId?: string }[] = [];
      client.on('message', (data) => received.push(JSON.parse(data.toString())));

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2', code: room.code }));
      await flush(client);

      const joined = received.find((message) => message.type === 'PLAYER_JOINED');
      expect(joined?.playerId).toBeDefined();
      expect(joined?.playerId).not.toBe(playerId);
    });

    it('continue de déplacer le joueur du socket après le remplacement', async () => {
      const { client } = await join('Alice');

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2', code: room.code }));
      await flush(client);
      const newId = engine.buildLobbyStatus().players[0]?.playerId as string;
      await startGame();
      client.send(JSON.stringify({ type: 'MOVE', playerId: newId, direction: 'right' }));
      await flush(client);

      expect(engine.getPlayer(newId)?.col).toBe(2);
    });

    it('libère la place du joueur à la fermeture du socket', async () => {
      const { client } = await join('Alice');

      client.send(JSON.stringify({ type: 'JOIN_LOBBY', playerName: 'Alice2', code: room.code }));
      await flush(client);
      client.close();

      await vi.waitFor(() => expect(engine.getPlayersCount()).toBe(0));
    });
  });

  describe('parties publiques et privées', () => {
    type Message = { type: string } & Record<string, unknown>;

    /** Envoie `message` et rend tout ce que le serveur a répondu. */
    async function ask(client: WebSocket, message: object): Promise<Message[]> {
      const received: Message[] = [];
      const listener = (data: { toString(): string }) =>
        received.push(JSON.parse(data.toString()) as Message);
      client.on('message', listener);
      client.send(JSON.stringify(message));
      await flush(client);
      client.off('message', listener);
      return received;
    }

    async function host(playerName: string, visibility: 'public' | 'private') {
      const client = await connect();
      const [joined] = await ask(client, { type: 'CREATE_ROOM', playerName, visibility });
      return { client, joined: joined!, code: joined!.code as string };
    }

    it('crée une partie : son code, son lien et l’identifiant du créateur, avant son arrivée', async () => {
      const client = await connect();

      const messages = await ask(client, {
        type: 'CREATE_ROOM',
        playerName: 'Alice',
        visibility: 'private',
      });

      expect(messages.map(({ type }) => type)).toEqual([
        'ROOM_JOINED',
        'PLAYER_JOINED',
        'LOBBY_STATUS',
        'GAME_STATE',
      ]);
      const [joined, arrival] = messages;
      expect(joined).toMatchObject({
        visibility: 'private',
        inviteUrl: `http://192.168.1.20:3000/#partie=${joined!.code}`,
      });
      expect(joined!.code).toMatch(/^[A-HJKMNP-Z2-9]{5}$/);
      expect(arrival!.playerId).toBe(joined!.playerId);
    });

    it('ne liste que les parties publiques', async () => {
      await join('Zoé');
      const alice = await host('Alice', 'public');
      await host('Bob', 'private');
      const visitor = await connect();

      expect(await ask(visitor, { type: 'LIST_ROOMS' })).toEqual([
        {
          type: 'ROOM_LIST',
          rooms: [
            { code: room.code, hostName: 'Zoé', playerCount: 1, maxPlayers: 4 },
            { code: alice.code, hostName: 'Alice', playerCount: 1, maxPlayers: 4 },
          ],
        },
      ]);
    });

    it('retire de la liste une partie lancée', async () => {
      await startGame();
      await join('Bob');
      engine.startGame();
      const visitor = await connect();

      expect(engine.phase).toBe('playing');
      expect(await ask(visitor, { type: 'LIST_ROOMS' })).toEqual([
        { type: 'ROOM_LIST', rooms: [] },
      ]);
    });

    it('rejoint une partie privée avec son code, même en minuscules', async () => {
      const { code } = await host('Alice', 'private');
      const bob = await connect();

      const [joined] = await ask(bob, {
        type: 'JOIN_LOBBY',
        playerName: 'Bob',
        code: ` ${code.toLowerCase()} `,
      });

      expect(joined).toMatchObject({ type: 'ROOM_JOINED', code, visibility: 'private' });
      expect(rooms.find(code)?.engine.getPlayersCount()).toBe(2);
    });

    it('refuse un code inconnu', async () => {
      const client = await connect();

      expect(await ask(client, { type: 'JOIN_LOBBY', playerName: 'Bob', code: 'ZZZZZ' })).toEqual([
        { type: 'JOIN_REJECTED', reason: 'room_not_found' },
      ]);
    });

    it('deux parties ne se voient pas : ni joueurs, ni lancement', async () => {
      const alice = await host('Alice', 'private');
      await join('Zoé');
      await join('Bob');
      const received: unknown[] = [];
      alice.client.on('message', (data) => received.push(data));

      engine.startGame();
      await flush(alice.client);

      expect(received).toEqual([]);
      expect(rooms.find(alice.code)?.engine.phase).toBe('lobby');
    });

    it('le quatrième joueur apprend qu’il est entré avant que la partie se lance', async () => {
      await join('A');
      await join('B');
      await join('C');
      const client = await connect();

      const messages = await ask(client, {
        type: 'JOIN_LOBBY',
        playerName: 'D',
        code: room.code,
      });

      const types = messages.map(({ type }) => type);
      expect(types[0]).toBe('ROOM_JOINED');
      expect(types).toContain('GAME_STARTED');
    });

    it('supprime une partie quand son dernier joueur part', async () => {
      const { client, code } = await host('Alice', 'public');

      client.close();

      await vi.waitFor(() => expect(rooms.find(code)).toBeUndefined());
    });

    it('changer de partie libère la place dans l’ancienne', async () => {
      const { client, code } = await host('Alice', 'public');

      await ask(client, { type: 'JOIN_LOBBY', playerName: 'Alice', code: room.code });

      expect(rooms.find(code)).toBeUndefined();
      expect(engine.getPlayersCount()).toBe(1);
    });

    it('refuse une nouvelle partie au-delà de MAX_ROOMS', async () => {
      while (rooms.create('private')) {
        // Remplit le serveur.
      }
      expect(MAX_ROOMS).toBeGreaterThan(1);

      const { joined } = await host('Alice', 'public');

      expect(joined).toEqual({ type: 'JOIN_REJECTED', reason: 'server_full' });
    });
  });

  it('coupe un client qui ne répond plus, et garde les autres', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const pinged = startConnectionManager(0, { rooms });
    try {
      await new Promise((resolve) => pinged.once('listening', resolve));
      const { port } = pinged.address() as AddressInfo;
      const open = async (autoPong: boolean) => {
        const client = new WebSocket(`ws://localhost:${port}`, { autoPong });
        clients.push(client);
        await new Promise((resolve) => client.once('open', resolve));
        return client;
      };
      const silent = await open(false);
      const alive = await open(true);
      const closed = new Promise((resolve) => silent.once('close', resolve));

      vi.advanceTimersByTime(PING_INTERVAL_MS);
      await flush(alive);
      vi.advanceTimersByTime(PING_INTERVAL_MS);
      await closed;

      expect(alive.readyState).toBe(WebSocket.OPEN);
    } finally {
      vi.useRealTimers();
      for (const client of clients) {
        client.terminate();
      }
      await new Promise((resolve) => pinged.close(resolve));
    }
  });
});
