// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import type { AppEvents } from '../../src/core/AppEvents';
import { EventBus } from '../../src/core/EventBus';
import { findPageElements } from '../../src/ui/pageElements';
import { INVALID_ADDRESS_MESSAGE, ServerAddressForm } from '../../src/ui/serverAddressForm';

/** Le formulaire de la vraie page ; seule « 192.168.1.20 » est une adresse valide. */
function setup(canChoose = true) {
  const page = new DOMParser().parseFromString(indexHtml, 'text/html');
  const { server: elements } = findPageElements(page);
  const bus = new EventBus<AppEvents>((error) => {
    throw error;
  });
  const server = { url: 'ws://localhost:3000', canChoose };
  const connect = vi.fn((text: string) => {
    if (text !== '192.168.1.20') {
      return false;
    }
    server.url = 'ws://192.168.1.20:3000';
    return true;
  });
  new ServerAddressForm(elements, bus, { server, connect });
  return { elements, bus, connect };
}

describe('ServerAddressForm', () => {
  it('affiche l’adresse actuelle, volet replié', () => {
    const { elements } = setup();

    expect(elements.panel.hidden).toBe(false);
    expect(elements.panel.open).toBe(false);
    expect(elements.current.textContent).toBe('localhost:3000');
    expect(elements.input.value).toBe('localhost:3000');
  });

  it('est masqué quand l’adresse ne se choisit pas', () => {
    expect(setup(false).elements.panel.hidden).toBe(true);
  });

  it.each([
    ['le bouton', (input: HTMLInputElement, button: HTMLButtonElement) => (button.click(), input)],
    [
      'Entrée',
      (input: HTMLInputElement) =>
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })),
    ],
  ])('se connecte à l’adresse saisie avec %s', (_name, submit) => {
    const { elements, connect } = setup();
    elements.input.value = '192.168.1.20';

    submit(elements.input, elements.submitButton);

    expect(connect).toHaveBeenCalledExactlyOnceWith('192.168.1.20');
    expect(elements.current.textContent).toBe('192.168.1.20:3000');
  });

  it('signale une saisie invalide, jusqu’à la prochaine frappe', () => {
    const { elements } = setup();
    elements.input.value = 'pas une adresse';

    elements.submitButton.click();
    expect(elements.error.hidden).toBe(false);
    expect(elements.error.textContent).toBe(INVALID_ADDRESS_MESSAGE);
    expect(elements.input.getAttribute('aria-invalid')).toBe('true');
    expect(elements.input.value).toBe('pas une adresse');

    elements.input.dispatchEvent(new Event('input'));
    expect(elements.error.hidden).toBe(true);
    expect(elements.input.getAttribute('aria-invalid')).toBe('false');
  });

  it('s’ouvre quand le serveur est injoignable, se replie une fois connecté', () => {
    const { elements, bus } = setup();

    bus.emit('connection:error', { error: new Error('injoignable') });
    expect(elements.panel.open).toBe(true);

    bus.emit('connection:opened');
    expect(elements.panel.open).toBe(false);
  });

  it('ignore une erreur connexion ouverte (un envoi qui échoue)', () => {
    const { elements, bus } = setup();
    bus.emit('connection:opened');

    bus.emit('connection:error', { error: new Error('envoi impossible') });

    expect(elements.panel.open).toBe(false);
  });
});
