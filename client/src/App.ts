import { CONNECTION_MODE, type ConnectionMode } from './config';
import type { AppEventBus, AppEvents } from './core/AppEvents';
import { EventBus } from './core/EventBus';
import { bridgeConnection } from './network/connectionBridge';
import type { IGameConnection } from './network/IGameConnection';
import { WebSocketClient } from './network/WebSocketClient';
import { serverAddress } from './serverAddress';
import { GameState } from './state/GameState';

/**
 * Choisit la connexion au serveur de jeu. C'est le seul endroit du client qui
 * sait laquelle est utilisée : les couches ne voient que `IGameConnection`.
 *
 * Le serveur simulé et son scénario ne sont chargés (`import()`) qu'en mode mock. Vite
 * remplace `import.meta.env.VITE_CONNECTION_MODE` par sa valeur au build : hors mode mock,
 * la condition est fausse d'avance et ils sont retirés du build, donc de l'exécutable.
 *
 * @param mode Connexion voulue : celle que désigne la configuration par défaut.
 * @throws Error (promesse rejetée) en mode mock, si le client n'a pas été lancé ou construit
 *   en mode mock (`npm run dev:mock`, `vite build --mode mock`).
 */
export async function createConnection(
  mode: ConnectionMode = CONNECTION_MODE,
): Promise<IGameConnection> {
  if (mode === 'server') {
    return new WebSocketClient(() => serverAddress.url);
  }
  // Comparaison écrite en toutes lettres : c'est elle que Vite sait évaluer au build.
  if (import.meta.env.VITE_CONNECTION_MODE === 'mock') {
    const [{ MockServerAdapter }, { gameSessionScenario }] = await Promise.all([
      import('./network/MockServerAdapter'),
      import('./mocks/fixtures/game-session.fixture'),
    ]);
    return new MockServerAdapter(gameSessionScenario);
  }
  throw new Error(
    "Le serveur simulé n'est pas dans ce build : lancer `npm run dev:mock` " +
      'ou construire avec `vite build --mode mock`.',
  );
}

/**
 * Assemblage de l'application : crée le bus d'événements et l'état de la partie,
 * puis les relie à la connexion reçue. Les couches reçoivent `bus` (et lisent
 * `state`) ; elles ne se connaissent pas entre elles.
 *
 * @example
 * const app = new App(await createConnection());
 * app.bus.on('server:LOBBY_STATUS', ({ players }) => console.log(players));
 * await app.start();
 */
export class App {
  /** Le bus de l'application : la seule instance, à transmettre aux couches. */
  readonly bus: AppEventBus = new EventBus<AppEvents>();
  /** Ce que le client sait de la partie, déduit du bus : la seule instance. */
  readonly state = new GameState(this.bus);

  private readonly connection: IGameConnection;
  /**
   * Défait le pont connexion ↔ bus et l'écoute des coupures. Défini tant que
   * l'application est démarrée.
   */
  private detach: (() => void) | undefined;
  private connectionOpened = false;

  /**
   * @param connection Connexion à utiliser : celle de `createConnection()` au démarrage du
   *   client, la sienne dans un test.
   */
  constructor(connection: IGameConnection) {
    this.connection = connection;
  }

  /**
   * Relie la connexion au bus, puis l'ouvre. S'abonner au bus avant, pour ne
   * manquer aucun événement. Sans effet si l'application est déjà démarrée.
   *
   * La promesse n'est jamais rejetée : si la connexion ne s'ouvre pas,
   * `connection:error` est publié et l'application reste arrêtée, prête pour un
   * nouveau `start()`. De même si elle se coupe plus tard : `connection:lost`.
   */
  async start(): Promise<void> {
    if (this.detach) {
      return;
    }
    // Le pont est posé avant l'ouverture : un message reçu sans abonné serait perdu.
    const unbridge = bridgeConnection(this.connection, this.bus);
    const unwatch = this.connection.onClose(() => this.lose());
    const detach = () => {
      unbridge();
      unwatch();
    };
    this.detach = detach;

    let failure: { error: unknown } | undefined;
    try {
      await this.connection.connect();
    } catch (error) {
      failure = { error };
    }

    // `stop()` a pu être appelée pendant l'ouverture : ce démarrage ne compte plus.
    if (this.detach !== detach) {
      return;
    }
    if (failure) {
      this.stop();
      this.bus.emit('connection:error', failure);
      return;
    }
    this.connectionOpened = true;
    this.bus.emit('connection:opened');
  }

  /**
   * Ferme la connexion et défait le pont : plus aucun événement `server:*`
   * n'est publié, et les `input:*` ne sont plus envoyés. Sans effet si
   * l'application est déjà arrêtée. Elle peut être redémarrée avec `start()`.
   */
  stop(): void {
    if (!this.detach) {
      return;
    }
    const wasOpened = this.connectionOpened;
    this.release();
    this.connection.disconnect();

    if (wasOpened) {
      this.bus.emit('connection:closed');
    }
  }

  /**
   * La connexion s'est coupée d'elle-même. Le contrat ne le signale qu'après une ouverture
   * réussie, et jamais après `disconnect()` : l'application était donc démarrée et ouverte.
   */
  private lose(): void {
    this.release();
    this.bus.emit('connection:lost');
  }

  /** Revient à l'état arrêté, sans toucher à la connexion. */
  private release(): void {
    this.detach?.();
    this.detach = undefined;
    this.connectionOpened = false;
  }
}
