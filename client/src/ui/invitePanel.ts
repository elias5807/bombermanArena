import type { RoomVisibility } from '@shared/protocol/messages';
import type { AppEventBus } from '../core/AppEvents';

const VISIBILITY_LABELS: Readonly<Record<RoomVisibility, string>> = {
  public: 'Partie publique.',
  private: 'Partie privée.',
};

const COPY_LABEL = 'Copier le lien';

/** Les éléments du salon que `InvitePanel` tient à jour. */
export interface InviteElements {
  panel: HTMLElement;
  visibility: HTMLElement;
  code: HTMLElement;
  /** Lien et bouton « Copier » : masqués si le serveur n'a pas de lien à donner. */
  linkRow: HTMLElement;
  link: HTMLInputElement;
  copyButton: HTMLButtonElement;
}

/** Code et lien d'invitation de la partie, affichés dans le salon à `server:ROOM_JOINED`. */
export class InvitePanel {
  private readonly elements: InviteElements;
  private readonly unsubscribe: () => void;

  constructor(elements: InviteElements, bus: AppEventBus) {
    this.elements = elements;
    elements.panel.hidden = true;
    this.unsubscribe = bus.on('server:ROOM_JOINED', ({ code, visibility, inviteUrl }) => {
      elements.visibility.textContent = VISIBILITY_LABELS[visibility];
      elements.code.textContent = code;
      elements.link.value = inviteUrl ?? '';
      elements.linkRow.hidden = inviteUrl === null;
      elements.copyButton.textContent = COPY_LABEL;
      elements.panel.hidden = false;
    });
    elements.copyButton.addEventListener('click', this.handleCopy);
  }

  /** Se désabonne du bus et du bouton. */
  dispose(): void {
    this.unsubscribe();
    this.elements.copyButton.removeEventListener('click', this.handleCopy);
  }

  private readonly handleCopy = async (): Promise<void> => {
    const { link, copyButton } = this.elements;
    link.select();
    let copied: boolean;
    try {
      await navigator.clipboard.writeText(link.value);
      copied = true;
    } catch {
      // Le presse-papiers est réservé à localhost et au HTTPS : un invité n'y a pas droit.
      copied = document.execCommand('copy');
    }
    copyButton.textContent = copied ? 'Lien copié' : 'Faites Ctrl+C';
  };
}
