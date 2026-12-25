// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import { findPageElements, requireElement } from '../../src/ui/pageElements';

/** La vraie page du client, telle que le navigateur la charge (ses scripts ne s'exécutent pas). */
function indexPage(): Document {
  return new DOMParser().parseFromString(indexHtml, 'text/html');
}

/** Tous les sélecteurs dont le client dépend. */
const SELECTORS = [
  '#login-screen',
  '#lobby-screen',
  '#game-screen',
  '#pseudo-input',
  '#room-actions',
  '#step-menu',
  '#step-host',
  '#step-join',
  '#btn-open-host',
  '#btn-open-join',
  '#btn-create-room',
  '#public-rooms',
  '#room-list',
  '#no-room',
  '#private-room',
  '#code-input',
  '#btn-join-code',
  '#invite',
  '#invite-visibility',
  '#invite-code',
  '#invite-link-row',
  '#invite-link',
  '#btn-copy-link',
  '#btn-start-game',
  '#btn-leave-lobby',
  '#btn-quit',
  '#help-panel',
  '#btn-show-help-login',
  '#btn-show-help-game',
  '#btn-close-help',
  '#connection-status',
  '#connection-message',
  '#btn-retry',
  '#server-address',
  '#server-current',
  '#server-input',
  '#btn-connect-server',
  '#server-error',
  '.lobby-players',
  '#start-hint',
  '.player-list',
  '.timer',
  '#canvas-container',
  '#board-error',
];

/** Renomme l'`id` ou retire la classe que vise `selector`, comme le ferait une retouche de la page. */
function rename(page: Document, selector: string): void {
  const element = page.querySelector(selector);
  if (!element) {
    throw new Error(`${selector} absent de index.html`);
  }
  if (selector.startsWith('#')) {
    element.id = `${element.id}-renomme`;
  } else {
    element.classList.remove(selector.slice(1));
  }
}

describe('findPageElements', () => {
  it('trouve dans index.html chaque élément à sa place', () => {
    const page = indexPage();
    const get = (selector: string) => page.querySelector(selector);

    expect(findPageElements(page)).toEqual({
      navigation: {
        screens: {
          login: get('#login-screen'),
          lobby: get('#lobby-screen'),
          game: get('#game-screen'),
        },
        startButton: get('#btn-start-game'),
        leaveLobbyButton: get('#btn-leave-lobby'),
        quitButton: get('#btn-quit'),
      },
      help: {
        panel: get('#help-panel'),
        openButtons: [get('#btn-show-help-login'), get('#btn-show-help-game')],
        closeButton: get('#btn-close-help'),
      },
      connection: {
        panel: get('#connection-status'),
        message: get('#connection-message'),
        retryButton: get('#btn-retry'),
        actions: get('#room-actions'),
      },
      server: {
        panel: get('#server-address'),
        current: get('#server-current'),
        input: get('#server-input'),
        submitButton: get('#btn-connect-server'),
        error: get('#server-error'),
      },
      rooms: {
        actions: get('#room-actions'),
        pseudoInput: get('#pseudo-input'),
        steps: { menu: get('#step-menu'), host: get('#step-host'), join: get('#step-join') },
        openHostButton: get('#btn-open-host'),
        openJoinButton: get('#btn-open-join'),
        createButton: get('#btn-create-room'),
        publicRooms: get('#public-rooms'),
        roomList: get('#room-list'),
        noRoom: get('#no-room'),
        privateRoom: get('#private-room'),
        codeInput: get('#code-input'),
        joinCodeButton: get('#btn-join-code'),
      },
      invite: {
        panel: get('#invite'),
        visibility: get('#invite-visibility'),
        code: get('#invite-code'),
        linkRow: get('#invite-link-row'),
        link: get('#invite-link'),
        copyButton: get('#btn-copy-link'),
      },
      lobby: {
        list: get('.lobby-players'),
        startButton: get('#btn-start-game'),
        startHint: get('#start-hint'),
      },
      hudPlayers: get('.player-list'),
      timer: get('.timer'),
      board: get('#canvas-container'),
      boardError: get('#board-error'),
    });
  });

  it('donne les mêmes actions et le même bouton « Lancer » aux modules qui les partagent', () => {
    const { navigation, connection, rooms, lobby } = findPageElements(indexPage());

    expect(connection.actions).toBe(rooms.actions);
    expect(lobby.startButton).toBe(navigation.startButton);
  });

  it.each(SELECTORS)('nomme « %s » s’il a été renommé dans index.html', (selector) => {
    const page = indexPage();
    rename(page, selector);

    expect(() => findPageElements(page)).toThrow(
      `index.html : élément « ${selector} » introuvable.`,
    );
  });
});

describe('requireElement', () => {
  it('rend l’élément trouvé, avec son type', () => {
    const page = indexPage();

    const input = requireElement(page, '#pseudo-input', HTMLInputElement);

    expect(input.maxLength).toBe(15);
  });

  it('refuse un élément d’un autre type que celui attendu', () => {
    const page = indexPage();
    const impostor = page.createElement('div');
    impostor.id = 'btn-create-room';
    page.querySelector('#btn-create-room')?.replaceWith(impostor);

    expect(() => requireElement(page, '#btn-create-room', HTMLButtonElement)).toThrow(
      'index.html : « #btn-create-room » est un HTMLDivElement, HTMLButtonElement attendu.',
    );
    expect(() => findPageElements(page)).toThrow('« #btn-create-room »');
  });

  it('ne cherche que dans la racine donnée', () => {
    const page = indexPage();
    const lobby = requireElement(page, '#lobby-screen', HTMLElement);

    expect(requireElement(lobby, '#btn-start-game', HTMLButtonElement).id).toBe('btn-start-game');
    expect(() => requireElement(lobby, '#btn-create-room', HTMLButtonElement)).toThrow(
      '#btn-create-room',
    );
  });
});
