// Personnages du jeu : chargement des feuilles d'animation et création des animations Phaser.
// Les mesures (taille d'une image, position des pieds, échelle) viennent de characters.json,
// produit par l'outil de préparation des images.

import Phaser from 'phaser';
import { HEROES, MONSTERS } from '@quiz/shared';
import data from './characters.json';

export type CharacterId = keyof typeof data;
type AnimName = 'idle' | 'run' | 'attack' | 'hit' | 'death';

interface AnimInfo {
  frames: number;
  fps: number;
  loop: boolean;
}
interface CharacterInfo {
  frameWidth: number;
  frameHeight: number;
  /** Position des pieds dans une image, en fraction de sa largeur et de sa hauteur. */
  originX: number;
  originY: number;
  /** Échelle qui donne au personnage sa taille prévue dans le jeu. */
  scale: number;
  /** Hauteur visible du personnage dans le jeu, en pixels. */
  height: number;
  /** Les créatures volantes flottent à cette hauteur au-dessus du sol. */
  lift: number;
  anims: Partial<Record<AnimName, AnimInfo>>;
}

const CHARACTERS = data as Record<CharacterId, CharacterInfo>;
/**
 * Les personnages qui apparaissent dans le couloir : les héros et les monstres. Les autres (l'archimage du bandeau de
 * l'accueil, dessiné en CSS) ne sont pas chargés par Phaser : environ 44 ko de moins à chaque partie.
 */
const IN_CORRIDOR = new Set<string>([...HEROES, ...Object.values(MONSTERS).map((m) => m.sprite)]);
const corridorCharacters = () => (Object.entries(CHARACTERS) as [CharacterId, CharacterInfo][]).filter(([id]) => IN_CORRIDOR.has(id));

/** Même nom pour la feuille d'animation et l'animation Phaser. */
const animKey = (id: CharacterId, anim: AnimName) => `${id}-${anim}`;

/** À appeler dans `preload` : charge les feuilles d'animation des personnages du couloir. */
export function preloadCharacters(scene: Phaser.Scene) {
  for (const [id, info] of corridorCharacters()) {
    for (const anim of Object.keys(info.anims) as AnimName[]) {
      scene.load.spritesheet(animKey(id, anim), `/assets/characters/${id}/${anim}.png`, {
        frameWidth: info.frameWidth,
        frameHeight: info.frameHeight,
      });
    }
  }
}

/** À appeler dans `create` : déclare les animations (une seule fois pour tout le jeu). */
export function createCharacterAnims(scene: Phaser.Scene) {
  for (const [id, info] of corridorCharacters()) {
    for (const [anim, { frames, fps, loop }] of Object.entries(info.anims) as [AnimName, AnimInfo][]) {
      const key = animKey(id, anim);
      if (scene.anims.exists(key)) continue;
      scene.anims.create({
        key,
        frames: scene.anims.generateFrameNumbers(animKey(id, anim), { start: 0, end: frames - 1 }),
        frameRate: fps,
        repeat: loop ? -1 : 0,
      });
    }
  }
}

/** Un personnage posé sur le sol : `x`, `y` sont la position de ses pieds. `size` : 1 = taille normale. */
export class Character extends Phaser.GameObjects.Sprite {
  readonly info: CharacterInfo;

  constructor(
    scene: Phaser.Scene,
    readonly characterId: CharacterId,
    x: number,
    y: number,
    facingLeft = false,
    readonly size = 1,
  ) {
    const info = CHARACTERS[characterId];
    super(scene, x, y - info.lift * size, animKey(characterId, 'idle'));
    this.info = info;
    this.setOrigin(info.originX, info.originY);
    this.setScale(info.scale * size);
    this.setFlipX(facingLeft);
    scene.add.existing(this);
    this.play({ key: animKey(characterId, 'idle'), startFrame: Math.floor(Math.random() * (info.anims.idle?.frames ?? 1)) });
  }

  has(anim: AnimName): boolean {
    return !!this.info.anims[anim];
  }

  /** Joue une animation en boucle (repos, course). */
  playLoop(anim: 'idle' | 'run') {
    if (!this.scene) return; // personnage déjà détruit (Phaser vide `scene` et `anims`)
    const key = animKey(this.characterId, this.has(anim) ? anim : 'idle');
    if (this.anims.currentAnim?.key !== key || !this.anims.isPlaying) this.play(key);
  }

  /** Joue une animation une fois, puis revient au repos (sauf la mort, qui reste sur la dernière image). */
  playOnce(anim: 'attack' | 'hit' | 'death', delayMs = 0) {
    if (!this.scene || !this.has(anim)) return; // personnage déjà détruit
    this.scene.time.delayedCall(delayMs, () => {
      if (!this.active) return;
      this.play(animKey(this.characterId, anim));
      if (anim !== 'death') this.chain(animKey(this.characterId, 'idle'));
    });
  }

  /** Hauteur visible à l'écran : pour placer un nom ou une barre de vie au-dessus. */
  get headY(): number {
    return this.y - this.info.height * this.size;
  }

  /** Hauteur visible du personnage à l'écran. */
  get visibleHeight(): number {
    return this.info.height * this.size;
  }
}
