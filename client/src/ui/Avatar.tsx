import { HEROES, type Me } from '@quiz/shared';
import Sprite from './Sprite';

/**
 * Avatar d'un compte, dans un cadre carré. Sans avatar envoyé : un héros du jeu (toujours le même pour un compte).
 * `size` : côté du cadre en pixels.
 */
export default function Avatar({ me, size }: { me: Pick<Me, 'id' | 'avatarUrl'>; size: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-end justify-center overflow-hidden border-[3px] border-ink bg-stone-700"
      style={{ width: size, height: size }}
    >
      {me.avatarUrl ? (
        <img src={me.avatarUrl} alt="" width={size} height={size} className="h-full w-full object-cover" />
      ) : (
        <Sprite id={HEROES[me.id % HEROES.length]} height={size * 0.8} />
      )}
    </span>
  );
}
