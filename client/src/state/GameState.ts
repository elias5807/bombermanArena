import type {
  BombExplodedMessage,
  GameOverMessage,
  GameStartedMessage,
  GameStateMessage,
} from '@shared/protocol/messages';
import type { AppEventBus, GameOutcome } from '../core/AppEvents';

/** Un joueur de la partie, tel que le client le connaît. */
export interface PlayerInfo {
  readonly playerId: string;
  /** Nom du joueur, inconnu tant qu'aucun `GAME_STATE` ne l'a donné. */
  readonly name?: string;
  readonly alive: boolean;
  readonly score: number;
}

/**
 * Ce que le client sait de la partie, tenu à jour d'après le bus : l'identifiant
 * du joueur local (`session:joined`) et les joueurs annoncés par le serveur.
 *
 * Publie `state:gameOver` une fois par partie, quand le serveur annonce la fin (`GAME_OVER`).
 *
 * Tout est oublié quand la connexion se ferme (`connection:closed`) ou se coupe
 * (`connection:lost`) : le serveur retire alors le joueur, qui aura un nouvel identifiant
 * à la connexion suivante.
 *
 * @example
 * const state = new GameState(bus);
 * bus.on('state:gameOver', ({ outcome }) => console.log(outcome, state.isLocalPlayerAlive));
 */
export class GameState {
  private readonly bus: AppEventBus;
  private ownPlayerId: string | null = null;
  private readonly roster = new Map<string, PlayerInfo>();
  /** Vrai entre `GAME_STARTED` et `GAME_OVER`. */
  private playing = false;

  constructor(bus: AppEventBus) {
    this.bus = bus;
    bus.on('session:joined', ({ playerId }) => {
      this.ownPlayerId = playerId;
    });
    bus.on('server:GAME_STARTED', (message) => this.start(message));
    bus.on('server:GAME_STATE', (message) => this.synchronize(message));
    bus.on('server:BOMB_EXPLODED', (message) => this.applyExplosion(message));
    bus.on('server:GAME_OVER', (message) => this.finish(message));
    bus.on('connection:closed', () => this.reset());
    bus.on('connection:lost', () => this.reset());
  }

  /** Identifiant du joueur local, `null` tant qu'il n'a pas rejoint la salle d'attente. */
  get localPlayerId(): string | null {
    return this.ownPlayerId;
  }

  /** `true` si le joueur local est connu, dans la partie et en vie. */
  get isLocalPlayerAlive(): boolean {
    return this.ownPlayerId !== null && this.roster.get(this.ownPlayerId)?.alive === true;
  }

  /** Les joueurs de la partie, dans l'ordre où le serveur les a donnés. */
  get players(): readonly PlayerInfo[] {
    return [...this.roster.values()];
  }

  private start({ players }: GameStartedMessage): void {
    this.roster.clear();
    for (const playerId of players) {
      this.roster.set(playerId, { playerId, alive: true, score: 0 });
    }
    this.playing = true;
  }

  /** Oublie la session. */
  private reset(): void {
    this.ownPlayerId = null;
    this.roster.clear();
    this.playing = false;
  }

  private synchronize({ players }: GameStateMessage): void {
    // L'état du serveur fait foi : qui n'y figure plus a quitté la partie.
    const known = new Map(this.roster);
    this.roster.clear();
    for (const { playerId, name, alive, score = 0 } of players) {
      this.roster.set(playerId, {
        playerId,
        name: name ?? known.get(playerId)?.name,
        alive,
        score,
      });
    }
  }

  private applyExplosion({ eliminatedPlayers = [], scores = [] }: BombExplodedMessage): void {
    for (const { playerId, score } of scores) {
      const player = this.roster.get(playerId);
      if (player) {
        this.roster.set(playerId, { ...player, score });
      }
    }
    for (const playerId of eliminatedPlayers) {
      const player = this.roster.get(playerId);
      if (player) {
        this.roster.set(playerId, { ...player, alive: false });
      }
    }
  }

  /** Le serveur décide de la fin et du gagnant ; le client n'en tire que l'issue pour son joueur. */
  private finish({ winnerId, scores }: GameOverMessage): void {
    if (!this.playing) {
      return;
    }
    this.playing = false;
    let outcome: GameOutcome = 'defeat';
    if (winnerId === null) {
      outcome = 'draw';
    } else if (winnerId === this.ownPlayerId) {
      outcome = 'victory';
    }
    this.bus.emit('state:gameOver', { winnerId, outcome, scores });
  }
}
