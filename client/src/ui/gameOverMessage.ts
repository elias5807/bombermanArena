import type { AppEventBus, AppEvents } from '../core/AppEvents';
import type { PlayerInfo } from '../state/GameState';
import { MIN_PLAYERS_TO_START } from './lobbyList';

type GameOver = AppEvents['state:gameOver'];

/** Ce qu'il faut savoir d'un joueur pour nommer le gagnant. */
type NamedPlayer = Pick<PlayerInfo, 'playerId' | 'name'>;

/** Texte de l'encart de fin de partie. */
export interface GameOverText {
  title: string;
  message: string;
}

/**
 * Texte à afficher pour une fin de partie, vue par le joueur local. Le nom du
 * gagnant est cherché dans `players` ; à afficher avec `textContent`, car il
 * vient d'un autre joueur.
 */
export function describeGameOver(
  { winnerId, outcome }: Pick<GameOver, 'winnerId' | 'outcome'>,
  players: readonly NamedPlayer[],
): GameOverText {
  switch (outcome) {
    case 'victory':
      return { title: 'Victoire !', message: 'Vous êtes le dernier joueur en vie.' };
    case 'draw':
      return { title: 'Égalité', message: "Aucun joueur n'a survécu." };
    case 'defeat': {
      const winnerName = players.find((player) => player.playerId === winnerId)?.name;
      return {
        title: 'Défaite',
        message: winnerName
          ? `${winnerName} remporte la partie.`
          : 'Un autre joueur remporte la partie.',
      };
    }
  }
}

/** Lignes des scores, du meilleur au plus faible : `Bob : 250 points`. */
export function describeScores(
  scores: GameOver['scores'],
  players: readonly NamedPlayer[],
): string[] {
  return [...scores]
    .sort((a, b) => b.score - a.score)
    .map(({ playerId, score }) => {
      const name = players.find((player) => player.playerId === playerId)?.name ?? 'Joueur inconnu';
      return `${name} : ${score} point${score > 1 ? 's' : ''}`;
    });
}

/**
 * Encart de fin de partie, par-dessus le plateau : affiché à `state:gameOver` avec le
 * texte de `describeGameOver` et les scores, masqué au `server:GAME_STARTED` suivant.
 *
 * « Rejouer » publie `input:start`. Il attend qu'il reste assez de joueurs, d'après le dernier
 * `server:LOBBY_STATUS`, car le serveur refuserait la partie.
 */
export class GameOverPanel {
  private readonly panel: HTMLDivElement;
  private readonly unsubscribers: (() => void)[];

  /** @param container Élément qui reçoit l'encart (le conteneur du plateau). */
  constructor(
    container: HTMLElement,
    bus: AppEventBus,
    state: { readonly players: readonly NamedPlayer[] },
  ) {
    this.panel = container.appendChild(document.createElement('div'));
    this.panel.className = 'game-over hidden';
    const title = this.panel.appendChild(document.createElement('h2'));
    const text = this.panel.appendChild(document.createElement('p'));
    const scoreList = this.panel.appendChild(document.createElement('ul'));
    const replayButton = this.panel.appendChild(document.createElement('button'));
    replayButton.className = 'btn primary';
    replayButton.addEventListener('click', () => bus.emit('input:start'));
    const updateReplay = (playerCount: number) => {
      replayButton.disabled = playerCount < MIN_PLAYERS_TO_START;
      replayButton.textContent = replayButton.disabled ? "En attente d'un autre joueur" : 'Rejouer';
    };
    updateReplay(0);

    this.unsubscribers = [
      bus.on('state:gameOver', (result) => {
        const { title: titleText, message } = describeGameOver(result, state.players);
        title.textContent = titleText;
        text.textContent = message;
        scoreList.replaceChildren(
          ...describeScores(result.scores, state.players).map((line) => {
            const item = document.createElement('li');
            item.textContent = line;
            return item;
          }),
        );
        this.panel.classList.remove('hidden');
      }),
      bus.on('server:LOBBY_STATUS', ({ players }) => updateReplay(players.length)),
      bus.on('server:GAME_STARTED', () => this.panel.classList.add('hidden')),
    ];
  }

  /** Se désabonne du bus et retire l'encart. */
  dispose(): void {
    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.panel.remove();
  }
}
