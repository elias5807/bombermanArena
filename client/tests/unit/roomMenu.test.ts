// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import type { AppEvents } from '../../src/core/AppEvents';
import { EventBus } from '../../src/core/EventBus';
import { findPageElements } from '../../src/ui/pageElements';
import {
  DEFAULT_PLAYER_NAME,
  readInviteCode,
  ROOM_LIST_INTERVAL_MS,
  RoomMenu,
} from '../../src/ui/roomMenu';
import { recordEvents } from '../helpers/recordEvents';

const ROOM = { code: 'K7M2P', hostName: 'Bob', playerCount: 1, maxPlayers: 4 };

/** Le menu de la vraie page, connexion ouverte. */
function setup() {
  const page = new DOMParser().parseFromString(indexHtml, 'text/html');
  const { rooms: elements } = findPageElements(page);
  const bus = new EventBus<AppEvents>((error) => {
    throw error;
  });
  const events = recordEvents(bus);
  const menu = new RoomMenu(elements, bus);
  bus.emit('connection:opened');

  const named = (name: keyof AppEvents) =>
    events.filter(([event]) => event === name).map(([, payload]) => payload);
  const visibleSteps = () =>
    Object.entries(elements.steps)
      .filter(([, element]) => !element.hidden)
      .map(([name]) => name);
  const choose = (name: string, value: string) => {
    const radio = page.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change'));
  };
  const receiveRooms = (rooms: (typeof ROOM)[]) =>
    bus.emit('server:ROOM_LIST', { type: 'ROOM_LIST', rooms });
  return { bus, elements, menu, named, visibleSteps, choose, receiveRooms };
}

describe('RoomMenu', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('propose d’abord d’héberger ou de rejoindre, et « Retour » y ramène', () => {
    const { elements, visibleSteps } = setup();
    expect(visibleSteps()).toEqual(['menu']);

    elements.openHostButton.click();
    expect(visibleSteps()).toEqual(['host']);

    elements.steps.host.querySelector<HTMLButtonElement>('.btn-back')!.click();
    expect(visibleSteps()).toEqual(['menu']);
  });

  describe('héberger', () => {
    it.each(['public', 'private'] as const)('crée une partie « %s »', (visibility) => {
      const { elements, choose, named } = setup();
      elements.pseudoInput.value = '  Alice ';
      elements.openHostButton.click();
      choose('host-visibility', visibility);

      elements.createButton.click();

      expect(named('input:host')).toEqual([{ playerName: 'Alice', visibility }]);
    });

    it('un pseudo vide devient DEFAULT_PLAYER_NAME', () => {
      const { elements, named } = setup();
      elements.pseudoInput.value = '   ';

      elements.createButton.click();

      expect(named('input:host')).toEqual([
        { playerName: DEFAULT_PLAYER_NAME, visibility: 'public' },
      ]);
    });
  });

  describe('rejoindre une partie publique', () => {
    it('demande la liste régulièrement, seulement tant qu’elle est affichée', () => {
      const { bus, elements, named } = setup();
      expect(named('input:listRooms')).toHaveLength(0);

      elements.openJoinButton.click();
      expect(named('input:listRooms')).toHaveLength(1);
      vi.advanceTimersByTime(ROOM_LIST_INTERVAL_MS * 2);
      expect(named('input:listRooms')).toHaveLength(3);

      bus.emit('connection:lost');
      vi.advanceTimersByTime(ROOM_LIST_INTERVAL_MS * 3);
      expect(named('input:listRooms')).toHaveLength(3);
    });

    it('un clic sur une partie de la liste la rejoint', () => {
      const { elements, named, receiveRooms } = setup();
      elements.pseudoInput.value = 'Alice';
      elements.openJoinButton.click();
      expect(elements.noRoom.hidden).toBe(false);

      receiveRooms([ROOM]);
      expect(elements.noRoom.hidden).toBe(true);
      expect(elements.roomList.textContent).toContain('Partie de Bob');
      expect(elements.roomList.textContent).toContain('1/4');
      elements.roomList.querySelector('button')!.click();

      expect(named('input:join')).toEqual([{ playerName: 'Alice', code: 'K7M2P' }]);
    });

    it('une liste identique garde les mêmes boutons, donc le focus du clavier', () => {
      const { elements, receiveRooms } = setup();
      receiveRooms([ROOM]);
      const button = elements.roomList.querySelector('button');

      receiveRooms([{ ...ROOM }]);

      expect(elements.roomList.querySelector('button')).toBe(button);
    });

    it('affiche un pseudo contenant du HTML comme du texte', () => {
      const { elements, receiveRooms } = setup();

      receiveRooms([{ ...ROOM, hostName: '<img src=x>' }]);

      expect(elements.roomList.querySelector('img')).toBeNull();
      expect(elements.roomList.textContent).toContain('<img src=x>');
    });
  });

  describe('rejoindre une partie privée', () => {
    it.each([
      [' k7m2p ', 'un code en minuscules'],
      ['http://192.168.1.20:3000/#partie=K7M2P', 'un lien entier'],
    ])('accepte %j (%s)', (value) => {
      const { elements, choose, named } = setup();
      elements.openJoinButton.click();
      choose('join-visibility', 'private');
      expect(elements.publicRooms.hidden).toBe(true);
      elements.codeInput.value = value;

      elements.codeInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(named('input:join')).toEqual([{ playerName: DEFAULT_PLAYER_NAME, code: 'K7M2P' }]);
    });

    it('n’envoie rien sans code', () => {
      const { elements, named } = setup();

      elements.joinCodeButton.click();

      expect(named('input:join')).toEqual([]);
    });

    it('openInvite() prépare le code : Entrée dans le pseudo suffit', () => {
      const { elements, menu, named, visibleSteps } = setup();

      menu.openInvite('K7M2P');
      expect(visibleSteps()).toEqual(['join']);
      expect(elements.privateRoom.hidden).toBe(false);
      elements.pseudoInput.value = 'Alice';
      elements.pseudoInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(named('input:join')).toEqual([{ playerName: 'Alice', code: 'K7M2P' }]);
    });
  });
});

describe('readInviteCode', () => {
  it('lit le code d’un lien, et rien d’un texte sans lien', () => {
    expect(readInviteCode('#partie=k7m2p')).toBe('K7M2P');
    expect(readInviteCode('')).toBeNull();
    expect(readInviteCode('K7M2P')).toBeNull();
  });
});
