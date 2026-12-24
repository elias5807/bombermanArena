import { randomInt } from 'node:crypto';
import type { RoomSummary, RoomVisibility } from '@bomberman-area/shared';
import { GameEngine, MAX_PLAYERS } from '../game/GameEngine.js';

/** Sans 0, O, 1, I ni L, que l'on confond en recopiant un code. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const CODE_LENGTH = 5;

/** Nombre de parties en même temps : un client ne peut pas remplir la mémoire du serveur. */
export const MAX_ROOMS = 50;

/** Une partie : son code, sa visibilité et son propre moteur de jeu. */
export interface Room {
  readonly code: string;
  readonly visibility: RoomVisibility;
  readonly engine: GameEngine;
}

/** Un code tapé à la main, sans espaces et en majuscules. */
export function normalizeCode(code: string): string {
  return code.replace(/\s/g, '').toUpperCase();
}

function randomCode(): string {
  return Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join('');
}

/** Les parties ouvertes sur ce serveur, retrouvées par leur code. */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();

  /** @returns la partie créée, ou `null` si le serveur en a déjà `MAX_ROOMS`. */
  create(visibility: RoomVisibility): Room | null {
    if (this.rooms.size >= MAX_ROOMS) {
      return null;
    }
    let code = randomCode();
    while (this.rooms.has(code)) {
      code = randomCode();
    }
    const room: Room = { code, visibility, engine: new GameEngine() };
    this.rooms.set(code, room);
    return room;
  }

  find(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  /** Oublie `room` si son dernier joueur est parti. */
  discardIfEmpty(room: Room): void {
    if (room.engine.getPlayersCount() === 0) {
      this.rooms.delete(room.code);
    }
  }

  /** Les parties publiques où il reste une place, hors parties en cours. */
  listPublic(): RoomSummary[] {
    return Array.from(this.rooms.values())
      .filter(({ visibility, engine }) => visibility === 'public' && engine.joinRefusal === null)
      .map(({ code, engine }) => {
        const { players } = engine.buildLobbyStatus();
        return {
          code,
          hostName: players[0]?.playerName ?? '',
          playerCount: players.length,
          maxPlayers: MAX_PLAYERS,
        };
      });
  }
}
