import type { App } from './App';
import { KeyboardInput, type KeyboardSource } from './input/KeyboardInput';
import { GameView, type GameViewOptions } from './render/GameView';
import { parseServerAddress, serverAddress, type ServerAddress } from './serverAddress';
import { ConnectionStatus } from './ui/connectionStatus';
import { GameOverPanel } from './ui/gameOverMessage';
import { GameTimer } from './ui/gameTimer';
import { HelpPanel } from './ui/helpPanel';
import { Hud } from './ui/hud';
import { InvitePanel } from './ui/invitePanel';
import { LobbyView } from './ui/lobbyList';
import { findPageElements } from './ui/pageElements';
import { readInviteCode, RoomMenu } from './ui/roomMenu';
import { ScreenNavigator } from './ui/screenNavigator';
import { ServerAddressForm } from './ui/serverAddressForm';

/** Ce qu'un test remplace pour monter le client hors d'un navigateur. */
export interface MountOptions {
  /** Démarrage du rendu et chargement des sprites : PixiJS et `public/assets/` par défaut. */
  rendering?: GameViewOptions;
  /** Émetteur des touches du clavier : `window` par défaut. */
  keyboard?: KeyboardSource;
  /** Adresse du serveur : celle de l'application par défaut. */
  server?: ServerAddress;
}

/**
 * Assemble le client sur `page` (la page `index.html`) autour de `app`, puis ouvre la connexion.
 *
 * Les modules de `ui/` se tiennent à jour d'après le bus : état de la connexion, salon, HUD,
 * chrono et encart de fin de partie, recréés à neuf pour chaque session. `ScreenNavigator`
 * enchaîne les écrans, `GameView` dessine la partie et `HelpPanel` ouvre l'aide. Le clavier
 * pilote la partie tant que le joueur local est en vie.
 *
 * @returns la promesse de `app.start()`, appelée une fois tout le client abonné au bus.
 * @throws Error si un élément manque à `page`, avec son sélecteur (voir `findPageElements`) :
 *   rien n'est alors monté, et la connexion n'est pas ouverte.
 *
 * @example
 * void mountClient(document, new App(await createConnection()));
 */
export function mountClient(page: ParentNode, app: App, options: MountOptions = {}): Promise<void> {
  const elements = findPageElements(page);
  const { server = serverAddress } = options;
  const reconnect = () => {
    app.stop();
    return app.start();
  };

  new HelpPanel(elements.help);
  new ConnectionStatus(elements.connection, app.bus, {
    server,
    retry: () => void app.start(),
  });
  const roomMenu = new RoomMenu(elements.rooms, app.bus, {
    followLink: async (link) => {
      if (parseServerAddress(link) !== server.url && server.choose(link)) {
        await reconnect();
      }
    },
  });
  new ServerAddressForm(elements.server, app.bus, {
    server,
    connect: (text) => {
      if (!server.choose(text)) {
        return false;
      }
      const code = readInviteCode(text);
      if (code) {
        roomMenu.openInvite(code);
      }
      void reconnect();
      return true;
    },
  });
  const openInvite = () => {
    const code = readInviteCode(window.location.hash);
    if (code) {
      roomMenu.openInvite(code);
    }
  };
  openInvite();
  // Un lien collé dans l'onglet du jeu ne change que le fragment : la page n'est pas rechargée.
  window.addEventListener('hashchange', openInvite);

  const navigation = new ScreenNavigator(elements.navigation, app.bus, {
    session: app,
    mountSessionViews: () => [
      new LobbyView(elements.lobby, app.bus, app.state),
      new InvitePanel(elements.invite, app.bus),
      new Hud(elements.hudPlayers, app.bus, app.state),
      new GameTimer(elements.timer, app.bus),
      new GameOverPanel(elements.board, app.bus, app.state),
    ],
  });
  // Abonné après la navigation : au GAME_STARTED, l'écran de jeu est affiché avant que le
  // plateau démarre PixiJS, qui mesure son conteneur.
  new GameView({ host: elements.board, error: elements.boardError }, app.bus, options.rendering);
  new KeyboardInput(
    app.bus,
    () => navigation.screen === 'game' && app.state.isLocalPlayerAlive,
    options.keyboard,
  );

  // Tout le client écoute le bus : aucun événement ne se perd à l'ouverture de la connexion.
  return app.start();
}
