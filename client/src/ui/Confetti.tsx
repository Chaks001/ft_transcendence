import { useState } from 'react';

const COLORS = ['#f5c95b', '#ffe7a3', '#5fd38a', '#e05a4f', '#ecdcb4'];

/** Pluie de confettis (animation CSS) pour fêter une victoire. */
export default function Confetti() {
  // Tirés au sort une seule fois, à l'apparition.
  const [pieces] = useState(() =>
    Array.from({ length: 60 }, (_, i) => ({
      color: COLORS[i % COLORS.length],
      left: Math.random() * 100,
      size: 6 + Math.random() * 8,
      angle: Math.random() * 360,
      delay: Math.random() * 1.5,
      duration: 2.2 + Math.random() * 1.8,
    })),
  );
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      {pieces.map(({ color, left, size, angle, delay, duration }, i) => (
        <span
          key={i}
          className="absolute -top-5 block rounded-sm"
          style={{
            left: `${left}%`,
            width: size,
            height: size * 0.6,
            background: color,
            transform: `rotate(${angle}deg)`,
            animation: `confetti-fall ${duration}s linear ${delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
}
