import type { ClientMessage } from '@shared/protocol/messages';
import type { AppEventBus } from '../core/AppEvents';
import type { IGameConnection } from './IGameConnection';

/**
 * Relie la connexion et le bus d'événements, dans les deux sens :
 *
 * - connexion → bus : chaque message du serveur est publié sous `server:<TYPE>`, et
 *   l'identifiant du joueur local sous `session:joined` dès qu'il est connu ;
 * - bus → connexion : les demandes du joueur (`input:*`) partent sous la forme
 *   des messages du protocole partagé.
 *
 * Le pont n'ouvre ni ne ferme la connexion : `App` s'en charge. Un envoi qui
 * échoue (connexion fermée, par exemple) est publié sur `connection:error` au
 * lieu de remonter chez la couche qui a publié la demande.
 *
 * @returns la fonction qui défait le pont : plus rien ne passe, dans aucun sens.
 */
export function bridgeConnection(connection: IGameConnection, bus: AppEventBus): () => void {
  /** Identifiant du joueur local, donné par le serveur à son entrée dans une partie. */
  let ownPlayerId: string | undefined;

  function send(message: ClientMessage): void {
    try {
      connection.send(message);
    } catch (error) {
      bus.emit('connection:error', { error });
    }
  }

  const unsubscribers = [
    connection.onMessage((message) => {
      if (message.type === 'ROOM_JOINED') {
        ownPlayerId = message.playerId;
        bus.emit('session:joined', { playerId: ownPlayerId });
      }

      bus.emit(`server:${message.type}`, message);
    }),

    bus.on('input:host', ({ playerName, visibility }) => {
      send({ type: 'CREATE_ROOM', playerName, visibility });
    }),

    bus.on('input:join', ({ playerName, code }) => {
      send({ type: 'JOIN_LOBBY', playerName, code });
    }),

    bus.on('input:listRooms', () => {
      send({ type: 'LIST_ROOMS' });
    }),

    bus.on('input:move', ({ direction }) => {
      // Sans identifiant, le déplacement ne peut pas être décrit : il n'est pas envoyé.
      if (ownPlayerId !== undefined) {
        send({ type: 'MOVE', playerId: ownPlayerId, direction });
      }
    }),

    bus.on('input:bomb', () => {
      if (ownPlayerId !== undefined) {
        send({ type: 'PLACE_BOMB', playerId: ownPlayerId });
      }
    }),

    bus.on('input:start', () => {
      send({ type: 'START_GAME' });
    }),
  ];

  return () => {
    for (const unsubscribe of unsubscribers) {
      unsubscribe();
    }
  };
}
