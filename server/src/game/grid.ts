export const DEFAULT_COLUMNS = 15;
export const DEFAULT_ROWS = 13;

/** Contenu d'une case de la carte, tel que `GAME_STATE.map` l'envoie au client. */
export const CELL_FLOOR = 0;
export const CELL_WALL = 1;
export const CELL_BRICK = 2;

/**
 * Tire une carte au sort : bordure et piliers incassables, briques, et les quatre coins dégagés.
 *
 * @param random Tirage entre 0 inclus et 1 exclu : à fixer pour obtenir une carte connue.
 */
export function generateGrid(
  columns = DEFAULT_COLUMNS,
  rows = DEFAULT_ROWS,
  random: () => number = Math.random,
): number[][] {
  const map: number[][] = [];

  for (let r = 0; r < rows; r++) {
    map[r] = [];
    for (let c = 0; c < columns; c++) {
      if (r === 0 || r === rows - 1 || c === 0 || c === columns - 1) {
        map[r][c] = CELL_WALL; // Bordure
      } else if (r % 2 === 0 && c % 2 === 0) {
        map[r][c] = CELL_WALL; // Piliers
      } else {
        // Laisser dégagées les zones de spawn dans les 4 coins
        const isP1Spawn = r < 3 && c < 3;
        const isP2Spawn = r < 3 && c >= columns - 3;
        const isP3Spawn = r >= rows - 3 && c < 3;
        const isP4Spawn = r >= rows - 3 && c >= columns - 3;

        if (!isP1Spawn && !isP2Spawn && !isP3Spawn && !isP4Spawn && random() < 0.35) {
          map[r][c] = CELL_BRICK;
        } else {
          map[r][c] = CELL_FLOOR;
        }
      }
    }
  }

  return map;
}

export function isWalkable(
  map: number[][],
  col: number,
  row: number,
  isBombAt?: (c: number, r: number) => boolean,
): boolean {
  if (row < 0 || row >= map.length) return false;
  const rowArr = map[row];
  if (!rowArr || col < 0 || col >= rowArr.length) return false;

  if (rowArr[col] !== CELL_FLOOR) return false;

  if (isBombAt && isBombAt(col, row)) return false;

  return true;
}
