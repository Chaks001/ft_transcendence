/** Rangée de cœurs en pixel art : pleins, puis vides. */
export default function Hearts({ value, max, size = 26, className = '' }: { value: number; max: number; size?: number; className?: string }) {
  return (
    <span className={`inline-flex flex-wrap items-center gap-1 ${className}`} role="img" aria-label={`${value} cœur${value > 1 ? 's' : ''} sur ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <img
          key={i}
          src={i < value ? '/assets/decor/heart-full.png' : '/assets/decor/heart-empty.png'}
          alt=""
          className={`pixelated ${i < value ? '' : 'opacity-70'}`}
          style={{ width: size, height: (size * 12) / 13 }}
        />
      ))}
    </span>
  );
}
