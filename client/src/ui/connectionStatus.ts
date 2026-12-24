import type { JoinRejectionReason } from '@shared/protocol/messages';
import type { AppEventBus } from '../core/AppEvents';

/** Message affiché quand la connexion ouverte s'est coupée. */
export const CONNECTION_LOST_MESSAGE = 'Connexion au serveur perdue.';

/** Message affiché quand le serveur refuse l'entrée dans la salle d'attente. */
export const JOIN_REJECTED_MESSAGES: Readonly<Record<JoinRejectionReason, string>> = {
  lobby_full: 'Cette partie est complète. Réessayez quand une place se libère.',
  game_in_progress: 'Une partie est en cours. Réessayez quand elle sera finie.',
  room_not_found: 'Aucune partie avec ce code. Vérifiez-le auprès du créateur de la partie.',
  server_full: 'Trop de parties sont déjà ouvertes. Réessayez plus tard.',
};

/** Message affiché quand le serveur ne répond pas à l'adresse `serverUrl`. */
export function unreachableMessage(serverUrl: string): string {
  return `Serveur injoignable à l'adresse ${serverUrl}. Vérifiez qu'il est lancé, puis réessayez.`;
}

/** Les éléments de l'écran de connexion que `ConnectionStatus` tient à jour. */
export interface ConnectionStatusElements {
  /** Encart du message et du bouton « Réessayer », masqué quand tout va bien. */
  panel: HTMLElement;
  message: HTMLElement;
  retryButton: HTMLButtonElement;
  /** « Héberger », « Rejoindre » et leurs étapes : actifs seulement connexion ouverte. */
  actions: HTMLFieldSetElement;
}

export interface ConnectionStatusOptions {
  /** L'adresse du serveur, citée quand il est injoignable. */
  server: { readonly url: string };
  /** Relance la connexion (`app.start()`) : appelée par « Réessayer ». */
  retry: () => void;
}

/**
 * État de la connexion sur l'écran de connexion, tenu à jour d'après le bus :
 *
 * - `connection:error` avant l'ouverture : le serveur est injoignable, son adresse
 *   est affichée avec le bouton « Réessayer » ;
 * - `connection:lost` : la connexion s'est coupée, même message d'échec ;
 * - `connection:opened` : l'encart disparaît et les actions deviennent possibles ;
 * - `server:JOIN_REJECTED` : la raison du refus, sans « Réessayer » : la connexion est ouverte,
 *   un nouvel essai suffit. Le message disparaît à l'essai suivant.
 *
 * Héberger et rejoindre restent désactivés tant que la connexion n'est pas ouverte. Une erreur
 * reçue connexion ouverte (un envoi qui échoue) ne change rien à l'affichage.
 * Les textes passent par `textContent`.
 */
export class ConnectionStatus {
  private readonly elements: ConnectionStatusElements;
  private readonly options: ConnectionStatusOptions;
  private open = false;
  private readonly unsubscribers: (() => void)[];

  constructor(
    elements: ConnectionStatusElements,
    bus: AppEventBus,
    options: ConnectionStatusOptions,
  ) {
    this.elements = elements;
    this.options = options;
    this.unsubscribers = [
      bus.on('connection:opened', () => {
        this.open = true;
        this.hide();
      }),
      bus.on('connection:closed', () => {
        this.open = false;
        this.hide();
      }),
      bus.on('connection:lost', () => {
        this.open = false;
        this.show(CONNECTION_LOST_MESSAGE);
      }),
      bus.on('connection:error', () => {
        if (!this.open) {
          this.show(unreachableMessage(this.options.server.url));
        }
      }),
      bus.on('server:JOIN_REJECTED', ({ reason }) => {
        this.show(JOIN_REJECTED_MESSAGES[reason]);
        elements.retryButton.hidden = true;
      }),
      bus.on('input:host', () => this.hide()),
      bus.on('input:join', () => this.hide()),
    ];
    elements.retryButton.addEventListener('click', this.handleRetry);
    this.hide();
  }

  /** Se désabonne du bus et du bouton « Réessayer ». */
  dispose(): void {
    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.elements.retryButton.removeEventListener('click', this.handleRetry);
  }

  private readonly handleRetry = (): void => {
    const { message, retryButton } = this.elements;
    message.textContent = `Connexion à ${this.options.server.url}...`;
    retryButton.disabled = true;
    this.options.retry();
  };

  private show(text: string): void {
    const { panel, message, retryButton } = this.elements;
    message.textContent = text;
    retryButton.disabled = false;
    retryButton.hidden = false;
    panel.hidden = false;
    this.updateActions();
  }

  private hide(): void {
    this.elements.panel.hidden = true;
    this.updateActions();
  }

  private updateActions(): void {
    this.elements.actions.disabled = !this.open;
  }
}
