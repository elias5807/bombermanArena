/** Les éléments du panneau d'aide (« Règles du jeu ») de `index.html`. */
export interface HelpPanelElements {
  panel: HTMLElement;
  /** Les boutons qui l'ouvrent et le referment : « Règles du jeu » (connexion) et « ? » (partie). */
  openButtons: readonly HTMLButtonElement[];
  /** Le bouton ✕ du panneau. */
  closeButton: HTMLButtonElement;
}

/**
 * Panneau d'aide, affiché à côté de l'écran courant : ouvert et refermé par les `openButtons`,
 * fermé aussi par `closeButton` et par la touche Échap, car le panneau recouvre « ? » pendant la
 * partie. Il ne dépend ni du bus ni de l'écran affiché.
 *
 * Il vit aussi longtemps que la page : il n'a rien à libérer.
 */
export class HelpPanel {
  constructor({ panel, openButtons, closeButton }: HelpPanelElements) {
    const show = (open: boolean) => panel.classList.toggle('hidden', !open);

    for (const button of openButtons) {
      button.addEventListener('click', () => show(panel.classList.contains('hidden')));
    }
    closeButton.addEventListener('click', () => show(false));
    panel.ownerDocument.addEventListener('keydown', ({ key }) => {
      if (key === 'Escape') {
        show(false);
      }
    });
  }
}
