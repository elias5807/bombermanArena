import { Texture, TextureSource } from 'pixi.js';
import type { SpriteTextures } from '../../src/render/sprites/loadSprites';

/**
 * Textures vides, aux dimensions des images de `public/assets/sprites/` : les images ne se
 * chargent que dans un navigateur, mais les sprites PixiJS fonctionnent sans.
 */
export function blankTextures(): SpriteTextures {
  const blank = (width: number, height: number) =>
    new Texture({ source: new TextureSource({ width, height }) });

  return {
    floor: blank(64, 64),
    wall: blank(64, 64),
    brick: blank(64, 64),
    bomb: blank(64, 64),
    bomb_ticking: blank(64, 64),
    explosion: blank(64, 64),
    bonus_bomb: blank(64, 64),
    bonus_range: blank(64, 64),
    player1: blank(64, 88),
    player2: blank(64, 88),
    player3: blank(64, 88),
    player4: blank(64, 88),
  };
}
