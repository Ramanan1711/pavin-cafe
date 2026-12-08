import React, { useState } from 'react';

// Read-only by default (just renders `value`); pass interactive + onChange
// for a clickable 5-star picker with a hover preview.
export default function StarRating({ value, onChange, size = 22, interactive = false }) {
  const [hover, setHover] = useState(0);
  const display = interactive ? (hover || value) : value;

  return (
    <div style={{ display: 'inline-flex', gap: 4 }}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span
          key={star}
          onClick={interactive ? () => onChange(star) : undefined}
          onMouseEnter={interactive ? () => setHover(star) : undefined}
          onMouseLeave={interactive ? () => setHover(0) : undefined}
          style={{
            fontSize: size,
            lineHeight: 1,
            cursor: interactive ? 'pointer' : 'default',
            color: star <= display ? '#FFB800' : '#D6EBEE',
            transition: 'color 0.15s',
            userSelect: 'none',
          }}
        >
          ★
        </span>
      ))}
    </div>
  );
}
