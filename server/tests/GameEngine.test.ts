import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from '@bomberman-area/shared';
import {
  BOMB_FUSE_MS,
  GameEngine,
  MAX_BOMBS_PER_PLAYER,
  MIN_MOVE_INTERVAL_MS,
} from '../src/game/GameEngine.js';
import type { WebSocket } from 'ws';

function createMockSocket(): WebSocket {
  const messages: string[] = [];
  return {
    readyState: 1, // WebSocket.OPEN
    send: (data: string) => messages.push(data),
    messages,
  } as unknown as WebSocket;
}

describe('GameEngine', () => {
  it('ajoute des joueurs et leur attribue un identifiant et un spawn', () => {
    const engine = new GameEngine();
    const socket1 = createMockSocket();
    const socket2 = createMockSocket();

    const p1 = engine.addPlayer(socket1, 'Alice');
    const p2 = engine.addPlayer(socket2, 'Bob');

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
    const socket = createMockSocket();
    const p1 = engine.addPlayer(socket, 'Alice')!;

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
    const socket = createMockSocket();
    const p1 = engine.addPlayer(socket, 'Alice')!;

    const placed = engine.placeBomb(p1);
    expect(placed).toBe(true);

    // Impossible de poser une 2ème bombe sur la même case
    const placedAgain = engine.placeBomb(p1);
    expect(placedAgain).toBe(false);
  });
});

describe('règles de jeu', () => {
  let engine: GameEngine;
  let socket: WebSocket;
  let alice: string;
  let bob: string;

  /** Messages d'un type donné reçus par Alice. */
  function received<T extends ServerMessage['type']>(type: T) {
    const { messages } = socket as unknown as { messages: string[] };
    return messages
      .map((data) => JSON.parse(data) as ServerMessage)
      .filter((message): message is Extract<ServerMessage, { type: T }> => message.type === type);
  }

  function place(playerId: string, col: number, row: number): void {
    Object.assign(engine.getPlayer(playerId)!, { col, row });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    engine = new GameEngine();
    socket = createMockSocket();
    alice = engine.addPlayer(socket, 'Alice')!;
    bob = engine.addPlayer(createMockSocket(), 'Bob')!;
    engine.startGame();
    // Carte sans brique : seuls la bordure et les piliers restent.
    engine.map = engine.map.map((row) => row.map((cell) => (cell === 2 ? 0 : cell)));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('cadence des déplacements', () => {
    it('ne traite qu\'un déplacement d\'une rafale', () => {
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
      for (let i = 0; i < MAX_BOMBS_PER_PLAYER; i++) {
        place(alice, 1 + i, 1);
        expect(engine.placeBomb(alice)).toBe(true);
      }
      place(alice, 5, 1);

      expect(engine.placeBomb(alice)).toBe(false);
      expect(engine.placeBomb(bob)).toBe(true);
    });

    it('rend sa bombe au joueur après l\'explosion', () => {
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

    it('n\'explose pas dans la partie suivante', () => {
      engine.placeBomb(alice);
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
      engine.map[5]![6] = 2;
      engine.map[5]![7] = 2;

      expect(explodeAt(5, 5).destroyedBricks).toEqual([{ col: 6, row: 5 }]);
      expect(engine.map[5]![6]).toBe(0);
      expect(engine.map[5]![7]).toBe(2);
      expect(engine.getPlayer(alice)?.score).toBe(50);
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

    it('empêche un joueur éliminé de jouer', () => {
      engine.placeBomb(alice);
      vi.advanceTimersByTime(BOMB_FUSE_MS);

      expect(engine.movePlayer(alice, 'right')).toBe(false);
      expect(engine.placeBomb(alice)).toBe(false);
    });
  });
});
