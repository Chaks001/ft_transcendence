import type { Me } from '@quiz/shared';
import Sprite from './Sprite';

/**
 * Avatar d'un compte, dans un cadre carré : l'image envoyée, sinon le héros choisi (ou celui par défaut).
 * `size` : côté du cadre en pixels.
 */
export default function Avatar({ me, size }: { me: Pick<Me, 'avatarUrl' | 'avatarHero'>; size: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-end justify-center overflow-hidden border-[3px] border-ink bg-stone-700"
      style={{ width: size, height: size }}
    >
      {me.avatarUrl ? (
        <img src={me.avatarUrl} alt="" width={size} height={size} className="h-full w-full object-cover" />
      ) : (
        <Sprite id={me.avatarHero} height={size * 0.8} />
      )}
    </span>
  );
}
