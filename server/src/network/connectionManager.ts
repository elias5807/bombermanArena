import { WebSocketServer, WebSocket } from 'ws';
import type { ClientMessage, Direction } from '@bomberman-area/shared';
import { GameEngine } from '../game/GameEngine.js';

/** Même limite que le champ du client, qui ne protège pas d'un client modifié. */
const MAX_PLAYER_NAME_LENGTH = 15;

/** Taille maximale d'un message, en octets : le protocole n'échange que de petits objets JSON. */
const MAX_MESSAGE_BYTES = 1024;

/** Nombre de caractères d'un message invalide recopiés dans les logs. */
const MAX_LOGGED_CHARACTERS = 200;

const DIRECTIONS: readonly unknown[] = ['up', 'down', 'left', 'right'] satisfies Direction[];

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
      const playerName = typeof message.playerName === 'string' ? message.playerName.trim() : '';
      return playerName.length > 0 && playerName.length <= MAX_PLAYER_NAME_LENGTH
        ? { type: 'JOIN_LOBBY', playerName }
        : null;
    }
    case 'MOVE':
      return DIRECTIONS.includes(message.direction) ? (parsed as ClientMessage) : null;
    case 'PLACE_BOMB':
    case 'START_GAME':
      return parsed as ClientMessage;
    default:
      return null;
  }
}

export function startConnectionManager(port: number, engine = new GameEngine()): WebSocketServer {
  const wss = new WebSocketServer({ port, maxPayload: MAX_MESSAGE_BYTES });

  console.log(`Serveur démarré, en écoute sur le port ${port}`);

  wss.on('connection', (socket: WebSocket) => {
    console.log('Un joueur vient de se connecter');

    let playerId: string | undefined;

    // Sans écouteur, Node arrête tout le serveur dès qu'un client envoie une trame invalide.
    // `ws` ferme ensuite la connexion : le départ du joueur est traité par `close`.
    socket.on('error', (error) => {
      console.warn('Erreur sur la connexion d\'un joueur :', error.message);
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
        case 'JOIN_LOBBY': {
          // En pleine partie, retirer le joueur lui ferait perdre sa place sans pouvoir revenir.
          if (playerId && engine.phase === 'playing') {
            engine.rejectJoin(socket, 'game_in_progress');
            break;
          }
          // Le client ne ferme pas son socket en quittant le salon : il revient par un nouveau
          // JOIN_LOBBY. Un socket ne porte qu'un joueur, le précédent est donc remplacé.
          if (playerId) {
            engine.removePlayer(playerId);
          }
          playerId = engine.addPlayer(socket, message.playerName) ?? undefined;
          console.log(
            `${message.playerName} a rejoint le lobby (id: ${playerId ?? 'refusé'})`,
          );
          break;
        }

        case 'MOVE': {
          // L'identité vient du socket : le `playerId` du message, diffusé à tous, n'est pas fiable.
          if (playerId) {
            engine.movePlayer(playerId, message.direction);
          }
          break;
        }

        case 'PLACE_BOMB': {
          if (playerId) {
            engine.placeBomb(playerId);
          }
          break;
        }

        case 'START_GAME': {
          // Seul un joueur du salon peut lancer la partie.
          if (playerId) {
            engine.startGame();
          }
          break;
        }
      }
    });

    socket.on('close', () => {
      console.log('Un joueur s\'est déconnecté');
      if (playerId) {
        engine.removePlayer(playerId);
      }
    });
  });

  return wss;
}