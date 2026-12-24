// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../index.html?raw';
import type { AppEvents } from '../../src/core/AppEvents';
import { EventBus } from '../../src/core/EventBus';
import { InvitePanel } from '../../src/ui/invitePanel';
import { findPageElements } from '../../src/ui/pageElements';

const LINK = 'http://192.168.1.20:3000/#partie=K7M2P';

function setup(inviteUrl: string | null = LINK) {
  const page = new DOMParser().parseFromString(indexHtml, 'text/html');
  const { invite: elements } = findPageElements(page);
  const bus = new EventBus<AppEvents>((error) => {
    throw error;
  });
  const panel = new InvitePanel(elements, bus);
  const enter = () =>
    bus.emit('server:ROOM_JOINED', {
      type: 'ROOM_JOINED',
      playerId: 'p1',
      code: 'K7M2P',
      visibility: 'private',
      inviteUrl,
    });
  return { elements, panel, enter };
}

describe('InvitePanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'execCommand');
  });

  it('affiche le code, le lien et la visibilité une fois dans la partie', () => {
    const { elements, enter } = setup();
    expect(elements.panel.hidden).toBe(true);

    enter();

    expect(elements.panel.hidden).toBe(false);
    expect(elements.code.textContent).toBe('K7M2P');
    expect(elements.link.value).toBe(LINK);
    expect(elements.visibility.textContent).toBe('Partie privée.');
  });

  it('sans lien à donner, seul le code s’affiche', () => {
    const { elements, enter } = setup(null);

    enter();

    expect(elements.linkRow.hidden).toBe(true);
    expect(elements.code.textContent).toBe('K7M2P');
  });

  it('copie le lien', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { elements, enter } = setup();
    enter();

    elements.copyButton.click();

    await vi.waitFor(() => expect(elements.copyButton.textContent).toBe('Lien copié'));
    expect(writeText).toHaveBeenCalledExactlyOnceWith(LINK);
  });

  it.each([
    [true, 'Lien copié'],
    [false, 'Faites Ctrl+C'],
  ])('hors HTTPS, passe par execCommand (%s) : « %s »', async (copied, label) => {
    vi.stubGlobal('navigator', {});
    Object.assign(document, { execCommand: () => copied });
    const { elements, enter } = setup();
    enter();

    elements.copyButton.click();

    await vi.waitFor(() => expect(elements.copyButton.textContent).toBe(label));
  });

  it('dispose() arrête les mises à jour', () => {
    const { elements, panel, enter } = setup();

    panel.dispose();
    enter();

    expect(elements.panel.hidden).toBe(true);
  });
});
