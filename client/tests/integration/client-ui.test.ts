// @vitest-environment happy-dom
import type { Sprite } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerStateDTO } from '@shared/protocol/messages';
import indexHtml from '../../index.html?raw';
import { App } from '../../src/App';
import type { KeyboardSource, KeyPress } from '../../src/input/KeyboardInput';
import { mountClient } from '../../src/mountClient';
import { ServerAddress } from '../../src/serverAddress';
import { CONNECTION_LOST_MESSAGE, JOIN_REJECTED_MESSAGES } from '../../src/ui/connectionStatus';
import { blankTextures } from '../helpers/blankTextures';
import { FakeConnection } from '../helpers/FakeConnection';
import { FakeRenderer, sceneContent } from '../helpers/FakeRenderer';

/**
 * Le client tel que `main.ts` le monte, sur le vrai `index.html`, avec une fausse connexion
 * (le test joue le serveur), un faux moteur de rendu (pas de WebGL) et un faux clavier.
 */

const ALICE: PlayerStateDTO = { playerId: 'p1', name: 'Alice', col: 1, row: 1, alive: true };
const BOB: PlayerStateDTO = { playerId: 'p2', name: 'Bob', col: 13, row: 1, alive: true };

/** Charge le corps de `index.html` dans le document de test, sans ses scripts. */
function loadIndexPage(): void {
  const page = new DOMParser().parseFromString(indexHtml, 'text/html');
  page.querySelectorAll('script').forEach((script) => script.remove());
  document.body.innerHTML = page.body.innerHTML;
}

function element<T extends Element = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) {
    throw new Error(`${selector} absent de la page`);
  }
  return found;
}

const click = (selector: string) => element<HTMLButtonElement>(selector).click();
const isShown = (selector: string) => !element(selector).classList.contains('hidden');
const visibleScreens = () =>
  ['#login-screen', '#lobby-screen', '#game-screen'].filter((selector) => isShown(selector));
const texts = (selector: string) =>
  Array.from(document.querySelectorAll(selector), (item) => item.textContent);

/** Laisse s'achever ce qui attend une promesse : ouverture de la connexion, démarrage du rendu. */
const settle = () => vi.advanceTimersByTimeAsync(0);

/** Faux clavier : `press` appelle l'écouteur `keydown` que le client a posé. */
function fakeKeyboard() {
  const listeners = new Set<(event: KeyPress) => void>();
  const source: KeyboardSource = {
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
  };
  const press = (key: string) => {
    for (const listener of listeners) {
      listener({ key, repeat: false, preventDefault: () => undefined });
    }
  };
  return { source, press };
}

/** Monte le client sur `index.html` et attend l'ouverture de la connexion. */
async function mount(server?: ServerAddress) {
  loadIndexPage();
  const connection = new FakeConnection();
  const renderer = new FakeRenderer();
  const keyboard = fakeKeyboard();
  /** Les écrans visibles quand le plateau a démarré PixiJS. */
  const screensWhenRendering: string[][] = [];
  const textures = blankTextures();
  await mountClient(document, new App(connection), {
    rendering: {
      createRenderer: () => {
        screensWhenRendering.push(visibleScreens());
        return Promise.resolve(renderer);
      },
      loadSprites: () => Promise.resolve(textures),
    },
    keyboard: keyboard.source,
    server,
  });
  const sentTypes = () => connection.sent.map(({ type }) => type);
  /** Couleur (1 à 4) de chaque joueur du plateau, dans l'ordre où la scène les a dessinés. */
  const boardColors = () => {
    const playerTextures = [textures.player1, textures.player2, textures.player3, textures.player4];
    const [, , entities] = renderer.current.view.children;
    const [, players] = entities.children;
    return players.children.map((sprite) => playerTextures.indexOf((sprite as Sprite).texture) + 1);
  };
  return {
    connection,
    renderer,
    press: keyboard.press,
    sentTypes,
    screensWhenRendering,
    boardColors,
  };
}

type Client = Awaited<ReturnType<typeof mount>>;

/** Alice donne son pseudo et crée une partie publique. */
function hostAsAlice(): void {
  element<HTMLInputElement>('#pseudo-input').value = 'Alice';
  click('#btn-open-host');
  click('#btn-create-room');
}

/**
 * Alice crée une partie : le serveur l'accepte, l'annonce, lui envoie l'état du jeu (comme le vrai
 * serveur à chaque arrivée), puis Bob arrive.
 */
function joinLobby({ connection }: Client): void {
  hostAsAlice();
  connection.receive({
    type: 'ROOM_JOINED',
    playerId: 'p1',
    code: 'ABCDE',
    visibility: 'public',
    inviteUrl: 'http://192.168.1.20:3000/#partie=ABCDE',
  });
  connection.receive({ type: 'PLAYER_JOINED', playerId: 'p1', playerName: 'Alice' });
  connection.receive({ type: 'LOBBY_STATUS', players: [{ playerId: 'p1', playerName: 'Alice' }] });
  connection.receive({ type: 'GAME_STATE', players: [ALICE], grid: { columns: 15, rows: 13 } });
  connection.receive({ type: 'PLAYER_JOINED', playerId: 'p2', playerName: 'Bob' });
  connection.receive({
    type: 'LOBBY_STATUS',
    players: [
      { playerId: 'p1', playerName: 'Alice' },
      { playerId: 'p2', playerName: 'Bob' },
    ],
  });
}

/** Le serveur lance une partie : GAME_STARTED, puis l'état de départ. */
async function serverStartsGame({ connection }: Client, players = [ALICE, BOB]): Promise<void> {
  connection.receive({ type: 'GAME_STARTED', players: players.map(({ playerId }) => playerId) });
  connection.receive({ type: 'GAME_STATE', players, grid: { columns: 15, rows: 13 } });
  await settle();
}

/** Une partie en cours entre Alice (joueur local) et Bob. */
async function inGame(): Promise<Client> {
  const client = await mount();
  joinLobby(client);
  click('#btn-start-game');
  await serverStartsGame(client);
  return client;
}

describe('client monté sur index.html', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('ouvre la connexion une fois branché : écran de connexion, actions possibles', async () => {
    const { connection } = await mount();

    expect(connection.connectCalls).toBe(1);
    expect(visibleScreens()).toEqual(['#login-screen']);
    expect(element<HTMLFieldSetElement>('#room-actions').disabled).toBe(false);
    expect(isShown('#help-panel')).toBe(false);
  });

  it('héberger : le pseudo part au serveur, le salon affiche l’invitation et les joueurs', async () => {
    const client = await mount();

    joinLobby(client);

    expect(client.connection.sent).toEqual([
      { type: 'CREATE_ROOM', playerName: 'Alice', visibility: 'public' },
    ]);
    expect(element('#invite').hidden).toBe(false);
    expect(element('#invite-code').textContent).toBe('ABCDE');
    expect(element<HTMLInputElement>('#invite-link').value).toContain('#partie=ABCDE');
    expect(visibleScreens()).toEqual(['#lobby-screen']);
    expect(texts('.lobby-player span:not(.status)').slice(0, 2)).toEqual([
      'P1: Alice (vous)',
      'P2: Bob',
    ]);
    expect(element<HTMLButtonElement>('#btn-start-game').disabled).toBe(false);
  });

  it('lancer la partie : START_GAME part, la partie s’affiche avec ses joueurs', async () => {
    const client = await mount();
    joinLobby(client);

    click('#btn-start-game');
    await serverStartsGame(client);

    expect(client.sentTypes()).toEqual(['CREATE_ROOM', 'START_GAME']);
    expect(visibleScreens()).toEqual(['#game-screen']);
    expect(sceneContent(client.renderer.current).players).toBe(2);
    expect(texts('.player-name')).toEqual(['Alice (vous)', 'Bob']);
  });

  it('« Lancer la partie » attend le GAME_STARTED du serveur pour afficher la partie', async () => {
    const client = await mount();
    joinLobby(client);

    click('#btn-start-game');
    await settle();
    expect(client.sentTypes()).toEqual(['CREATE_ROOM', 'START_GAME']);
    expect(visibleScreens()).toEqual(['#lobby-screen']);
    expect(client.renderer.scenes).toHaveLength(0);

    await serverStartsGame(client);
    expect(visibleScreens()).toEqual(['#game-screen']);
    expect(client.renderer.scenes).toHaveLength(1);
  });

  it('le plateau démarre PixiJS une fois l’écran de jeu affiché', async () => {
    const client = await mount();
    joinLobby(client);

    // Bob a lancé la partie : seul le serveur prévient Alice.
    await serverStartsGame(client);

    expect(client.screensWhenRendering).toEqual([['#game-screen']]);
  });

  it('le clavier ne pilote que la partie, tant que le joueur local est en vie', async () => {
    const client = await mount();
    joinLobby(client);
    // L'état reçu dans le salon dit Alice en vie : seul l'écran affiché retient le clavier.
    client.press('ArrowRight');
    expect(client.sentTypes()).toEqual(['CREATE_ROOM']);

    click('#btn-start-game');
    await serverStartsGame(client);
    client.press('ArrowRight');
    expect(client.connection.sent.at(-1)).toEqual({
      type: 'MOVE',
      playerId: 'p1',
      direction: 'right',
    });

    client.connection.receive({
      type: 'BOMB_EXPLODED',
      bombId: 'b1',
      col: 1,
      row: 1,
      affectedCells: [{ col: 1, row: 1 }],
      eliminatedPlayers: ['p1'],
    });
    client.press('ArrowLeft');
    expect(client.sentTypes().filter((type) => type === 'MOVE')).toHaveLength(1);
  });

  it('fin de partie : l’encart s’affiche par-dessus le plateau', async () => {
    const client = await inGame();

    client.connection.receive({
      type: 'BOMB_EXPLODED',
      bombId: 'b1',
      col: 13,
      row: 1,
      affectedCells: [{ col: 13, row: 1 }],
      eliminatedPlayers: ['p2'],
    });
    client.connection.receive({
      type: 'GAME_OVER',
      winnerId: 'p1',
      scores: [{ playerId: 'p1', score: 200 }],
    });

    expect(texts('#canvas-container .game-over:not(.hidden) h2')).toEqual(['Victoire !']);
    expect(texts('.game-over li')).toEqual(['Alice : 200 points']);

    click('.game-over button');
    expect(client.sentTypes().at(-1)).toBe('START_GAME');
  });

  it('entrée refusée : la raison s’affiche sur l’écran de connexion, puis nouvel essai', async () => {
    const client = await mount();
    hostAsAlice();

    client.connection.receive({ type: 'JOIN_REJECTED', reason: 'game_in_progress' });

    expect(visibleScreens()).toEqual(['#login-screen']);
    expect(element('#connection-status').hidden).toBe(false);
    expect(element('#connection-message').textContent).toBe(
      JOIN_REJECTED_MESSAGES.game_in_progress,
    );
    expect(element('#btn-retry').hidden).toBe(true);

    joinLobby(client);
    expect(visibleScreens()).toEqual(['#lobby-screen']);
    expect(element('#connection-status').hidden).toBe(true);
    expect(client.connection.connectCalls).toBe(1);
  });

  it('un lien d’invitation ouvre la partie privée : il ne reste que le pseudo à donner', async () => {
    window.location.hash = '#partie=K7M2P';
    const { connection } = await mount();
    window.location.hash = '';

    expect(element('#step-join').hidden).toBe(false);
    expect(element('#private-room').hidden).toBe(false);
    element<HTMLInputElement>('#pseudo-input').value = 'Bob';
    click('#btn-join-code');

    expect(connection.sent).toEqual([{ type: 'JOIN_LOBBY', playerName: 'Bob', code: 'K7M2P' }]);
  });

  describe('application de bureau : choix du serveur', () => {
    const INVITE = 'http://192.168.1.20:3000/#partie=K7M2P';

    const mountApp = () => {
      const server = new ServerAddress({ defaultUrl: 'ws://localhost:3000', canChoose: true });
      return mount(server).then((client) => ({ ...client, server }));
    };

    /** Les demandes d'entrée envoyées : l'écran « Rejoindre » demande aussi la liste des parties. */
    const joins = ({ connection }: Client) =>
      connection.sent.filter(({ type }) => type === 'JOIN_LOBBY');

    /** Colle le lien d'invitation dans le champ du code, puis rejoint. */
    async function joinWithLink(): Promise<void> {
      element<HTMLInputElement>('#pseudo-input').value = 'Bob';
      click('#btn-open-join');
      element<HTMLInputElement>('#code-input').value = INVITE;
      click('#btn-join-code');
      await settle();
    }

    it('un lien collé à la place du code rejoint la partie sur le PC de l’hôte', async () => {
      const client = await mountApp();
      const { connection, server } = client;

      await joinWithLink();

      expect(server.url).toBe('ws://192.168.1.20:3000');
      expect(connection.connectCalls).toBe(2);
      expect(joins(client)).toEqual([{ type: 'JOIN_LOBBY', playerName: 'Bob', code: 'K7M2P' }]);
      expect(element('#server-current').textContent).toBe('192.168.1.20:3000');
    });

    it('serveur du lien injoignable : rien n’est envoyé, l’adresse est citée', async () => {
      const client = await mountApp();
      client.connection.connectOutcome = () => Promise.reject(new Error('injoignable'));

      await joinWithLink();

      expect(joins(client)).toEqual([]);
      expect(element('#connection-message').textContent).toContain('192.168.1.20:3000');
      expect(element<HTMLDetailsElement>('#server-address').open).toBe(true);
    });

    it('un lien vers le serveur actuel ne rouvre pas la connexion', async () => {
      const client = await mountApp();
      client.server.choose(INVITE);

      await joinWithLink();

      expect(client.connection.connectCalls).toBe(1);
      expect(joins(client)).toHaveLength(1);
    });

    it('un lien donné comme adresse se connecte et prépare le code', async () => {
      const { connection } = await mountApp();
      element<HTMLInputElement>('#server-input').value = INVITE;

      click('#btn-connect-server');
      await settle();

      expect(connection.connectCalls).toBe(2);
      expect(element('#step-join').hidden).toBe(false);
      expect(element<HTMLInputElement>('#code-input').value).toBe('K7M2P');
    });
  });

  it('une partie relancée sur l’écran de fin repart d’un plateau neuf', async () => {
    const client = await inGame();
    const { connection, renderer } = client;
    // Bob s'élimine : Alice voit sa victoire, une bombe est encore sur le plateau.
    connection.receive({
      type: 'BOMB_EXPLODED',
      bombId: 'b1',
      col: 13,
      row: 1,
      affectedCells: [{ col: 13, row: 1 }],
      eliminatedPlayers: ['p2'],
    });
    connection.receive({ type: 'GAME_OVER', winnerId: 'p1', scores: [] });
    connection.receive({ type: 'BOMB_PLACED', bombId: 'b2', playerId: 'p1', col: 2, row: 1 });
    const finishedGame = renderer.current;
    expect(sceneContent(finishedGame).effects).toBeGreaterThan(0);
    // Bob quitte, revient sous un autre identifiant et relance : le serveur efface la bombe
    // sans message.
    connection.receive({ type: 'GAME_STATE', players: [{ ...ALICE, col: 2 }] });
    connection.receive({ type: 'PLAYER_JOINED', playerId: 'p3', playerName: 'Bob' });
    const bobAgain = { ...BOB, playerId: 'p3' };

    await serverStartsGame(client, [ALICE, bobAgain]);

    expect(visibleScreens()).toEqual(['#game-screen']);
    expect(renderer.current).not.toBe(finishedGame);
    expect(sceneContent(renderer.current)).toEqual({ players: 2, effects: 0 });
    expect(texts('.game-over:not(.hidden)')).toEqual([]);
    expect(texts('.player-status')).toEqual(['En jeu · 0 pts', 'En jeu · 0 pts']);
  });

  it('après une relance, le HUD et le plateau donnent la même couleur à chaque joueur', async () => {
    const client = await mount();
    joinLobby(client);
    // Bob est le premier joueur de la partie ; il quitte, puis revient sous un autre identifiant.
    await serverStartsGame(client, [BOB, ALICE]);
    client.connection.receive({ type: 'GAME_STATE', players: [ALICE] });
    client.connection.receive({ type: 'PLAYER_JOINED', playerId: 'p3', playerName: 'Bob' });

    await serverStartsGame(client, [ALICE, { ...BOB, playerId: 'p3' }]);

    const hudColors = Array.from(document.querySelectorAll('.player-item'), (row) =>
      Number(/\bp([1-4])\b/.exec(row.className)?.[1]),
    );
    expect(client.boardColors()).toEqual([1, 2]);
    expect(hudColors).toEqual(client.boardColors());
  });

  it('« Quitter » ferme la connexion, remet l’écran de connexion à zéro et en rouvre une', async () => {
    const client = await inGame();

    click('#btn-quit');
    await settle();

    expect(client.connection.disconnectCalls).toBe(1);
    expect(client.connection.connectCalls).toBe(2);
    expect(visibleScreens()).toEqual(['#login-screen']);
    expect(texts('.player-list .player-item')).toEqual([]);
    expect(texts('.lobby-player.ready')).toEqual([]);
    expect(element('.timer').textContent).toBe('00:00');
  });

  it('une coupure ramène à l’écran de connexion ; « Réessayer » rouvre la connexion', async () => {
    const client = await inGame();

    client.connection.drop();

    expect(visibleScreens()).toEqual(['#login-screen']);
    expect(element('#connection-status').hidden).toBe(false);
    expect(element('#connection-message').textContent).toBe(CONNECTION_LOST_MESSAGE);

    click('#btn-retry');
    await settle();
    expect(client.connection.connectCalls).toBe(2);
    expect(element('#connection-status').hidden).toBe(true);
  });

  it('l’aide s’ouvre depuis la partie et se ferme', async () => {
    await inGame();

    click('#btn-show-help-game');
    expect(isShown('#help-panel')).toBe(true);

    click('#btn-close-help');
    expect(isShown('#help-panel')).toBe(false);
  });

  it('un élément manquant arrête le montage avant toute connexion', () => {
    loadIndexPage();
    element('#btn-quit').remove();
    const connection = new FakeConnection();

    expect(() => mountClient(document, new App(connection))).toThrow('« #btn-quit »');
    expect(connection.connectCalls).toBe(0);
  });
});
