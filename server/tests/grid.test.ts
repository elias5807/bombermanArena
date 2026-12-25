import { describe, expect, it } from 'vitest';
import { DEFAULT_COLUMNS, DEFAULT_ROWS, generateGrid, isWalkable } from '../src/game/grid.js';

const [EMPTY, WALL, BRICK] = [0, 1, 2];

/** Carte où chaque case qui peut recevoir une brique en a une. */
const fullGrid = () => generateGrid(DEFAULT_COLUMNS, DEFAULT_ROWS, () => 0);

describe('generateGrid', () => {
  it('entoure la carte de murs et place un pilier une case sur deux', () => {
    const map = fullGrid();

    expect(map).toHaveLength(DEFAULT_ROWS);
    map.forEach((cells, row) => {
      expect(cells).toHaveLength(DEFAULT_COLUMNS);
      cells.forEach((cell, col) => {
        const isBorder =
          row === 0 || row === DEFAULT_ROWS - 1 || col === 0 || col === DEFAULT_COLUMNS - 1;
        const isPillar = row % 2 === 0 && col % 2 === 0;
        expect(cell === WALL, `case ${col}, ${row}`).toBe(isBorder || isPillar);
      });
    });
  });

  it('laisse chaque joueur sortir de son coin, même quand les briques sont partout', () => {
    const map = fullGrid();
    const [right, bottom] = [DEFAULT_COLUMNS - 2, DEFAULT_ROWS - 2];

    for (const [col, row, dCol, dRow] of [
      [1, 1, 1, 1],
      [right, 1, -1, 1],
      [1, bottom, 1, -1],
      [right, bottom, -1, -1],
    ] as const) {
      expect([map[row]![col], map[row]![col + dCol], map[row + dRow]![col]]).toEqual([
        EMPTY,
        EMPTY,
        EMPTY,
      ]);
    }
    expect(map[5]![5]).toBe(BRICK);
  });

  it('ne met aucune brique si le tirage n’en donne pas', () => {
    expect(generateGrid(DEFAULT_COLUMNS, DEFAULT_ROWS, () => 0.99).flat()).not.toContain(BRICK);
  });
});

describe('isWalkable', () => {
  const map = [
    [EMPTY, WALL],
    [BRICK, EMPTY],
  ];

  it.each([
    [0, 0, true],
    [1, 0, false],
    [0, 1, false],
    [-1, 0, false],
    [0, -1, false],
    [2, 0, false],
    [0, 2, false],
  ])('case (%i, %i) : %s', (col, row, expected) => {
    expect(isWalkable(map, col, row)).toBe(expected);
  });

  it('refuse une case où se trouve une bombe', () => {
    expect(isWalkable(map, 1, 1, (col, row) => col === 1 && row === 1)).toBe(false);
  });
});
