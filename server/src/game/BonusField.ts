import { randomUUID } from 'node:crypto';
import type { BonusKind, BonusState } from '@bomberman-area/shared';

/** Probabilité qu'une brique détruite laisse un bonus. */
export const BONUS_DROP_CHANCE = 0.3;

const BONUS_KINDS: readonly BonusKind[] = ['bomb', 'range'];

/** Les bonus posés sur la carte, qu'aucun joueur n'a encore ramassés. */
export class BonusField {
  private readonly bonuses = new Map<string, BonusState>();
  private readonly random: () => number;

  /** @param random Tirage entre 0 inclus et 1 exclu, comme `Math.random`. */
  constructor(random: () => number) {
    this.random = random;
  }

  /** Tire au sort le bonus que laisse une brique détruite. @returns `null` si elle n'en a pas. */
  drop(col: number, row: number): BonusState | null {
    if (this.random() >= BONUS_DROP_CHANCE) {
      return null;
    }
    const kind = BONUS_KINDS[Math.floor(this.random() * BONUS_KINDS.length)]!;
    const bonus: BonusState = { bonusId: randomUUID(), kind, col, row };
    this.bonuses.set(bonus.bonusId, bonus);
    return bonus;
  }

  /** Retire de la carte le bonus de la case. @returns `null` s'il n'y en a pas. */
  take(col: number, row: number): BonusState | null {
    for (const bonus of this.bonuses.values()) {
      if (bonus.col === col && bonus.row === row) {
        this.bonuses.delete(bonus.bonusId);
        return bonus;
      }
    }
    return null;
  }

  list(): BonusState[] {
    return Array.from(this.bonuses.values());
  }

  clear(): void {
    this.bonuses.clear();
  }
}
