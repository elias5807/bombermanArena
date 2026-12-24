// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppEvents } from '../../src/core/AppEvents';
import { EventBus } from '../../src/core/EventBus';
import {
  CONNECTION_LOST_MESSAGE,
  ConnectionStatus,
  JOIN_REJECTED_MESSAGES,
  unreachableMessage,
} from '../../src/ui/connectionStatus';

const SERVER_URL = 'ws://serveur.test:3000';

/** L'encart de `index.html`, les actions et un statut branché sur un bus neuf. */
function setup(serverUrl = SERVER_URL) {
  const bus = new EventBus<AppEvents>((error) => {
    throw error;
  });
  const panel = document.createElement('div');
  const message = panel.appendChild(document.createElement('p'));
  const retryButton = panel.appendChild(document.createElement('button'));
  const actions = document.createElement('fieldset');
  document.body.append(panel, actions);
  const retry = vi.fn();
  const status = new ConnectionStatus({ panel, message, retryButton, actions }, bus, {
    server: { url: serverUrl },
    retry,
  });

  return { bus, panel, message, retryButton, actions, retry, status };
}

describe('ConnectionStatus', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('pendant la connexion : encart masqué, actions désactivées', () => {
    const { panel, actions } = setup();

    expect(panel.hidden).toBe(true);
    expect(actions.disabled).toBe(true);
  });

  it('connexion ouverte : les actions deviennent possibles', () => {
    const { bus, panel, actions } = setup();

    bus.emit('connection:opened');

    expect(panel.hidden).toBe(true);
    expect(actions.disabled).toBe(false);
  });

  describe('serveur injoignable', () => {
    it("affiche l'adresse du serveur et « Réessayer » ; les actions restent désactivées", () => {
      const { bus, panel, message, retryButton, actions } = setup();

      bus.emit('connection:error', { error: new Error('injoignable') });

      expect(panel.hidden).toBe(false);
      expect(message.textContent).toBe(unreachableMessage(SERVER_URL));
      expect(message.textContent).toContain(SERVER_URL);
      expect(retryButton.disabled).toBe(false);
      expect(actions.disabled).toBe(true);
    });

    it('« Réessayer » relance la connexion et attend son issue', () => {
      const { bus, message, retryButton, retry } = setup();
      bus.emit('connection:error', { error: new Error('injoignable') });

      retryButton.click();

      expect(retry).toHaveBeenCalledTimes(1);
      expect(message.textContent).toBe(`Connexion à ${SERVER_URL}...`);
      expect(retryButton.disabled).toBe(true);
    });

    it('après « Réessayer », un nouvel échec réaffiche le message et le bouton', () => {
      const { bus, message, retryButton } = setup();
      bus.emit('connection:error', { error: new Error('injoignable') });
      retryButton.click();

      bus.emit('connection:error', { error: new Error('toujours injoignable') });

      expect(message.textContent).toBe(unreachableMessage(SERVER_URL));
      expect(retryButton.disabled).toBe(false);
    });

    it('après « Réessayer », la connexion ouverte masque l’encart et active les actions', () => {
      const { bus, panel, retryButton, actions } = setup();
      bus.emit('connection:error', { error: new Error('injoignable') });
      retryButton.click();

      bus.emit('connection:opened');

      expect(panel.hidden).toBe(true);
      expect(actions.disabled).toBe(false);
    });

    it('affiche une adresse contenant du HTML comme du texte', () => {
      const address = `ws://<img src=x onerror="document.title='XSS'">`;
      const { bus, message } = setup(address);

      bus.emit('connection:error', { error: new Error('injoignable') });

      expect(message.textContent).toContain(address);
      expect(message.children).toHaveLength(0);
    });
  });

  it('ignore une erreur connexion ouverte (un envoi qui échoue)', () => {
    const { bus, panel, actions } = setup();
    bus.emit('connection:opened');

    bus.emit('connection:error', { error: new Error('envoi impossible') });

    expect(panel.hidden).toBe(true);
    expect(actions.disabled).toBe(false);
  });

  it('connexion perdue : message, « Réessayer », et actions désactivées', () => {
    const { bus, panel, message, retryButton, actions } = setup();
    bus.emit('connection:opened');

    bus.emit('connection:lost');

    expect(panel.hidden).toBe(false);
    expect(message.textContent).toBe(CONNECTION_LOST_MESSAGE);
    expect(retryButton.disabled).toBe(false);
    expect(actions.disabled).toBe(true);
  });

  it('après une coupure, une erreur de reconnexion indique que le serveur est injoignable', () => {
    const { bus, message } = setup();
    bus.emit('connection:opened');
    bus.emit('connection:lost');

    bus.emit('connection:error', { error: new Error('injoignable') });

    expect(message.textContent).toBe(unreachableMessage(SERVER_URL));
  });

  it('connexion fermée par le client : actions désactivées, sans message', () => {
    const { bus, panel, actions } = setup();
    bus.emit('connection:opened');

    bus.emit('connection:closed');

    expect(panel.hidden).toBe(true);
    expect(actions.disabled).toBe(true);
  });

  it.each([
    ['input:join', { playerName: 'Alice', code: 'ABCDE' }],
    ['input:host', { playerName: 'Alice', visibility: 'public' }],
  ] as const)('entrée refusée : la raison s’affiche, puis %s l’efface', (event, payload) => {
    const { bus, panel, message, retryButton, actions } = setup();
    bus.emit('connection:opened');

    bus.emit('server:JOIN_REJECTED', { type: 'JOIN_REJECTED', reason: 'room_not_found' });

    expect(message.textContent).toBe(JOIN_REJECTED_MESSAGES.room_not_found);
    expect(retryButton.hidden).toBe(true);
    expect(actions.disabled).toBe(false);

    bus.emit(event as 'input:join', payload as AppEvents['input:join']);

    expect(panel.hidden).toBe(true);
  });

  it('dispose() se désabonne du bus et du bouton « Réessayer »', () => {
    const { bus, panel, retryButton, retry, status } = setup();

    status.dispose();
    bus.emit('connection:lost');
    retryButton.click();

    expect(panel.hidden).toBe(true);
    expect(retry).not.toHaveBeenCalled();
  });
});
