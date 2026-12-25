import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from '@bomberman-area/shared';
import {
  BOMB_FUSE_MS,
  GameEngine,
  MAX_BOMBS,
  MAX_RANGE,
  MIN_MOVE_INTERVAL_MS,
  START_BOMBS,
  START_RANGE,
} from '../src/game/GameEngine.js';
import { BONUS_DROP_CHANCE } from '../src/game/BonusField.js';
import { CELL_BRICK } from '../src/game/grid.js';

/** Un joueur sans connexion : garde les messages que le moteur lui envoie. */
function inbox() {
  const messages: ServerMessage[] = [];
  return { messages, send: (message: ServerMessage) => void messages.push(message) };
}

/** Envoi d'un joueur dont les messages n'intéressent pas le test. */
const ignore = () => {};

describe('GameEngine', () => {
  it('ajoute des joueurs et leur attribue un identifiant et un spawn', () => {
    const engine = new GameEngine();
    const p1 = engine.addPlayer(ignore, 'Alice');
    const p2 = engine.addPlayer(ignore, 'Bob');

    expect(p1).toBeTruthy();
    expect(p2).toBeTruthy();
    expect(engine.getPlayersCount()).toBe(2);

    const player1 = engine.getPlayer(p1!);
    const player2 = engine.getPlayer(p2!);

    expect(player1?.col).toBe(1);
    expect(player1?.row).toBe(1);
    expect(player2?.col).toBe(engine.columns - 2);
    expect(player2?.row).toBe(1);
  });

  it('valide les déplacements et bloque les collisions avec les murs', () => {
    const engine = new GameEngine();
    const p1 = engine.addPlayer(ignore, 'Alice')!;
    engine.addPlayer(ignore, 'Bob');
    engine.startGame();

    // Déplacement vers le haut (bloqué par le mur du haut en row 0)
    const movedUp = engine.movePlayer(p1, 'up');
    expect(movedUp).toBe(false);
    expect(engine.getPlayer(p1)?.row).toBe(1);

    // Déplacement vers la gauche (bloqué par le mur de gauche en col 0)
    const movedLeft = engine.movePlayer(p1, 'left');
    expect(movedLeft).toBe(false);
    expect(engine.getPlayer(p1)?.col).toBe(1);
  });

  it('pose une bombe et diffuse BOMB_PLACED', () => {
    const engine = new GameEngine();
    const p1 = engine.addPlayer(ignore, 'Alice')!;
    engine.addPlayer(ignore, 'Bob');
    engine.startGame();

    const placed = engine.placeBomb(p1);
    expect(placed).toBe(true);

    // Impossible de poser une 2ème bombe sur la même case
    const placedAgain = engine.placeBomb(p1);
    expect(placedAgain).toBe(false);
  });
});

describe('règles de jeu', () => {
  let engine: GameEngine;
  let aliceInbox: ReturnType<typeof inbox>;
  let alice: string;
  let bob: string;
  /** Prochains tirages au sort. Ensuite, le hasard ne donne ni brique ni bonus. */
  let draws: number[];

  /** Messages d'un type donné reçus par Alice. */
  function received<T extends ServerMessage['type']>(type: T) {
    return aliceInbox.messages.filter(
      (message): message is Extract<ServerMessage, { type: T }> => message.type === type,
    );
  }

  function place(playerId: string, col: number, row: number): void {
    Object.assign(engine.getPlayer(playerId)!, { col, row });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    draws = [];
    engine = new GameEngine(undefined, undefined, () => draws.shift() ?? 0.99);
    aliceInbox = inbox();
    alice = engine.addPlayer(aliceInbox.send, 'Alice')!;
    bob = engine.addPlayer(ignore, 'Bob')!;
    engine.startGame();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('cadence des déplacements', () => {
    it("ne traite qu'un déplacement d'une rafale", () => {
      const moves = Array.from({ length: 1000 }, (_, i) =>
        engine.movePlayer(alice, i % 2 === 0 ? 'right' : 'left'),
      );

      expect(moves.filter(Boolean)).toHaveLength(1);
      expect(received('POSITION_UPDATED')).toHaveLength(1);
    });

    it('accepte un nouveau déplacement une fois le délai écoulé', () => {
      engine.movePlayer(alice, 'right');
      vi.advanceTimersByTime(MIN_MOVE_INTERVAL_MS - 1);
      expect(engine.movePlayer(alice, 'right')).toBe(false);

      vi.advanceTimersByTime(1);
      expect(engine.movePlayer(alice, 'right')).toBe(true);
      expect(engine.getPlayer(alice)?.col).toBe(3);
    });

    it('ne pénalise ni un déplacement bloqué, ni les autres joueurs', () => {
      expect(engine.movePlayer(alice, 'up')).toBe(false);
      expect(engine.movePlayer(alice, 'right')).toBe(true);
      expect(engine.movePlayer(bob, 'left')).toBe(true);
    });
  });

  describe('bombes', () => {
    it('limite le nombre de bombes actives par joueur', () => {
      for (let i = 0; i < START_BOMBS; i++) {
        place(alice, 1 + i, 1);
        expect(engine.placeBomb(alice)).toBe(true);
      }
      place(alice, 5, 1);

      expect(engine.placeBomb(alice)).toBe(false);
      expect(engine.placeBomb(bob)).toBe(true);
    });

    it("rend sa bombe au joueur après l'explosion", () => {
      engine.placeBomb(alice);
      place(alice, 5, 5);
      vi.advanceTimersByTime(BOMB_FUSE_MS);

      expect(engine.placeBomb(alice)).toBe(true);
    });

    it('bloque le passage', () => {
      place(bob, 2, 1);
      engine.placeBomb(bob);

      expect(engine.movePlayer(alice, 'right')).toBe(false);
    });

    it('explose à la fin de la mèche, pas avant', () => {
      engine.placeBomb(alice);
      vi.advanceTimersByTime(BOMB_FUSE_MS - 1);
      expect(received('BOMB_EXPLODED')).toHaveLength(0);

      vi.advanceTimersByTime(1);
      expect(received('BOMB_EXPLODED')).toHaveLength(1);
    });

    it("n'explose pas dans la partie suivante", () => {
      engine.placeBomb(alice);
      engine.removePlayer(bob);
      engine.addPlayer(ignore, 'Chloé');
      engine.startGame();
      vi.advanceTimersByTime(BOMB_FUSE_MS);

      expect(received('BOMB_EXPLODED')).toHaveLength(0);
      expect(engine.placeBomb(alice)).toBe(true);
    });
  });

  describe('explosions', () => {
    function explodeAt(col: number, row: number) {
      place(alice, col, row);
      engine.placeBomb(alice);
      place(alice, 13, 11);
      vi.advanceTimersByTime(BOMB_FUSE_MS);
      return received('BOMB_EXPLODED').at(-1)!;
    }

    it('souffle sur deux cases, sans traverser les murs', () => {
      // Dans le coin, le souffle ne part que vers la droite et vers le bas.
      const { affectedCells } = explodeAt(1, 1);

      expect(affectedCells).toHaveLength(5);
      expect(affectedCells).toEqual(
        expect.arrayContaining([
          { col: 1, row: 1 },
          { col: 2, row: 1 },
          { col: 3, row: 1 },
          { col: 1, row: 2 },
          { col: 1, row: 3 },
        ]),
      );
    });

    it('détruit la première brique, qui protège la suivante, et rapporte 50 points', () => {
      engine.map[5]![6] = CELL_BRICK;
      engine.map[5]![7] = CELL_BRICK;

      expect(explodeAt(5, 5).destroyedBricks).toEqual([{ col: 6, row: 5 }]);
      expect(engine.map[5]![6]).toBe(0);
      expect(engine.map[5]![7]).toBe(2);
      expect(engine.getPlayer(alice)?.score).toBe(50);
      expect(received('BOMB_EXPLODED').at(-1)?.scores).toEqual([
        { playerId: alice, score: 50 },
        { playerId: bob, score: 0 },
      ]);
    });

    it('élimine un adversaire touché et rapporte 200 points', () => {
      place(bob, 7, 5);

      expect(explodeAt(5, 5).eliminatedPlayers).toEqual([bob]);
      expect(engine.getPlayer(bob)?.alive).toBe(false);
      expect(engine.getPlayer(alice)?.score).toBe(200);
    });

    it('épargne un joueur hors de portée', () => {
      place(bob, 8, 5);

      expect(explodeAt(5, 5).eliminatedPlayers).toEqual([]);
      expect(engine.getPlayer(bob)?.alive).toBe(true);
    });

    it('élimine aussi le poseur, sans lui donner de points', () => {
      engine.placeBomb(alice);
      vi.advanceTimersByTime(BOMB_FUSE_MS);

      expect(engine.getPlayer(alice)).toMatchObject({ alive: false, score: 0 });
    });

    describe('en chaîne', () => {
      /** Alice puis Bob posent chacun une bombe, une seconde après l'autre, puis s'éloignent. */
      function placeTwo(first: [number, number], second: [number, number]): void {
        place(alice, ...first);
        engine.placeBomb(alice);
        place(alice, 13, 11);
        vi.advanceTimersByTime(1000);
        place(bob, ...second);
        engine.placeBomb(bob);
        place(bob, 1, 11);
        vi.advanceTimersByTime(BOMB_FUSE_MS - 1000);
      }

      it('une bombe touchée par un souffle explose aussitôt, et une seule fois', () => {
        placeTwo([5, 5], [7, 5]);
        expect(received('BOMB_EXPLODED').map(({ col }) => col)).toEqual([5, 7]);

        vi.advanceTimersByTime(BOMB_FUSE_MS);
        expect(received('BOMB_EXPLODED')).toHaveLength(2);
        expect(vi.getTimerCount()).toBe(0);
      });

      it('une bombe hors de portée attend son tour', () => {
        placeTwo([5, 5], [8, 5]);
        expect(received('BOMB_EXPLODED')).toHaveLength(1);

        vi.advanceTimersByTime(1000);
        expect(received('BOMB_EXPLODED')).toHaveLength(2);
      });

      it('la partie ne finit qu’après toute la chaîne : deux joueurs touchés, c’est une égalité', () => {
        place(alice, 5, 5);
        engine.placeBomb(alice);
        place(bob, 7, 5);
        engine.placeBomb(bob);
        place(alice, 3, 5); // touchée par la première bombe seulement
        place(bob, 9, 5); // touché par la seconde seulement
        vi.advanceTimersByTime(BOMB_FUSE_MS);

        expect(received('GAME_OVER')).toEqual([expect.objectContaining({ winnerId: null })]);
        expect(aliceInbox.messages.slice(-3).map(({ type }) => type)).toEqual([
          'BOMB_EXPLODED',
          'BOMB_EXPLODED',
          'GAME_OVER',
        ]);
      });
    });

    it('empêche un joueur éliminé de jouer', () => {
      engine.placeBomb(alice);
      vi.advanceTimersByTime(BOMB_FUSE_MS);

      expect(engine.movePlayer(alice, 'right')).toBe(false);
      expect(engine.placeBomb(alice)).toBe(false);
    });
  });

  describe('bonus', () => {
    /** Tirages d'une brique qui laisse un bonus : le premier dit qu'il y en a un, le second lequel. */
    const BOMB_DRAWS = [0, 0];
    const RANGE_DRAWS = [0, 0.5];

    /** Alice fait sauter la brique (6, 5), à l'abri. */
    function destroyBrick(): void {
      engine.map[5]![6] = CELL_BRICK;
      place(alice, 5, 5);
      engine.placeBomb(alice);
      place(alice, 13, 11);
      vi.advanceTimersByTime(BOMB_FUSE_MS);
    }

    /** Alice marche sur la case (6, 5). */
    function walkOnBonus(): void {
      place(alice, 5, 5);
      vi.advanceTimersByTime(MIN_MOVE_INTERVAL_MS);
      expect(engine.movePlayer(alice, 'right')).toBe(true);
    }

    it.each([
      ['bomb', BOMB_DRAWS],
      ['range', RANGE_DRAWS],
    ])("une brique détruite peut laisser un bonus « %s », annoncé après l'explosion", (kind, d) => {
      draws = [...d];
      destroyBrick();

      expect(received('BONUS_SPAWNED')).toEqual([
        { type: 'BONUS_SPAWNED', bonusId: expect.any(String), kind, col: 6, row: 5 },
      ]);
      expect(aliceInbox.messages.slice(-2).map(({ type }) => type)).toEqual([
        'BOMB_EXPLODED',
        'BONUS_SPAWNED',
      ]);
    });

    it("la plupart des briques n'en laissent pas", () => {
      draws = [BONUS_DROP_CHANCE];
      destroyBrick();

      expect(received('BONUS_SPAWNED')).toEqual([]);
    });

    it('un joueur le ramasse en marchant dessus, une seule fois', () => {
      draws = [...BOMB_DRAWS];
      destroyBrick();
      const { bonusId } = received('BONUS_SPAWNED')[0]!;
      expect(engine.buildGameState().bonuses).toMatchObject([{ bonusId }]);

      walkOnBonus();
      walkOnBonus();

      expect(received('BONUS_COLLECTED')).toEqual([
        { type: 'BONUS_COLLECTED', bonusId, playerId: alice },
      ]);
      expect(engine.buildGameState().bonuses).toEqual([]);
    });

    it('« bomb » permet de poser une bombe de plus, à celui qui le ramasse', () => {
      draws = [...BOMB_DRAWS];
      destroyBrick();
      walkOnBonus();

      expect(engine.placeBomb(alice)).toBe(true);
      place(alice, 5, 5);
      expect(engine.placeBomb(alice)).toBe(true);
      place(alice, 5, 7);
      expect(engine.placeBomb(alice)).toBe(false);
      expect(engine.getPlayer(bob)).toMatchObject({ maxBombs: START_BOMBS });
    });

    it('« range » allonge le souffle des bombes posées ensuite', () => {
      draws = [...RANGE_DRAWS];
      destroyBrick();
      place(alice, 5, 5);
      engine.placeBomb(alice);
      walkOnBonus();
      place(alice, 13, 11);
      vi.advanceTimersByTime(BOMB_FUSE_MS);
      const rightReach = () =>
        Math.max(
          ...received('BOMB_EXPLODED')
            .at(-1)!
            .affectedCells.map(({ col }) => col),
        );
      // Posée avant le ramassage : la bombe garde la portée de départ.
      expect(rightReach()).toBe(5 + START_RANGE);

      place(alice, 5, 5);
      engine.placeBomb(alice);
      place(alice, 13, 11);
      vi.advanceTimersByTime(BOMB_FUSE_MS);
      expect(rightReach()).toBe(5 + START_RANGE + 1);
    });

    it.each([
      ['maxBombs', MAX_BOMBS, BOMB_DRAWS],
      ['range', MAX_RANGE, RANGE_DRAWS],
    ] as const)('%s ne dépasse pas %i', (stat, max, d) => {
      engine.getPlayer(alice)![stat] = max;
      draws = [...d];
      destroyBrick();
      walkOnBonus();

      expect(received('BONUS_COLLECTED')).toHaveLength(1);
      expect(engine.getPlayer(alice)![stat]).toBe(max);
    });

    it('une nouvelle partie repart sans bonus, ni sur la carte ni chez les joueurs', () => {
      draws = [...BOMB_DRAWS];
      destroyBrick();
      Object.assign(engine.getPlayer(alice)!, { maxBombs: MAX_BOMBS, range: MAX_RANGE });
      engine.removePlayer(bob);
      engine.addPlayer(ignore, 'Chloé');

      engine.startGame();

      expect(engine.buildGameState().bonuses).toEqual([]);
      expect(engine.getPlayer(alice)).toMatchObject({ maxBombs: START_BOMBS, range: START_RANGE });
    });

    it("une explosion qui finit la partie n'en laisse pas", () => {
      draws = [...BOMB_DRAWS];
      place(bob, 5, 6);
      destroyBrick();

      expect(engine.phase).toBe('over');
      expect(received('BONUS_SPAWNED')).toEqual([]);
    });
  });

  describe('phases de la partie', () => {
    it('refuse de jouer dans le salon', () => {
      const lobby = new GameEngine();
      const player = lobby.addPlayer(ignore, 'Alice')!;

      expect(lobby.phase).toBe('lobby');
      expect(lobby.movePlayer(player, 'right')).toBe(false);
      expect(lobby.placeBomb(player)).toBe(false);
    });

    it('refuse de lancer une partie seul', () => {
      const lobby = new GameEngine();
      lobby.addPlayer(ignore, 'Alice');

      expect(lobby.startGame()).toBe(false);
      expect(lobby.phase).toBe('lobby');
    });

    it('ne relance pas une partie en cours', () => {
      engine.movePlayer(alice, 'right');

      expect(engine.startGame()).toBe(false);
      expect(engine.getPlayer(alice)?.col).toBe(2);
    });

    it('refuse un joueur en pleine partie, sans la perturber', () => {
      expect(engine.joinRefusal).toBe('game_in_progress');
      expect(engine.addPlayer(ignore, 'Chloé')).toBeNull();
      expect(engine.getPlayersCount()).toBe(2);
      expect(received('GAME_STARTED')).toHaveLength(1);
    });

    it('lance la partie à 4 joueurs', () => {
      const lobby = new GameEngine();
      for (const name of ['A', 'B', 'C', 'D']) {
        lobby.addPlayer(ignore, name);
      }

      expect(lobby.phase).toBe('playing');
    });

    it('donne au nouveau venu une case de départ libre', () => {
      const lobby = new GameEngine();
      const first = lobby.addPlayer(ignore, 'A')!;
      lobby.addPlayer(ignore, 'B');
      lobby.addPlayer(ignore, 'C');
      lobby.removePlayer(first);
      lobby.addPlayer(ignore, 'D');

      const cells = lobby.buildGameState().players.map(({ col, row }) => `${col},${row}`);
      expect(new Set(cells).size).toBe(3);
    });
  });

  describe('fin de partie', () => {
    /** Alice élimine Bob, à l'abri. */
    function eliminateBob(): void {
      place(alice, 5, 5);
      engine.placeBomb(alice);
      place(alice, 13, 11);
      place(bob, 7, 5);
      vi.advanceTimersByTime(BOMB_FUSE_MS);
    }

    it("annonce le vainqueur et les scores, après l'explosion", () => {
      eliminateBob();

      expect(engine.phase).toBe('over');
      expect(received('GAME_OVER')).toEqual([
        {
          type: 'GAME_OVER',
          winnerId: alice,
          scores: [
            { playerId: alice, score: 200 },
            { playerId: bob, score: 0 },
          ],
        },
      ]);
      expect(aliceInbox.messages.slice(-2).map(({ type }) => type)).toEqual([
        'BOMB_EXPLODED',
        'GAME_OVER',
      ]);
    });

    it('annonce une égalité si les derniers joueurs meurent ensemble', () => {
      place(bob, 2, 1);
      engine.placeBomb(alice);
      vi.advanceTimersByTime(BOMB_FUSE_MS);

      expect(received('GAME_OVER')).toMatchObject([{ winnerId: null }]);
    });

    it('fait gagner le dernier joueur quand son adversaire part', () => {
      engine.removePlayer(bob);

      expect(received('GAME_OVER')).toMatchObject([{ winnerId: alice }]);
    });

    it('continue tant que deux joueurs sont en vie', () => {
      const trio = new GameEngine();
      const ids = ['A', 'B', 'C'].map((name) => trio.addPlayer(ignore, name)!);
      trio.startGame();
      trio.removePlayer(ids[0]!);
      expect(trio.phase).toBe('playing');

      trio.removePlayer(ids[1]!);
      expect(trio.phase).toBe('over');
    });

    it('fige le résultat : le vainqueur ne joue plus et une bombe restante ne le tue pas', () => {
      place(bob, 11, 11);
      engine.placeBomb(bob);
      vi.advanceTimersByTime(100);
      place(alice, 12, 11);
      engine.removePlayer(bob);
      vi.advanceTimersByTime(BOMB_FUSE_MS);

      expect(received('BOMB_EXPLODED')).toMatchObject([{ eliminatedPlayers: [] }]);
      expect(engine.getPlayer(alice)?.alive).toBe(true);
      expect(engine.movePlayer(alice, 'left')).toBe(false);
      expect(engine.placeBomb(alice)).toBe(false);
      expect(received('GAME_OVER')).toHaveLength(1);
    });

    it('peut être relancée, scores et joueurs remis à zéro', () => {
      eliminateBob();

      expect(engine.startGame()).toBe(true);
      expect(engine.phase).toBe('playing');
      expect(engine.getPlayer(alice)).toMatchObject({ alive: true, score: 0, col: 1, row: 1 });
      expect(engine.getPlayer(bob)?.alive).toBe(true);
    });

    it('accepte de nouveaux joueurs, sans relancer toute seule à 4', () => {
      eliminateBob();
      expect(engine.addPlayer(ignore, 'Chloé')).not.toBeNull();
      expect(engine.addPlayer(ignore, 'David')).not.toBeNull();
      expect(engine.phase).toBe('over');

      expect(engine.joinRefusal).toBe('lobby_full');
      expect(engine.addPlayer(ignore, 'Eve')).toBeNull();
    });

    it('redevient un salon quand tout le monde est parti', () => {
      engine.placeBomb(alice);
      engine.removePlayer(alice);
      engine.removePlayer(bob);

      expect(engine.phase).toBe('lobby');
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
