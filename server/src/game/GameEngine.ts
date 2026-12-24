import { randomUUID } from 'node:crypto';
import type {
  ServerMessage,
  GameStateMessage,
  LobbyStatusMessage,
  Direction,
  JoinRejectionReason,
  PlayerScore,
} from '@bomberman-area/shared';
import { BonusField } from './BonusField.js';
import {
  CELL_BRICK,
  CELL_FLOOR,
  CELL_WALL,
  DEFAULT_COLUMNS,
  DEFAULT_ROWS,
  generateGrid,
  isWalkable,
} from './grid.js';

export const MAX_PLAYERS = 4;

/** Nombre de joueurs nécessaire pour lancer une partie. */
export const MIN_PLAYERS_TO_START = 2;

/** Délai entre la pose d'une bombe et son explosion, en millisecondes. */
export const BOMB_FUSE_MS = 2500;

/** Nombre de bombes qu'un joueur peut avoir en même temps : au départ, puis avec tous les bonus. */
export const START_BOMBS = 1;
export const MAX_BOMBS = 4;

/** Portée d'une bombe, en cases : au départ, puis avec tous les bonus. */
export const START_RANGE = 2;
export const MAX_RANGE = 5;

/** Points gagnés par le poseur de la bombe, pour chaque brique et chaque adversaire touchés. */
export const BRICK_SCORE = 50;
export const ELIMINATION_SCORE = 200;

/**
 * Délai minimal entre deux déplacements d'un joueur, en millisecondes. Bien plus court que la
 * répétition du client (150 ms), pour ne pas ignorer deux touches pressées coup sur coup.
 */
export const MIN_MOVE_INTERVAL_MS = 50;

/**
 * Étape de la partie : salon d'attente, partie en cours, ou partie finie. Une partie finie
 * laisse les joueurs ensemble : ils peuvent la relancer, et d'autres peuvent les rejoindre.
 */
export type GamePhase = 'lobby' | 'playing' | 'over';

/** Une case de la carte. */
interface Cell {
  col: number;
  row: number;
}

/** Remet un message à un joueur. Le moteur ne sait pas comment il voyage. */
export type SendMessage = (message: ServerMessage) => void;

export interface ServerPlayer {
  playerId: string;
  playerName: string;
  send: SendMessage;
  col: number;
  row: number;
  alive: boolean;
  score: number;
  /** Nombre de bombes que le joueur peut avoir en même temps. */
  maxBombs: number;
  /** Portée des bombes que le joueur pose, en cases. */
  range: number;
  /** Instant du dernier déplacement accepté, pour limiter la cadence. */
  lastMoveAt: number;
}

export interface ServerBomb {
  bombId: string;
  col: number;
  row: number;
  ownerId: string;
  /** Portée du joueur au moment de la pose. */
  range: number;
  timer: NodeJS.Timeout;
}

export class GameEngine {
  readonly columns: number;
  readonly rows: number;
  map: number[][];

  private currentPhase: GamePhase = 'lobby';
  private readonly players = new Map<string, ServerPlayer>();
  private readonly bombs = new Map<string, ServerBomb>();
  private readonly bonuses: BonusField;

  private readonly spawnPoints: Cell[];
  private readonly random: () => number;

  /** @param random Hasard de la carte et des bonus : à fixer dans un test. */
  constructor(columns = DEFAULT_COLUMNS, rows = DEFAULT_ROWS, random: () => number = Math.random) {
    this.columns = columns;
    this.rows = rows;
    this.random = random;
    this.bonuses = new BonusField(random);
    this.map = generateGrid(columns, rows, random);

    this.spawnPoints = [
      { col: 1, row: 1 },
      { col: columns - 2, row: 1 },
      { col: 1, row: rows - 2 },
      { col: columns - 2, row: rows - 2 },
    ];
  }

  get phase(): GamePhase {
    return this.currentPhase;
  }

  private broadcast(message: ServerMessage): void {
    for (const player of this.players.values()) {
      player.send(message);
    }
  }

  /** Pourquoi un nouveau joueur serait refusé, ou `null` s'il peut entrer. */
  get joinRefusal(): JoinRejectionReason | null {
    if (this.currentPhase === 'playing') {
      return 'game_in_progress';
    }
    return this.players.size >= MAX_PLAYERS ? 'lobby_full' : null;
  }

  /**
   * Ajoute un joueur au salon.
   *
   * @param send appelé avec chaque message destiné à ce joueur.
   * @param playerId identifiant du joueur, s'il a déjà été annoncé au client.
   * @returns son identifiant, ou `null` s'il est refusé : `joinRefusal` dit pourquoi.
   */
  addPlayer(send: SendMessage, playerName: string, playerId: string = randomUUID()): string | null {
    if (this.joinRefusal) {
      return null;
    }

    const others = Array.from(this.players.values());
    const spawn = this.spawnPoints.find(
      ({ col, row }) => !others.some((other) => other.col === col && other.row === row),
    ) ?? { col: 1, row: 1 };

    const player: ServerPlayer = {
      playerId,
      playerName,
      send,
      col: spawn.col,
      row: spawn.row,
      alive: true,
      score: 0,
      maxBombs: START_BOMBS,
      range: START_RANGE,
      lastMoveAt: 0,
    };

    this.players.set(playerId, player);

    // Annoncer à tout le monde l'arrivée du joueur et l'état du lobby
    this.broadcast({ type: 'PLAYER_JOINED', playerId, playerName });
    this.broadcast(this.buildLobbyStatus());

    // Envoyer l'état de jeu actuel (y compris la carte synchronisée) au joueur qui vient de se connecter
    send(this.buildGameState());

    // Si le lobby est plein, on lance automatiquement la partie. Après une partie, on laisse
    // les joueurs lire le résultat : ils la relancent eux-mêmes.
    if (this.currentPhase === 'lobby' && this.players.size >= MAX_PLAYERS) {
      this.startGame();
    }

    return playerId;
  }

  removePlayer(playerId: string): void {
    const player = this.players.get(playerId);
    if (player) {
      this.players.delete(playerId);
      this.broadcast(this.buildLobbyStatus());
      this.broadcast(this.buildGameState());

      if (this.players.size === 0) {
        this.clearBombs();
        this.currentPhase = 'lobby';
      } else {
        this.checkGameOver();
      }
    }
  }

  getPlayer(playerId: string): ServerPlayer | undefined {
    return this.players.get(playerId);
  }

  getPlayersCount(): number {
    return this.players.size;
  }

  buildLobbyStatus(): LobbyStatusMessage {
    return {
      type: 'LOBBY_STATUS',
      players: Array.from(this.players.values()).map(({ playerId, playerName }) => ({
        playerId,
        playerName,
      })),
    };
  }

  buildGameState(): GameStateMessage {
    return {
      type: 'GAME_STATE',
      players: Array.from(this.players.values()).map((p) => ({
        playerId: p.playerId,
        name: p.playerName,
        col: p.col,
        row: p.row,
        alive: p.alive,
        score: p.score,
      })),
      grid: {
        columns: this.columns,
        rows: this.rows,
      },
      map: this.map.map((row) => [...row]),
      bonuses: this.bonuses.list(),
    };
  }

  /**
   * Lance une partie, depuis le salon ou après une partie finie.
   *
   * @returns `false` si une partie est déjà en cours ou s'il manque des joueurs.
   */
  startGame(): boolean {
    if (this.currentPhase === 'playing' || this.players.size < MIN_PLAYERS_TO_START) {
      return false;
    }
    this.currentPhase = 'playing';

    // Régénérer une carte fraîche pour la nouvelle partie
    this.map = generateGrid(this.columns, this.rows, this.random);

    this.clearBombs();
    this.bonuses.clear();

    // Replacer chaque joueur sur son point de départ
    let i = 0;
    for (const player of this.players.values()) {
      const spawn = this.spawnPoints[i % this.spawnPoints.length] ?? { col: 1, row: 1 };
      player.col = spawn.col;
      player.row = spawn.row;
      player.alive = true;
      player.score = 0;
      player.maxBombs = START_BOMBS;
      player.range = START_RANGE;
      player.lastMoveAt = 0;
      i++;
    }

    const playerIds = Array.from(this.players.keys());
    this.broadcast({ type: 'GAME_STARTED', players: playerIds });
    this.broadcast(this.buildGameState());
    return true;
  }

  movePlayer(playerId: string, direction: Direction): boolean {
    const player = this.players.get(playerId);
    if (this.currentPhase !== 'playing' || !player?.alive) {
      return false;
    }

    const now = Date.now();
    if (now - player.lastMoveAt < MIN_MOVE_INTERVAL_MS) {
      return false;
    }

    let targetCol = player.col;
    let targetRow = player.row;

    if (direction === 'up') targetRow -= 1;
    else if (direction === 'down') targetRow += 1;
    else if (direction === 'left') targetCol -= 1;
    else if (direction === 'right') targetCol += 1;

    // Validation autoritaire des collisions (murs, briques, bombes)
    if (!isWalkable(this.map, targetCol, targetRow, (c, r) => this.hasBomb(c, r))) {
      return false;
    }

    player.col = targetCol;
    player.row = targetRow;
    player.lastMoveAt = now;

    // Diffuser la nouvelle position à TOUS les joueurs du serveur
    this.broadcast({
      type: 'POSITION_UPDATED',
      playerId,
      col: player.col,
      row: player.row,
      direction,
    });
    this.collectBonus(player);

    return true;
  }

  /** Donne au joueur le bonus de sa case, s'il y en a un. Au maximum, il le ramasse sans effet. */
  private collectBonus(player: ServerPlayer): void {
    const bonus = this.bonuses.take(player.col, player.row);
    if (!bonus) {
      return;
    }
    if (bonus.kind === 'bomb') {
      player.maxBombs = Math.min(player.maxBombs + 1, MAX_BOMBS);
    } else {
      player.range = Math.min(player.range + 1, MAX_RANGE);
    }
    this.broadcast({
      type: 'BONUS_COLLECTED',
      bonusId: bonus.bonusId,
      playerId: player.playerId,
    });
  }

  placeBomb(playerId: string): boolean {
    const player = this.players.get(playerId);
    if (this.currentPhase !== 'playing' || !player?.alive) {
      return false;
    }

    const bombCol = player.col;
    const bombRow = player.row;

    if (this.hasBomb(bombCol, bombRow) || this.countBombs(playerId) >= player.maxBombs) {
      return false;
    }

    const bombId = randomUUID();
    const timer = setTimeout(() => {
      this.explodeBomb(bombId);
    }, BOMB_FUSE_MS);

    const bomb: ServerBomb = {
      bombId,
      col: bombCol,
      row: bombRow,
      ownerId: playerId,
      range: player.range,
      timer,
    };

    this.bombs.set(bombId, bomb);

    // Diffuser la pose de la bombe à tout le monde
    this.broadcast({
      type: 'BOMB_PLACED',
      bombId,
      playerId,
      col: bombCol,
      row: bombRow,
    });

    return true;
  }

  private clearBombs(): void {
    for (const bomb of this.bombs.values()) {
      clearTimeout(bomb.timer);
    }
    this.bombs.clear();
  }

  /** Termine la partie en cours s'il reste au plus un joueur en vie. */
  private checkGameOver(): void {
    if (this.currentPhase !== 'playing') {
      return;
    }
    const players = Array.from(this.players.values());
    const survivors = players.filter((player) => player.alive);
    if (survivors.length > 1) {
      return;
    }

    this.currentPhase = 'over';
    this.broadcast({
      type: 'GAME_OVER',
      winnerId: survivors[0]?.playerId ?? null,
      scores: this.scores(),
    });
  }

  private scores(): PlayerScore[] {
    return Array.from(this.players.values()).map(({ playerId, score }) => ({ playerId, score }));
  }

  private countBombs(ownerId: string): number {
    return Array.from(this.bombs.values()).filter((bomb) => bomb.ownerId === ownerId).length;
  }

  private hasBomb(col: number, row: number): boolean {
    for (const bomb of this.bombs.values()) {
      if (bomb.col === col && bomb.row === row) {
        return true;
      }
    }
    return false;
  }

  /**
   * Fait exploser une bombe, et aussitôt celles que son souffle touche, de proche en proche. La fin
   * de la partie se décide après la dernière : toute la chaîne compte comme un seul instant.
   */
  private explodeBomb(bombId: string): void {
    const chain = [bombId];
    const destroyedBricks: Cell[] = [];
    for (const id of chain) {
      const explosion = this.detonate(id);
      if (!explosion) continue;
      destroyedBricks.push(...explosion.destroyedBricks);
      for (const other of this.bombs.values()) {
        if (
          explosion.affectedCells.some(({ col, row }) => col === other.col && row === other.row)
        ) {
          chain.push(other.bombId);
        }
      }
    }

    this.checkGameOver();
    if (this.currentPhase === 'playing') {
      this.dropBonuses(destroyedBricks);
    }
  }

  /** Applique et diffuse l'explosion d'une seule bombe. @returns `null` si elle a déjà explosé. */
  private detonate(bombId: string): { affectedCells: Cell[]; destroyedBricks: Cell[] } | null {
    const bomb = this.bombs.get(bombId);
    if (!bomb) return null;

    clearTimeout(bomb.timer);
    this.bombs.delete(bombId);

    const dirs = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ];

    const affectedCells: Cell[] = [{ col: bomb.col, row: bomb.row }];
    const destroyedBricks: Cell[] = [];
    // Une bombe posée avant la fin explose quand même, mais ne change plus le résultat.
    const isPlaying = this.currentPhase === 'playing';
    const owner = isPlaying ? this.players.get(bomb.ownerId) : undefined;

    for (const d of dirs) {
      for (let step = 1; step <= bomb.range; step++) {
        const nr = bomb.row + (d[0] ?? 0) * step;
        const nc = bomb.col + (d[1] ?? 0) * step;

        if (nr < 0 || nr >= this.rows || nc < 0 || nc >= this.columns) {
          break;
        }

        const cell = this.map[nr]?.[nc];
        if (cell === CELL_WALL) {
          // Mur incassable bloque le souffle
          break;
        }

        affectedCells.push({ col: nc, row: nr });

        if (cell === CELL_BRICK) {
          // Brique détruite par l'explosion
          if (this.map[nr]) {
            this.map[nr][nc] = CELL_FLOOR;
          }
          destroyedBricks.push({ col: nc, row: nr });
          if (owner) {
            owner.score += BRICK_SCORE;
          }
          break; // Le souffle s'arrête à la première brique détruite
        }
      }
    }

    // Détection des joueurs touchés
    const eliminatedPlayers: string[] = [];
    for (const player of this.players.values()) {
      if (isPlaying && player.alive) {
        const isHit = affectedCells.some(
          (cell) => cell.col === player.col && cell.row === player.row,
        );
        if (isHit) {
          player.alive = false;
          eliminatedPlayers.push(player.playerId);
          if (owner && owner.playerId !== player.playerId) {
            owner.score += ELIMINATION_SCORE;
          }
        }
      }
    }

    // Diffuser l'explosion à tous les joueurs
    this.broadcast({
      type: 'BOMB_EXPLODED',
      bombId,
      col: bomb.col,
      row: bomb.row,
      affectedCells,
      destroyedBricks,
      eliminatedPlayers,
      scores: this.scores(),
    });
    return { affectedCells, destroyedBricks };
  }

  private dropBonuses(destroyedBricks: Cell[]): void {
    for (const { col, row } of destroyedBricks) {
      const bonus = this.bonuses.drop(col, row);
      if (bonus) {
        this.broadcast({ type: 'BONUS_SPAWNED', ...bonus });
      }
    }
  }
}
