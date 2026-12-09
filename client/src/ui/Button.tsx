import type { ButtonHTMLAttributes } from 'react';
import { playSample } from '../sound';

type Variant = 'primary' | 'secondary' | 'danger';

// Boutons cartoon : contour épais, ombre décalée qui s'écrase quand on appuie.
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-sun-400 text-ink hover:bg-sun-300 disabled:bg-vault-700 disabled:text-vault-600',
  secondary: 'bg-vault-600 text-white hover:bg-vault-700 disabled:opacity-50',
  danger: 'bg-alert-500 text-white hover:bg-alert-400 disabled:opacity-50',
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
        if (!event.currentTarget.disabled) playSample('hover', 0.12);
      }}
      onClick={(event) => {
        playSample('click', 0.35);
        onClick?.(event);
      }}
      className={`rounded-xl border-[3px] border-ink px-4 py-2 font-display text-lg tracking-wide shadow-[0_4px_0_var(--color-ink)] transition-[transform,box-shadow,background-color] active:translate-y-1 active:shadow-[0_0_0_var(--color-ink)] focus:outline-none focus-visible:ring-4 focus-visible:ring-sun-300 disabled:cursor-not-allowed disabled:translate-y-0 ${VARIANTS[variant]} ${className}`}
    />
  );
}
