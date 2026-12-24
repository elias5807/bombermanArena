import type { RoomSummary, RoomVisibility } from '@shared/protocol/messages';
import type { AppEventBus } from '../core/AppEvents';

/** Pseudo envoyé quand le champ est laissé vide. */
export const DEFAULT_PLAYER_NAME = 'Manifestant';

/** Intervalle entre deux demandes de la liste des parties publiques, tant qu'elle est affichée. */
export const ROOM_LIST_INTERVAL_MS = 2000;

/** Fragment des liens d'invitation, écrit par le serveur (`connectionManager.ts`). */
const INVITE_FRAGMENT = /#partie=([a-z0-9]+)/i;

/** Le code que porte un lien d'invitation (ou son seul fragment), `null` s'il n'en a pas. */
export function readInviteCode(link: string): string | null {
  return INVITE_FRAGMENT.exec(link)?.[1].toUpperCase() ?? null;
}

/** Les étapes de l'écran de connexion, dont une seule est visible à la fois. */
export type RoomStep = 'menu' | 'host' | 'join';

export interface RoomMenuOptions {
  /**
   * Se connecte au serveur d'un lien d'invitation, si c'est un autre que le serveur actuel. La
   * promesse se résout une fois l'essai terminé, réussi ou non.
   */
  followLink?: (link: string) => Promise<void>;
}

/** Les éléments de l'écran de connexion que `RoomMenu` affiche ou écoute. */
export interface RoomMenuElements {
  /** Contient toutes les étapes, leurs boutons « Retour » et leurs choix publique ou privée. */
  actions: HTMLFieldSetElement;
  pseudoInput: HTMLInputElement;
  steps: Readonly<Record<RoomStep, HTMLElement>>;
  openHostButton: HTMLButtonElement;
  openJoinButton: HTMLButtonElement;
  createButton: HTMLButtonElement;
  publicRooms: HTMLElement;
  roomList: HTMLUListElement;
  noRoom: HTMLElement;
  privateRoom: HTMLElement;
  codeInput: HTMLInputElement;
  joinCodeButton: HTMLButtonElement;
}

/**
 * Choix de la partie, sur l'écran de connexion :
 *
 * - « Héberger » : publique ou privée, puis « Créer la partie » publie `input:host` ;
 * - « Rejoindre » : une partie publique dans la liste, ou une partie privée avec son code (ou son
 *   lien). Les deux publient `input:join`.
 *
 * Le menu ne change pas d'écran : `ScreenNavigator` affiche le salon quand le serveur accepte. En
 * cas de refus, l'étape reste affichée pour un nouvel essai. Il vit aussi longtemps que la page.
 */
export class RoomMenu {
  private readonly elements: RoomMenuElements;
  private readonly bus: AppEventBus;
  private readonly followLink: RoomMenuOptions['followLink'];
  private step: RoomStep = 'menu';
  private open = false;
  private refreshTimer: ReturnType<typeof setInterval> | undefined;
  /** Dernière liste affichée : la redessiner à l'identique ferait perdre le focus du clavier. */
  private displayedRooms = '';

  constructor(elements: RoomMenuElements, bus: AppEventBus, { followLink }: RoomMenuOptions = {}) {
    this.elements = elements;
    this.bus = bus;
    this.followLink = followLink;

    bus.on('connection:opened', () => this.setOpen(true));
    bus.on('connection:closed', () => this.setOpen(false));
    bus.on('connection:lost', () => this.setOpen(false));
    bus.on('server:ROOM_JOINED', () => this.show('menu'));
    bus.on('server:ROOM_LIST', ({ rooms }) => this.renderRooms(rooms));

    elements.openHostButton.addEventListener('click', () => this.show('host'));
    elements.openJoinButton.addEventListener('click', () => this.show('join'));
    for (const button of Array.from(elements.actions.querySelectorAll('.btn-back'))) {
      button.addEventListener('click', () => this.show('menu'));
    }
    elements.createButton.addEventListener('click', () =>
      bus.emit('input:host', {
        playerName: this.playerName,
        visibility: this.chosen('host-visibility'),
      }),
    );
    for (const radio of this.radios('join-visibility')) {
      radio.addEventListener('change', () => this.show('join'));
    }
    elements.joinCodeButton.addEventListener('click', () => void this.joinWithCode());
    elements.codeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        elements.joinCodeButton.click();
      }
    });
    elements.pseudoInput.addEventListener('keydown', (event) => {
      // Invité par un lien : il ne reste que le pseudo à donner.
      if (event.key === 'Enter' && this.step === 'join' && elements.codeInput.value) {
        elements.joinCodeButton.click();
      }
    });
    this.renderRooms([]);
    this.show('menu');
  }

  /** Prépare l'entrée dans la partie `code`, ouverte par un lien d'invitation. */
  openInvite(code: string): void {
    for (const radio of this.radios('join-visibility')) {
      radio.checked = radio.value === 'private';
    }
    this.elements.codeInput.value = code;
    this.show('join');
    this.elements.pseudoInput.focus();
  }

  private get playerName(): string {
    return this.elements.pseudoInput.value.trim() || DEFAULT_PLAYER_NAME;
  }

  private radios(name: string): HTMLInputElement[] {
    return Array.from(
      this.elements.actions.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`),
    );
  }

  private chosen(name: string): RoomVisibility {
    const isPrivate = this.radios(name).some((radio) => radio.checked && radio.value === 'private');
    return isPrivate ? 'private' : 'public';
  }

  private setOpen(open: boolean): void {
    this.open = open;
    this.updateRefresh();
  }

  private show(step: RoomStep): void {
    this.step = step;
    const { steps, publicRooms, privateRoom } = this.elements;
    for (const [name, element] of Object.entries(steps)) {
      element.hidden = name !== step;
    }
    const isPrivate = this.chosen('join-visibility') === 'private';
    publicRooms.hidden = isPrivate;
    privateRoom.hidden = !isPrivate;
    this.updateRefresh();
  }

  /** Demande la liste tout de suite puis régulièrement, seulement tant qu'elle est affichée. */
  private updateRefresh(): void {
    clearInterval(this.refreshTimer);
    if (this.open && this.step === 'join' && !this.elements.publicRooms.hidden) {
      this.bus.emit('input:listRooms');
      this.refreshTimer = setInterval(
        () => this.bus.emit('input:listRooms'),
        ROOM_LIST_INTERVAL_MS,
      );
    }
  }

  private async joinWithCode(): Promise<void> {
    const { codeInput } = this.elements;
    const linkCode = readInviteCode(codeInput.value);
    const code = linkCode ?? codeInput.value.trim().toUpperCase();
    if (!code) {
      codeInput.focus();
      return;
    }
    if (linkCode && this.followLink) {
      await this.followLink(codeInput.value);
      // Serveur du lien injoignable : `ConnectionStatus` l'a déjà dit.
      if (!this.open) {
        return;
      }
    }
    this.join(code);
  }

  private join(code: string): void {
    this.bus.emit('input:join', { playerName: this.playerName, code });
  }

  /** Les pseudos viennent des autres joueurs : ils passent par `textContent`. */
  private renderRooms(rooms: readonly RoomSummary[]): void {
    const { roomList, noRoom } = this.elements;
    const content = JSON.stringify(rooms);
    if (content === this.displayedRooms) {
      return;
    }
    this.displayedRooms = content;
    noRoom.hidden = rooms.length > 0;
    roomList.replaceChildren(
      ...rooms.map(({ code, hostName, playerCount, maxPlayers }) => {
        const item = document.createElement('li');
        const button = item.appendChild(document.createElement('button'));
        button.appendChild(document.createElement('span')).textContent = `Partie de ${hostName}`;
        button.appendChild(document.createElement('span')).textContent =
          `${playerCount}/${maxPlayers}`;
        button.addEventListener('click', () => this.join(code));
        return item;
      }),
    );
  }
}
