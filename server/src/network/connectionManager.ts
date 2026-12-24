import { randomUUID } from 'node:crypto';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ClientMessage,
  Direction,
  JoinRejectionReason,
  RoomVisibility,
  ServerMessage,
} from '@bomberman-area/shared';
import { normalizeCode, RoomManager, type Room } from './roomManager.js';

/** Même limite que le champ du client, qui ne protège pas d'un client modifié. */
const MAX_PLAYER_NAME_LENGTH = 15;

/** Taille maximale d'un message, en octets : le protocole n'échange que de petits objets JSON. */
const MAX_MESSAGE_BYTES = 1024;

/**
 * Intervalle des pings. Un PC mis en veille ou sorti du réseau ne ferme pas sa connexion : sans
 * réponse au ping précédent, elle est coupée, sinon son joueur bloquerait la partie.
 */
export const PING_INTERVAL_MS = 5000;

/** Nombre de caractères d'un message invalide recopiés dans les logs. */
const MAX_LOGGED_CHARACTERS = 200;

const VISIBILITIES: readonly unknown[] = ['public', 'private'] satisfies RoomVisibility[];

const DIRECTIONS: readonly unknown[] = ['up', 'down', 'left', 'right'] satisfies Direction[];

/** @returns le pseudo sans espaces autour, ou `null` s'il est vide, trop long ou n'est pas un texte. */
function parsePlayerName(value: unknown): string | null {
  const playerName = typeof value === 'string' ? value.trim() : '';
  return playerName.length > 0 && playerName.length <= MAX_PLAYER_NAME_LENGTH ? playerName : null;
}

/**
 * Décode et valide un message reçu : rien ne garantit qu'un client respecte le protocole.
 *
 * @returns le message, ou `null` s'il est mal formé ou de type inconnu.
 */
function parseClientMessage(raw: string): ClientMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }

  const message = parsed as Record<string, unknown>;
  switch (message.type) {
    case 'JOIN_LOBBY': {
      const playerName = parsePlayerName(message.playerName);
      return playerName && typeof message.code === 'string'
        ? { type: 'JOIN_LOBBY', playerName, code: normalizeCode(message.code) }
        : null;
    }
    case 'CREATE_ROOM': {
      const playerName = parsePlayerName(message.playerName);
      return playerName && VISIBILITIES.includes(message.visibility)
        ? { type: 'CREATE_ROOM', playerName, visibility: message.visibility as RoomVisibility }
        : null;
    }
    case 'MOVE':
      return DIRECTIONS.includes(message.direction) ? (parsed as ClientMessage) : null;
    case 'PLACE_BOMB':
    case 'START_GAME':
    case 'LIST_ROOMS':
      return parsed as ClientMessage;
    default:
      return null;
  }
}

export interface ConnectionManagerOptions {
  /** Parties en cours : à fournir dans un test pour les observer. */
  rooms?: RoomManager;
  /** Répond aux requêtes HTTP, sur le même port que les WebSockets. */
  servePage?: RequestListener;
  /** Adresse de la page à donner aux invités pour le port écouté, `null` s'il n'y a pas de page. */
  pageUrl?: (port: number) => string | null;
}

/** La place d'un client dans une partie. */
interface Seat {
  room: Room;
  playerId: string;
}

/** Démarre le serveur : la page du jeu en HTTP et les parties en WebSocket, sur un seul port. */
export function startConnectionManager(
  port: number,
  { rooms = new RoomManager(), servePage, pageUrl = () => null }: ConnectionManagerOptions = {},
): Server {
  const server = createServer(servePage ?? ((_request, response) => response.writeHead(404).end()));
  const wss = new WebSocketServer({ server, maxPayload: MAX_MESSAGE_BYTES });
  // `ws` répète ici les erreurs de `server`. Sans écouteur, Node s'arrêterait avant que l'appelant,
  // qui écoute `server`, puisse les expliquer.
  wss.on('error', () => {});

  const responsive = new WeakSet<WebSocket>();
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!responsive.delete(socket)) {
        socket.terminate();
        continue;
      }
      socket.ping();
    }
  }, PING_INTERVAL_MS);
  server.on('close', () => clearInterval(heartbeat));

  /** Lien d'invitation. Le code est dans le fragment, que le navigateur n'envoie pas au serveur. */
  function inviteUrl(code: string): string | null {
    const url = pageUrl((server.address() as AddressInfo).port);
    return url && `${url}/#partie=${code}`;
  }

  wss.on('connection', (socket: WebSocket) => {
    console.log('Un joueur vient de se connecter');

    responsive.add(socket);
    socket.on('pong', () => responsive.add(socket));

    let seat: Seat | undefined;

    function send(message: ServerMessage): void {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(message));
      }
    }

    function reject(reason: JoinRejectionReason): void {
      send({ type: 'JOIN_REJECTED', reason });
    }

    /** Fait entrer le joueur dans `room`, à la place de celle qu'il occupait. */
    function enter(room: Room, playerName: string): void {
      const refusal = room === seat?.room ? null : room.engine.joinRefusal;
      if (refusal) {
        reject(refusal);
        return;
      }
      // Un socket ne porte qu'un joueur : le précédent est remplacé.
      const previous = seat;
      previous?.room.engine.removePlayer(previous.playerId);

      seat = { room, playerId: randomUUID() };
      const { code, visibility } = room;
      // Annoncé avant l'arrivée, qui peut lancer la partie quand le salon devient plein.
      send({
        type: 'ROOM_JOINED',
        playerId: seat.playerId,
        code,
        visibility,
        inviteUrl: inviteUrl(code),
      });
      room.engine.addPlayer(socket, playerName, seat.playerId);
      if (previous) {
        rooms.discardIfEmpty(previous.room);
      }
      console.log(`${playerName} a rejoint la partie ${code}`);
    }

    // Sans écouteur, Node arrête tout le serveur dès qu'un client envoie une trame invalide.
    // `ws` ferme ensuite la connexion : le départ du joueur est traité par `close`.
    socket.on('error', (error) => {
      console.warn("Erreur sur la connexion d'un joueur :", error.message);
    });

    socket.on('message', (data) => {
      const message = parseClientMessage(data.toString());
      if (!message) {
        console.error(
          'Message invalide reçu :',
          JSON.stringify(data.toString().slice(0, MAX_LOGGED_CHARACTERS)),
        );
        return;
      }

      switch (message.type) {
        case 'CREATE_ROOM':
        case 'JOIN_LOBBY': {
          // En pleine partie, retirer le joueur lui ferait perdre sa place sans pouvoir revenir.
          if (seat?.room.engine.phase === 'playing') {
            reject('game_in_progress');
            break;
          }
          if (message.type === 'CREATE_ROOM') {
            const room = rooms.create(message.visibility);
            if (room) {
              enter(room, message.playerName);
            } else {
              reject('server_full');
            }
          } else {
            const room = rooms.find(message.code);
            if (room) {
              enter(room, message.playerName);
            } else {
              reject('room_not_found');
            }
          }
          break;
        }

        case 'LIST_ROOMS': {
          send({ type: 'ROOM_LIST', rooms: rooms.listPublic() });
          break;
        }

        case 'MOVE': {
          // L'identité vient du socket : le `playerId` du message, diffusé à tous, n'est pas fiable.
          seat?.room.engine.movePlayer(seat.playerId, message.direction);
          break;
        }

        case 'PLACE_BOMB': {
          seat?.room.engine.placeBomb(seat.playerId);
          break;
        }

        case 'START_GAME': {
          // Seul un joueur du salon peut lancer la partie.
          seat?.room.engine.startGame();
          break;
        }
      }
    });

    socket.on('close', () => {
      console.log("Un joueur s'est déconnecté");
      if (seat) {
        seat.room.engine.removePlayer(seat.playerId);
        rooms.discardIfEmpty(seat.room);
      }
    });
  });

  server.listen(port, () => {
    console.log(`Serveur démarré, en écoute sur le port ${(server.address() as AddressInfo).port}`);
  });
  return server;
}
