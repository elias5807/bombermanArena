import type { AppEventBus } from '../core/AppEvents';

/** Message affiché quand la saisie n'est pas une adresse. */
export const INVALID_ADDRESS_MESSAGE = 'Adresse invalide. Exemple : 192.168.1.20:3000';

/** Les éléments de l'écran de connexion que `ServerAddressForm` tient à jour. */
export interface ServerAddressElements {
  /** Volet dépliant, masqué quand l'adresse ne se choisit pas. */
  panel: HTMLDetailsElement;
  /** Adresse actuelle, dans le titre du volet. */
  current: HTMLElement;
  input: HTMLInputElement;
  submitButton: HTMLButtonElement;
  error: HTMLElement;
}

export interface ServerAddressFormOptions {
  /** L'adresse du serveur, que le formulaire affiche. */
  server: { readonly url: string; readonly canChoose: boolean };
  /**
   * Se connecte au serveur que désigne le texte saisi.
   *
   * @returns `false` si ce n'est pas une adresse : rien n'a changé.
   */
  connect: (text: string) => boolean;
}

/**
 * Choix du serveur, sur l'écran de connexion de l'application de bureau : une adresse, ou le lien
 * d'invitation reçu. Le volet s'ouvre de lui-même quand le serveur est injoignable.
 *
 * Il vit aussi longtemps que la page : il n'a rien à libérer.
 */
export class ServerAddressForm {
  private readonly elements: ServerAddressElements;
  private readonly options: ServerAddressFormOptions;
  private connected = false;

  constructor(
    elements: ServerAddressElements,
    bus: AppEventBus,
    options: ServerAddressFormOptions,
  ) {
    this.elements = elements;
    this.options = options;
    elements.panel.hidden = !options.server.canChoose;
    this.showCurrent();

    elements.submitButton.addEventListener('click', () => this.submit());
    elements.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        this.submit();
      }
    });
    elements.input.addEventListener('input', () => this.showError(''));
    bus.on('connection:opened', () => {
      this.connected = true;
      this.showCurrent();
      elements.panel.open = false;
    });
    bus.on('connection:closed', () => (this.connected = false));
    bus.on('connection:lost', () => (this.connected = false));
    bus.on('connection:error', () => {
      // Connexion ouverte, c'est un envoi qui a échoué : l'adresse n'y est pour rien.
      if (!this.connected) {
        this.showCurrent();
        elements.panel.open = true;
      }
    });
  }

  private submit(): void {
    if (this.options.connect(this.elements.input.value)) {
      this.showCurrent();
    } else {
      this.showError(INVALID_ADDRESS_MESSAGE);
    }
  }

  private showCurrent(): void {
    const address = this.options.server.url.replace(/^ws:\/\//, '');
    this.elements.current.textContent = address;
    this.elements.input.value = address;
    this.showError('');
  }

  private showError(message: string): void {
    const { error, input } = this.elements;
    error.textContent = message;
    error.hidden = message === '';
    input.setAttribute('aria-invalid', String(message !== ''));
  }
}
