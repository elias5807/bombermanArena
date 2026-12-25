import type { ConnectionStatusElements } from './connectionStatus';
import type { HelpPanelElements } from './helpPanel';
import type { InviteElements } from './invitePanel';
import type { LobbyElements } from './lobbyList';
import type { RoomMenuElements } from './roomMenu';
import type { NavigationElements } from './screenNavigator';
import type { ServerAddressElements } from './serverAddressForm';

/** Un type d'élément du DOM, tel que `HTMLButtonElement`, vérifié par `instanceof`. */
export type ElementType<T extends Element> = new () => T;

/**
 * L'élément de `root` que désigne `selector`, s'il a le type attendu.
 *
 * @throws Error qui cite `selector` si l'élément manque ou n'a pas le type attendu : un `id`
 *   renommé dans `index.html` se signale au démarrage, pas au premier clic.
 */
export function requireElement<T extends Element>(
  root: ParentNode,
  selector: string,
  type: ElementType<T>,
): T {
  const element = root.querySelector(selector);
  if (!element) {
    throw new Error(`index.html : élément « ${selector} » introuvable.`);
  }
  if (!(element instanceof type)) {
    throw new Error(
      `index.html : « ${selector} » est un ${element.constructor.name}, ${type.name} attendu.`,
    );
  }
  return element;
}

/** Les éléments de `index.html` dont le client se sert, regroupés par module. */
export interface PageElements {
  navigation: NavigationElements;
  help: HelpPanelElements;
  connection: ConnectionStatusElements;
  server: ServerAddressElements;
  rooms: RoomMenuElements;
  lobby: LobbyElements;
  invite: InviteElements;
  /** Liste des joueurs du HUD. */
  hudPlayers: HTMLElement;
  /** Chrono de la partie. */
  timer: HTMLElement;
  /** Conteneur du plateau : le canvas PixiJS et l'encart de fin de partie. */
  board: HTMLElement;
  /** Message affiché à la place du plateau quand le rendu échoue. */
  boardError: HTMLElement;
}

/**
 * Cherche dans `root` (la page) tous les éléments dont le client se sert. C'est le seul
 * endroit qui connaît les `id` et les classes de `index.html`.
 *
 * @throws Error qui cite le sélecteur du premier élément manquant (voir `requireElement`).
 */
export function findPageElements(root: ParentNode): PageElements {
  const find = <T extends Element>(selector: string, type: ElementType<T>) =>
    requireElement(root, selector, type);

  // Partagés entre plusieurs modules.
  const roomActions = find('#room-actions', HTMLFieldSetElement);
  const startButton = find('#btn-start-game', HTMLButtonElement);

  return {
    navigation: {
      screens: {
        login: find('#login-screen', HTMLElement),
        lobby: find('#lobby-screen', HTMLElement),
        game: find('#game-screen', HTMLElement),
      },
      startButton,
      leaveLobbyButton: find('#btn-leave-lobby', HTMLButtonElement),
      quitButton: find('#btn-quit', HTMLButtonElement),
    },
    help: {
      panel: find('#help-panel', HTMLElement),
      openButtons: [
        find('#btn-show-help-login', HTMLButtonElement),
        find('#btn-show-help-game', HTMLButtonElement),
      ],
      closeButton: find('#btn-close-help', HTMLButtonElement),
    },
    connection: {
      panel: find('#connection-status', HTMLElement),
      message: find('#connection-message', HTMLElement),
      retryButton: find('#btn-retry', HTMLButtonElement),
      actions: roomActions,
    },
    server: {
      panel: find('#server-address', HTMLDetailsElement),
      current: find('#server-current', HTMLElement),
      input: find('#server-input', HTMLInputElement),
      submitButton: find('#btn-connect-server', HTMLButtonElement),
      error: find('#server-error', HTMLElement),
    },
    rooms: {
      actions: roomActions,
      pseudoInput: find('#pseudo-input', HTMLInputElement),
      steps: {
        menu: find('#step-menu', HTMLElement),
        host: find('#step-host', HTMLElement),
        join: find('#step-join', HTMLElement),
      },
      openHostButton: find('#btn-open-host', HTMLButtonElement),
      openJoinButton: find('#btn-open-join', HTMLButtonElement),
      createButton: find('#btn-create-room', HTMLButtonElement),
      publicRooms: find('#public-rooms', HTMLElement),
      roomList: find('#room-list', HTMLUListElement),
      noRoom: find('#no-room', HTMLElement),
      privateRoom: find('#private-room', HTMLElement),
      codeInput: find('#code-input', HTMLInputElement),
      joinCodeButton: find('#btn-join-code', HTMLButtonElement),
    },
    lobby: {
      list: find('.lobby-players', HTMLUListElement),
      startButton,
      startHint: find('#start-hint', HTMLElement),
    },
    invite: {
      panel: find('#invite', HTMLElement),
      visibility: find('#invite-visibility', HTMLElement),
      code: find('#invite-code', HTMLElement),
      linkRow: find('#invite-link-row', HTMLElement),
      link: find('#invite-link', HTMLInputElement),
      copyButton: find('#btn-copy-link', HTMLButtonElement),
    },
    hudPlayers: find('.player-list', HTMLElement),
    timer: find('.timer', HTMLElement),
    board: find('#canvas-container', HTMLElement),
    boardError: find('#board-error', HTMLElement),
  };
}
