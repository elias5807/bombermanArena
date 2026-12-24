import type {
  GameOverMessage,
  MoveMessage,
  RoomVisibility,
  ServerMessage,
} from '@shared/protocol/messages';
import type { EventBus } from './EventBus';

/** Direction d'un déplacement, telle que le protocole partagé la définit. */
export type Direction = MoveMessage['direction'];

/**
 * État de la connexion au serveur, réel ou simulé. Publié par `App`, qui ouvre
 * et ferme la connexion, et par le pont connexion ↔ bus pour un envoi qui échoue.
 */
export interface ConnectionEvents {
  /** La connexion est ouverte : les messages peuvent partir et arriver. */
  'connection:opened': undefined;
  /** Le client a fermé la connexion, qui était ouverte (`App.stop()`). */
  'connection:closed': undefined;
  /**
   * La connexion ouverte s'est coupée sans que le client le demande (serveur arrêté,
   * réseau perdu). L'application est revenue à l'arrêt : `start()` en ouvre une neuve.
   */
  'connection:lost': undefined;
  /** La connexion n'a pas pu s'ouvrir, ou un message n'a pas pu être envoyé. */
  'connection:error': { error: unknown };
}

/**
 * Messages reçus du serveur : un événement `server:<TYPE>` par message du
 * protocole partagé, avec le message tel quel pour donnée. Par exemple
 * `server:LOBBY_STATUS` porte un `LobbyStatusMessage`.
 *
 * La liste est déduite de `ServerMessage` : un message ajouté à `shared/` a
 * aussitôt son événement, sans rien modifier ici.
 */
export type ServerEvents = {
  [Message in ServerMessage as `server:${Message['type']}`]: Message;
};

/**
 * Ce que le joueur demande. Publié par les couches qui lisent ses actions
 * (`input/`, `ui/`) ; le pont connexion ↔ bus en fait des messages pour le serveur.
 */
export interface InputEvents {
  /** Créer une partie sous ce nom et y entrer. */
  'input:host': { playerName: string; visibility: RoomVisibility };
  /** Rejoindre sous ce nom la partie qui a ce code. */
  'input:join': { playerName: string; code: string };
  /** Demander la liste des parties publiques : la réponse est `server:ROOM_LIST`. */
  'input:listRooms': undefined;
  /** Se déplacer d'une case. */
  'input:move': { direction: Direction };
  /** Poser une bombe. Transmis au serveur via PLACE_BOMB. */
  'input:bomb': undefined;
  /** Lancer la partie depuis la salle d'attente. */
  'input:start': undefined;
}

/**
 * Ce que le client sait de sa propre session. Publié par le pont connexion ↔ bus.
 */
export interface SessionEvents {
  /**
   * Le joueur local a rejoint la salle d'attente sous cet identifiant. Publié une
   * fois par entrée dans une partie, juste avant le `server:ROOM_JOINED` qui la confirme.
   */
  'session:joined': { playerId: string };
}

/** Issue d'une partie, vue par le joueur local. */
export type GameOutcome = 'victory' | 'defeat' | 'draw';

/**
 * Ce que le client déduit de l'état du jeu. Publié par `GameState` (`state/`).
 */
export interface StateEvents {
  /**
   * La partie est finie, annoncée par le serveur (`GAME_OVER`). Publié une fois par partie.
   * `winnerId` est le survivant, `null` s'il n'y en a aucun (`outcome` vaut alors `draw`).
   */
  'state:gameOver': {
    winnerId: string | null;
    outcome: GameOutcome;
    scores: GameOverMessage['scores'];
  };
}

/**
 * Catalogue des événements du bus de l'application : nom de l'événement → type
 * de sa donnée. Le préfixe dit d'où vient l'information : `connection:` la
 * liaison avec le serveur, `server:` ce que le serveur annonce, `input:` ce que
 * le joueur demande, `session:` ce que le client sait de lui-même, `state:` ce
 * qu'il déduit de l'état du jeu.
 */
export type AppEvents = ConnectionEvents & ServerEvents & InputEvents & SessionEvents & StateEvents;

/** Le bus de l'application, tel que les couches le reçoivent de `App`. */
export type AppEventBus = EventBus<AppEvents>;
