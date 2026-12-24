import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@shared/protocol/messages';
import type { AppEvents } from '../../src/core/AppEvents';
import { EventBus } from '../../src/core/EventBus';
import { bridgeConnection } from '../../src/network/connectionBridge';
import { FakeConnection } from '../helpers/FakeConnection';
import { recordEvents, type RecordedEvent } from '../helpers/recordEvents';

const ALICE = { playerId: 'p1', playerName: 'Alice' };
const BOB = { playerId: 'p2', playerName: 'Bob' };

function playerJoined(player: typeof ALICE): ServerMessage {
  return { type: 'PLAYER_JOINED', ...player };
}

/** L'entrée acceptée : le seul message qui donne au client son identifiant. */
function roomJoined({ playerId }: typeof ALICE): ServerMessage {
  return { type: 'ROOM_JOINED', playerId, code: 'ABCDE', visibility: 'public', inviteUrl: null };
}

/** Chaque message serveur du protocole partagé, et l'événement sous lequel il doit être publié. */
const SERVER_MESSAGES: [event: RecordedEvent[0], message: ServerMessage][] = [
  ['server:ROOM_LIST', { type: 'ROOM_LIST', rooms: [] }],
  ['server:PLAYER_JOINED', playerJoined(ALICE)],
  ['server:LOBBY_STATUS', { type: 'LOBBY_STATUS', players: [ALICE, BOB] }],
  ['server:GAME_STARTED', { type: 'GAME_STARTED', players: ['p1', 'p2'] }],
  ['server:POSITION_UPDATED', { type: 'POSITION_UPDATED', playerId: 'p1', col: 1, row: 1 }],
  [
    'server:GAME_STATE',
    {
      type: 'GAME_STATE',
      players: [{ playerId: 'p1', col: 1, row: 1, alive: true }],
    },
  ],
  [
    'server:BOMB_PLACED',
    {
      type: 'BOMB_PLACED',
      bombId: 'b1',
      playerId: 'p1',
      col: 1,
      row: 1,
    },
  ],
  [
    'server:BOMB_EXPLODED',
    {
      type: 'BOMB_EXPLODED',
      bombId: 'b1',
      col: 1,
      row: 1,
      affectedCells: [{ col: 1, row: 1 }],
    },
  ],
];

/** Un pont posé entre une connexion ouverte et un bus dont on enregistre les événements. */
function setup() {
  const connection = new FakeConnection();
  connection.open = true;
  // Un abonné qui échoue fait échouer le test, au lieu d'être signalé dans la console.
  const bus = new EventBus<AppEvents>((error) => {
    throw error;
  });
  const unbridge = bridgeConnection(connection, bus);
  // Abonné après le pont : une demande est enregistrée une fois que le pont l'a traitée.
  const events = recordEvents(bus);

  return { connection, bus, unbridge, events };
}

describe('bridgeConnection', () => {
  describe('connexion → bus', () => {
    it.each(SERVER_MESSAGES)('publie %s avec le message pour donnée', (event, message) => {
      const { connection, events } = setup();

      connection.receive(message);

      expect(events).toEqual([[event, message]]);
    });

    it("publie les messages dans l'ordre où ils arrivent", () => {
      const { connection, events } = setup();

      for (const [, message] of SERVER_MESSAGES) {
        connection.receive(message);
      }

      expect(events).toEqual(SERVER_MESSAGES);
    });
  });

  describe('bus → connexion', () => {
    it('envoie JOIN_LOBBY pour input:join', () => {
      const { connection, bus } = setup();

      bus.emit('input:join', { playerName: 'Louka', code: 'ABCDE' });

      expect(connection.sent).toEqual([{ type: 'JOIN_LOBBY', playerName: 'Louka', code: 'ABCDE' }]);
    });

    it('envoie CREATE_ROOM pour input:host', () => {
      const { connection, bus } = setup();

      bus.emit('input:host', { playerName: 'Louka', visibility: 'private' });

      expect(connection.sent).toEqual([
        { type: 'CREATE_ROOM', playerName: 'Louka', visibility: 'private' },
      ]);
    });

    it('envoie LIST_ROOMS pour input:listRooms', () => {
      const { connection, bus } = setup();

      bus.emit('input:listRooms');

      expect(connection.sent).toEqual([{ type: 'LIST_ROOMS' }]);
    });

    it("n'envoie rien pour input:bomb tant que le joueur n'a pas rejoint le lobby", () => {
      const { connection, bus } = setup();

      bus.emit('input:bomb');

      expect(connection.sent).toEqual([]);
    });

    it('envoie PLACE_BOMB pour input:bomb quand le joueur est dans le lobby', () => {
      const { connection, bus } = setup();

      bus.emit('input:join', { playerName: 'Alice', code: 'ABCDE' });
      connection.receive(roomJoined(ALICE));
      bus.emit('input:bomb');

      expect(connection.sent).toEqual([
        { type: 'JOIN_LOBBY', playerName: 'Alice', code: 'ABCDE' },
        { type: 'PLACE_BOMB', playerId: 'p1' },
      ]);
    });

    it('envoie START_GAME pour input:start', () => {
      const { connection, bus } = setup();

      bus.emit('input:start');

      expect(connection.sent).toEqual([{ type: 'START_GAME' }]);
    });

    it("publie connection:error quand l'envoi échoue, sans faire échouer la publication", () => {
      const { connection, bus, events } = setup();
      connection.open = false;

      expect(() => bus.emit('input:join', { playerName: 'Louka', code: 'ABCDE' })).not.toThrow();

      expect(connection.sent).toEqual([]);
      expect(events).toEqual([
        ['connection:error', { error: new Error('FakeConnection : la connexion est fermée.') }],
        ['input:join', { playerName: 'Louka', code: 'ABCDE' }],
      ]);
    });
  });

  describe('identifiant du joueur local', () => {
    it('publie session:joined juste avant le ROOM_JOINED qui le donne', () => {
      const { connection, events } = setup();

      connection.receive(roomJoined(ALICE));

      expect(events).toEqual([
        ['session:joined', { playerId: 'p1' }],
        ['server:ROOM_JOINED', roomJoined(ALICE)],
      ]);
    });

    it("l'envoie dans MOVE, même après l'arrivée d'un autre joueur", () => {
      const { connection, bus } = setup();
      connection.receive(roomJoined(ALICE));
      connection.receive(playerJoined(ALICE));
      connection.receive(playerJoined(BOB));

      bus.emit('input:move', { direction: 'left' });

      expect(connection.sent).toEqual([{ type: 'MOVE', playerId: 'p1', direction: 'left' }]);
    });

    it("n'envoie pas MOVE tant que le serveur n'a pas accepté le joueur", () => {
      const { connection, bus } = setup();
      connection.receive(playerJoined(ALICE));

      bus.emit('input:move', { direction: 'up' });

      expect(connection.sent).toEqual([]);
    });

    it('prend le nouvel identifiant quand le joueur entre dans une autre partie', () => {
      const { connection, bus } = setup();
      connection.receive(roomJoined(ALICE));
      connection.receive(roomJoined(BOB));

      bus.emit('input:move', { direction: 'down' });

      expect(connection.sent).toEqual([{ type: 'MOVE', playerId: 'p2', direction: 'down' }]);
    });
  });

  describe('une fois le pont défait', () => {
    it('ne publie plus les messages du serveur', () => {
      const { connection, unbridge, events } = setup();

      unbridge();
      connection.receive(playerJoined(ALICE));

      expect(connection.handlerCount).toBe(0);
      expect(events).toEqual([]);
    });

    it("n'envoie plus les demandes du joueur", () => {
      const { connection, bus, unbridge } = setup();
      bus.emit('input:join', { playerName: 'Alice', code: 'ABCDE' });
      connection.receive(roomJoined(ALICE));

      unbridge();
      bus.emit('input:join', { playerName: 'Alice', code: 'ABCDE' });
      bus.emit('input:move', { direction: 'up' });

      expect(connection.sent).toEqual([{ type: 'JOIN_LOBBY', playerName: 'Alice', code: 'ABCDE' }]);
    });
  });

  it("n'ouvre ni ne ferme la connexion : c'est le rôle de App", () => {
    const { connection, unbridge } = setup();

    unbridge();

    expect(connection.connectCalls).toBe(0);
    expect(connection.disconnectCalls).toBe(0);
  });
});
