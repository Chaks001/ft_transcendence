import type { ButtonHTMLAttributes } from 'react';
import { playSample } from '../sound';

type Variant = 'primary' | 'secondary' | 'danger';

// Boutons en pixels : bords nets, ombre en dessous qui s'écrase quand on appuie.
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-gold-400 text-ink hover:bg-gold-300 disabled:bg-stone-700 disabled:text-stone-600',
  secondary: 'bg-stone-600 text-parchment hover:bg-stone-700 disabled:opacity-50',
  danger: 'bg-blood-500 text-parchment hover:bg-blood-400 disabled:opacity-50',
};

export default function Button({
  variant = 'primary',
  className = '',
  onClick,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      onMouseEnter={(event) => {
        if (!event.currentTarget.disabled) playSample('hover', 0.1);
      }}
      onClick={(event) => {
        playSample('click', 0.35);
        onClick?.(event);
      }}
      className={`border-[3px] border-ink px-4 py-2 text-lg font-semibold shadow-[0_4px_0_var(--color-ink)] transition-[transform,box-shadow,background-color] active:translate-y-1 active:shadow-[0_0_0_var(--color-ink)] focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-300 disabled:cursor-not-allowed disabled:translate-y-0 ${VARIANTS[variant]} ${className}`}
    />
  );
}
