import type { CSSProperties } from 'react';
import characters from '../game/art/characters.json';

export type CharacterId = keyof typeof characters;
type AnimName = 'idle' | 'run' | 'attack' | 'hit' | 'death';

/**
 * Personnage animé en CSS (hors du jeu : menus, salon, résultats), découpé dans sa feuille d'animation.
 * `height` : hauteur visible du personnage en pixels écran.
 */
export default function Sprite({
  id,
  anim = 'idle',
  height,
  flip = false,
  className = '',
  style,
}: {
  id: CharacterId;
  anim?: AnimName;
  height: number;
  flip?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const info = characters[id];
  const sheet = (info.anims as Record<string, { frames: number; fps: number }>)[anim] ?? info.anims.idle;
  // Échelle pour que la partie visible du personnage fasse `height` pixels.
  const scale = (height / info.height) * info.scale;
  const width = info.frameWidth * scale;
  const frameHeight = info.frameHeight * scale;
  return (
    <span
      aria-hidden="true"
      className={`pixelated relative inline-block shrink-0 ${className}`}
      style={{ width: height * 1.1, height, ...style }}
    >
      <span
        className="absolute block"
        style={
          {
            width,
            height: frameHeight,
            // Les pieds du personnage tombent en bas de la boîte, au milieu.
            left: `calc(50% - ${info.originX * width}px)`,
            top: height - info.originY * frameHeight,
            backgroundImage: `url(/assets/characters/${id}/${anim}.png)`,
            backgroundSize: `${sheet.frames * width}px ${frameHeight}px`,
            backgroundRepeat: 'no-repeat',
            imageRendering: 'pixelated',
            transform: flip ? 'scaleX(-1)' : undefined,
            '--sprite-end': `${-sheet.frames * width}px`,
            animation: `sprite-play ${sheet.frames / sheet.fps}s steps(${sheet.frames}) infinite`,
          } as CSSProperties
        }
      />
    </span>
  );
}
