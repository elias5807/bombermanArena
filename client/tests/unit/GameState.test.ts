import { describe, expect, it } from 'vitest';
import type { PlayerStateDTO } from '@shared/protocol/messages';
import type { AppEvents } from '../../src/core/AppEvents';
import { EventBus } from '../../src/core/EventBus';
import { GameState } from '../../src/state/GameState';

type GameOver = AppEvents['state:gameOver'];

const SCORES = [{ playerId: 'p1', score: 50 }];

/** Un état branché sur un bus neuf, et la liste des fins de partie qu'il publie. */
function setup() {
  // Un abonné qui échoue fait échouer le test, au lieu d'être signalé dans la console.
  const bus = new EventBus<AppEvents>((error) => {
    throw error;
  });
  const state = new GameState(bus);
  const gameOvers: GameOver[] = [];
  bus.on('state:gameOver', (result) => gameOvers.push(result));

  return {
    bus,
    state,
    gameOvers,
    joinAs(playerId: string) {
      bus.emit('session:joined', { playerId });
    },
    start(...players: string[]) {
      bus.emit('server:GAME_STARTED', { type: 'GAME_STARTED', players });
    },
    explode(...eliminatedPlayers: string[]) {
      bus.emit('server:BOMB_EXPLODED', {
        type: 'BOMB_EXPLODED',
        bombId: 'b1',
        col: 1,
        row: 1,
        affectedCells: [{ col: 1, row: 1 }],
        eliminatedPlayers,
      });
    },
    over(winnerId: string | null) {
      bus.emit('server:GAME_OVER', { type: 'GAME_OVER', winnerId, scores: SCORES });
    },
    gameState(players: Partial<PlayerStateDTO>[]) {
      bus.emit('server:GAME_STATE', {
        type: 'GAME_STATE',
        players: players.map((player) => ({
          playerId: 'p?',
          col: 1,
          row: 1,
          alive: true,
          ...player,
        })),
      });
    },
  };
}

describe('GameState', () => {
  describe('fin de partie', () => {
    it.each([
      ['victoire : le joueur local gagne', 'p1', 'victory'],
      ['défaite : un autre joueur gagne', 'p2', 'defeat'],
      ['égalité : personne ne survit', null, 'draw'],
    ])('%s', (_cas, winnerId, outcome) => {
      const { gameOvers, joinAs, start, over } = setup();
      joinAs('p1');
      start('p1', 'p2');

      over(winnerId);

      expect(gameOvers).toEqual([{ winnerId, outcome, scores: SCORES }]);
    });

    it('attend le serveur : ni une élimination ni un départ ne finissent la partie', () => {
      const { gameOvers, joinAs, start, explode, gameState } = setup();
      joinAs('p1');
      start('p1', 'p2');

      explode('p2');
      gameState([{ playerId: 'p1' }]);

      expect(gameOvers).toEqual([]);
    });

    it('ignore un GAME_OVER hors partie ou répété', () => {
      const { gameOvers, joinAs, start, over } = setup();
      joinAs('p1');
      over('p1');
      expect(gameOvers).toEqual([]);

      start('p1', 'p2');
      over('p1');
      over('p2');
      expect(gameOvers).toHaveLength(1);
    });

    it('un nouveau GAME_STARTED remet tout à zéro : la partie suivante a sa propre fin', () => {
      const { state, gameOvers, joinAs, start, explode, over } = setup();
      joinAs('p1');
      start('p1', 'p2', 'p3');
      explode('p1');
      over('p2');

      start('p1', 'p3');
      expect(state.players).toEqual([
        { playerId: 'p1', alive: true, score: 0 },
        { playerId: 'p3', alive: true, score: 0 },
      ]);
      expect(state.isLocalPlayerAlive).toBe(true);

      over('p1');
      expect(gameOvers.map(({ outcome }) => outcome)).toEqual(['defeat', 'victory']);
    });

    it('ignore une explosion sans liste de joueurs éliminés', () => {
      const { bus, state, start } = setup();
      start('p1', 'p2');

      bus.emit('server:BOMB_EXPLODED', {
        type: 'BOMB_EXPLODED',
        bombId: 'b1',
        col: 1,
        row: 1,
        affectedCells: [],
      });

      expect(state.players.every(({ alive }) => alive)).toBe(true);
    });
  });

  describe('fin de la connexion', () => {
    it.each(['connection:closed', 'connection:lost'] as const)(
      '%s oublie la session : joueur local et joueurs de la partie',
      (event) => {
        const { bus, state, joinAs, start } = setup();
        joinAs('p1');
        start('p1', 'p2');

        bus.emit(event);

        expect(state.localPlayerId).toBeNull();
        expect(state.players).toEqual([]);
        expect(state.isLocalPlayerAlive).toBe(false);
      },
    );

    it('pas de fausse fin de partie dans le salon suivant, après avoir quitté en pleine partie', () => {
      const { bus, gameOvers, joinAs, start, gameState, over } = setup();
      joinAs('p1');
      start('p1', 'p2');
      bus.emit('connection:closed');

      // Nouvelle connexion, nouvel identifiant : seul dans le salon, comme l'annonce le serveur.
      joinAs('p3');
      gameState([{ playerId: 'p3' }]);
      over('p1');

      expect(gameOvers).toEqual([]);
    });
  });

  describe('joueur local', () => {
    it('id local inconnu : le survivant gagne, jamais « victoire »', () => {
      const { state, gameOvers, start, over } = setup();
      start('p1', 'p2');

      over('p1');

      expect(state.localPlayerId).toBeNull();
      expect(gameOvers).toEqual([{ winnerId: 'p1', outcome: 'defeat', scores: SCORES }]);
    });

    it('retient le dernier identifiant annoncé par session:joined', () => {
      const { state, gameOvers, joinAs, start, over } = setup();
      joinAs('p1');
      joinAs('p2');
      start('p1', 'p2');

      over('p2');

      expect(state.localPlayerId).toBe('p2');
      expect(gameOvers).toEqual([{ winnerId: 'p2', outcome: 'victory', scores: SCORES }]);
    });

    it('isLocalPlayerAlive : faux hors partie, vrai en jeu, faux une fois éliminé', () => {
      const { state, joinAs, start, explode } = setup();
      expect(state.isLocalPlayerAlive).toBe(false);
      joinAs('p1');
      expect(state.isLocalPlayerAlive).toBe(false);

      start('p1', 'p2', 'p3');
      expect(state.isLocalPlayerAlive).toBe(true);

      explode('p1');
      expect(state.isLocalPlayerAlive).toBe(false);
    });

    it("isLocalPlayerAlive est faux quand le joueur local n'est pas dans la partie", () => {
      const { state, joinAs, start } = setup();
      joinAs('p9');

      start('p1', 'p2');

      expect(state.isLocalPlayerAlive).toBe(false);
    });
  });

  describe('joueurs', () => {
    it('donne les joueurs du GAME_STATE, avec leur nom, dans son ordre', () => {
      const { state, start, gameState } = setup();
      start('p1', 'p2');

      gameState([
        { playerId: 'p2', name: 'Bob' },
        { playerId: 'p1', name: 'Alice', alive: false },
      ]);

      expect(state.players).toEqual([
        { playerId: 'p2', name: 'Bob', alive: true, score: 0 },
        { playerId: 'p1', name: 'Alice', alive: false, score: 0 },
      ]);
    });

    it("garde le nom connu d'un joueur quand un GAME_STATE ne le redonne pas", () => {
      const { state, start, gameState, explode } = setup();
      start('p1', 'p2', 'p3');
      gameState([
        { playerId: 'p1', name: 'Alice' },
        { playerId: 'p2', name: 'Bob' },
        { playerId: 'p3', name: 'Chloé' },
      ]);
      explode('p2');

      gameState([{ playerId: 'p1' }, { playerId: 'p2', alive: false }]);

      expect(state.players).toEqual([
        { playerId: 'p1', name: 'Alice', alive: true, score: 0 },
        { playerId: 'p2', name: 'Bob', alive: false, score: 0 },
      ]);
    });

    it("n'ajoute pas un joueur inconnu éliminé par une explosion", () => {
      const { state, start, explode } = setup();
      start('p1', 'p2');

      explode('p9');

      expect(state.players.map(({ playerId }) => playerId)).toEqual(['p1', 'p2']);
    });
  });
});
