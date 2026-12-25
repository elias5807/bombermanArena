// Messages envoyés par le client vers le serveur

/** Une partie publique figure dans la liste ; une partie privée se rejoint avec son code. */
export type RoomVisibility = 'public' | 'private';

/** Crée une partie et y fait entrer son créateur. Réponse : `ROOM_JOINED` ou `JOIN_REJECTED`. */
export interface CreateRoomMessage {
  type: 'CREATE_ROOM';
  playerName: string;
  visibility: RoomVisibility;
}

/** Demande la liste des parties publiques à rejoindre. Réponse : `ROOM_LIST`. */
export interface ListRoomsMessage {
  type: 'LIST_ROOMS';
}

/** Entre dans la partie `code`, publique ou privée. Réponse : `ROOM_JOINED` ou `JOIN_REJECTED`. */
export interface JoinLobbyMessage {
  type: 'JOIN_LOBBY';
  playerName: string;
  code: string;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface MoveMessage {
  type: 'MOVE';
  playerId: string;
  direction: Direction;
}

export interface PlaceBombMessage {
  type: 'PLACE_BOMB';
  playerId: string;
}

export interface StartGameMessage {
  type: 'START_GAME';
}

export type ClientMessage =
  | CreateRoomMessage
  | ListRoomsMessage
  | JoinLobbyMessage
  | MoveMessage
  | PlaceBombMessage
  | StartGameMessage;

// Messages envoyés par le serveur vers joueurs

/** Une partie publique, telle que la liste la présente. */
export interface RoomSummary {
  code: string;
  /** Pseudo du plus ancien joueur présent. */
  hostName: string;
  playerCount: number;
  maxPlayers: number;
}

/** Parties publiques qu'on peut rejoindre : ni pleines, ni en cours. */
export interface RoomListMessage {
  type: 'ROOM_LIST';
  rooms: RoomSummary[];
}

/**
 * Entrée acceptée dans une partie, envoyée au seul joueur concerné, avant son `PLAYER_JOINED`.
 */
export interface RoomJoinedMessage {
  type: 'ROOM_JOINED';
  /** Identifiant du joueur qui reçoit ce message. */
  playerId: string;
  code: string;
  visibility: RoomVisibility;
  /** Lien qui ouvre le jeu sur cette partie, ou `null` si le serveur ne sert pas la page. */
  inviteUrl: string | null;
}

export interface PlayerJoinedMessage {
  type: 'PLAYER_JOINED';
  playerId: string;
  playerName: string;
}

export interface LobbyStatusMessage {
  type: 'LOBBY_STATUS';
  players: { playerId: string; playerName: string }[];
}

export interface GameStartedMessage {
  type: 'GAME_STARTED';
  players: string[]; // liste des playerId au démarrage
}

/**
 * Coordonnées et état d'un joueur synchronisé sur la grille.
 */
export interface PlayerStateDTO {
  playerId: string;
  name?: string;
  col: number;
  row: number;
  alive: boolean;
  score?: number;
}

/**
 * Message envoyé lorsqu'un joueur se déplace avec validation autoritaire du serveur.
 */
export interface PositionUpdatedMessage {
  type: 'POSITION_UPDATED';
  playerId: string;
  col: number;
  row: number;
  direction?: 'up' | 'down' | 'left' | 'right';
}

/**
 * Message diffusé quand une bombe est posée.
 */
export interface BombPlacedMessage {
  type: 'BOMB_PLACED';
  bombId: string;
  playerId: string;
  col: number;
  row: number;
}

/** Score d'un joueur dans la partie en cours. */
export interface PlayerScore {
  playerId: string;
  score: number;
}

/**
 * Message diffusé quand une bombe explose.
 */
export interface BombExplodedMessage {
  type: 'BOMB_EXPLODED';
  bombId: string;
  col: number;
  row: number;
  affectedCells: { col: number; row: number }[];
  destroyedBricks?: { col: number; row: number }[];
  eliminatedPlayers?: string[];
  /** Scores de tous les joueurs, points de cette explosion compris. */
  scores?: PlayerScore[];
}

/** Effet d'un bonus : une bombe de plus en même temps, ou une case de portée de plus. */
export type BonusKind = 'bomb' | 'range';

/** Un bonus posé sur la carte. */
export interface BonusState {
  bonusId: string;
  kind: BonusKind;
  col: number;
  row: number;
}

/**
 * Message diffusé quand une brique détruite laisse un bonus, juste après son `BOMB_EXPLODED`.
 */
export interface BonusSpawnedMessage extends BonusState {
  type: 'BONUS_SPAWNED';
}

/**
 * Message diffusé quand un joueur ramasse un bonus, juste après son `POSITION_UPDATED`.
 */
export interface BonusCollectedMessage {
  type: 'BONUS_COLLECTED';
  bonusId: string;
  playerId: string;
}

/**
 * Message de synchronisation d'état complet du jeu (au démarrage ou après reconnexion).
 */
export interface GameStateMessage {
  type: 'GAME_STATE';
  players: PlayerStateDTO[];
  grid?: {
    columns: number;
    rows: number;
  };
  map?: number[][];
  /** Les bonus présents sur la carte. */
  bonuses?: BonusState[];
}

/**
 * Message diffusé à la fin d'une partie, décidée par le serveur : il reste au plus un joueur en vie.
 */
export interface GameOverMessage {
  type: 'GAME_OVER';
  /** Le survivant, ou `null` si les derniers joueurs ont été éliminés ensemble (égalité). */
  winnerId: string | null;
  scores: PlayerScore[];
}

/** Raison pour laquelle le serveur refuse un `JOIN_LOBBY` ou un `CREATE_ROOM`. */
export type JoinRejectionReason =
  'lobby_full' | 'game_in_progress' | 'room_not_found' | 'server_full';

/**
 * Réponse à un `JOIN_LOBBY` ou un `CREATE_ROOM` refusé, envoyée au seul client concerné. Il peut réessayer.
 */
export interface JoinRejectedMessage {
  type: 'JOIN_REJECTED';
  reason: JoinRejectionReason;
}

export type ServerMessage =
  | RoomListMessage
  | RoomJoinedMessage
  | PlayerJoinedMessage
  | LobbyStatusMessage
  | GameStartedMessage
  | PositionUpdatedMessage
  | GameStateMessage
  | BombPlacedMessage
  | BombExplodedMessage
  | BonusSpawnedMessage
  | BonusCollectedMessage
  | GameOverMessage
  | JoinRejectedMessage;
