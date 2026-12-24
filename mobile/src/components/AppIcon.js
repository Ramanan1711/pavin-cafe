import React from 'react';
import Svg, { Path, Circle, Rect, Line, Polyline } from 'react-native-svg';

/**
 * Unified monoline SVG icon set matching web frontend/src/components/AppIcon.js.
 */
export default function AppIcon({ name, size = 18, color = '#0e3b43', strokeWidth = 1.85 }) {
  const common = {
    fill: 'none',
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  let body = null;
  switch (name) {
    case 'check-circle':
      body = (
        <>
          <Circle cx="12" cy="12" r="9.5" {...common} />
          <Polyline points="8.5 12.2 10.9 14.6 15.8 9.6" {...common} />
        </>
      );
      break;
    case 'dot-live':
      body = (
        <>
          <Circle cx="12" cy="12" r="9" {...common} strokeOpacity={0.35} />
          <Circle cx="12" cy="12" r="4.5" fill={color} />
        </>
      );
      break;
    case 'file-text':
      body = (
        <>
          <Path d="M14 2.5H6.5A2 2 0 0 0 4.5 4.5v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8L14 2.5z" {...common} />
          <Polyline points="14 2.5 14 8 19.5 8" {...common} />
          <Line x1="8.5" y1="13" x2="15.5" y2="13" {...common} />
          <Line x1="8.5" y1="17" x2="13" y2="17" {...common} />
        </>
      );
      break;
    case 'bar-chart':
      body = (
        <>
          <Line x1="4" y1="20" x2="20" y2="20" {...common} />
          <Rect x="6" y="12" width="3" height="8" rx="1" {...common} />
          <Rect x="10.5" y="7" width="3" height="13" rx="1" {...common} />
          <Rect x="15" y="10" width="3" height="10" rx="1" {...common} />
        </>
      );
      break;
    case 'receipt':
      body = (
        <>
          <Path d="M5 3v18l2.5-1.6L10 21l2-1.6L14 21l2.5-1.6L19 21V3H5z" {...common} />
          <Line x1="8.5" y1="8.5" x2="15.5" y2="8.5" {...common} />
          <Line x1="8.5" y1="12.5" x2="15.5" y2="12.5" {...common} />
          <Line x1="8.5" y1="16" x2="12.5" y2="16" {...common} />
        </>
      );
      break;
    case 'star':
      body = (
        <Path
          d="M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 16.9 6.6 19.8l1-6.1L3.2 9.4l6.1-.9L12 3z"
          {...common}
        />
      );
      break;
    case 'plus':
      body = (
        <>
          <Line x1="12" y1="5" x2="12" y2="19" {...common} />
          <Line x1="5" y1="12" x2="19" y2="12" {...common} />
        </>
      );
      break;
    case 'clipboard':
      body = (
        <>
          <Path d="M9 4.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-13a2 2 0 0 0-2-2h-2" {...common} />
          <Rect x="9" y="2.5" width="6" height="4" rx="1" {...common} />
          <Line x1="8.5" y1="11.5" x2="15.5" y2="11.5" {...common} />
          <Line x1="8.5" y1="15.5" x2="13.5" y2="15.5" {...common} />
        </>
      );
      break;
    case 'hourglass':
      body = (
        <>
          <Path d="M6.5 3h11M6.5 21h11" {...common} />
          <Path d="M7.5 3c0 4 4.5 6 4.5 9s-4.5 5-4.5 9" {...common} />
          <Path d="M16.5 3c0 4-4.5 6-4.5 9s4.5 5 4.5 9" {...common} />
        </>
      );
      break;
    case 'sun':
      body = (
        <>
          <Circle cx="12" cy="12" r="4" {...common} />
          <Line x1="12" y1="2.5" x2="12" y2="5" {...common} />
          <Line x1="12" y1="19" x2="12" y2="21.5" {...common} />
          <Line x1="2.5" y1="12" x2="5" y2="12" {...common} />
          <Line x1="19" y1="12" x2="21.5" y2="12" {...common} />
          <Line x1="5.3" y1="5.3" x2="7.1" y2="7.1" {...common} />
          <Line x1="16.9" y1="16.9" x2="18.7" y2="18.7" {...common} />
          <Line x1="18.7" y1="5.3" x2="16.9" y2="7.1" {...common} />
          <Line x1="7.1" y1="16.9" x2="5.3" y2="18.7" {...common} />
        </>
      );
      break;
    case 'moon':
      body = <Path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" {...common} />;
      break;
    case 'edit':
      body = (
        <>
          <Path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4L16.5 3.5z" {...common} />
        </>
      );
      break;
    case 'pause':
      body = (
        <>
          <Rect x="6.5" y="5" width="4" height="14" rx="1" {...common} />
          <Rect x="13.5" y="5" width="4" height="14" rx="1" {...common} />
        </>
      );
      break;
    case 'play':
      body = <Path d="M7 5l12 7-12 7V5z" {...common} />;
      break;
    case 'trash':
      body = (
        <>
          <Polyline points="4 7 20 7" {...common} />
          <Path d="M6.5 7l1 13a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-13" {...common} />
          <Path d="M9.5 7V4.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7" {...common} />
        </>
      );
      break;
    case 'utensils':
      body = (
        <>
          <Path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 12.5V21" {...common} />
          <Path d="M17 3v18M17 3c2 2 2.5 5 2.5 8H17" {...common} />
        </>
      );
      break;
    case 'refresh':
      body = (
        <>
          <Path d="M20 11a8 8 0 1 0 2 5.3" {...common} />
          <Polyline points="20 4 20 11 13 11" {...common} />
        </>
      );
      break;
    case 'clock':
      body = (
        <>
          <Circle cx="12" cy="12" r="9.5" {...common} />
          <Polyline points="12 7 12 12 15.5 14" {...common} />
        </>
      );
      break;
    case 'shield':
      body = (
        <Path
          d="M12 2.5L4.5 5.8v5.7c0 4.8 3.2 8.7 7.5 10 4.3-1.3 7.5-5.2 7.5-10V5.8L12 2.5z"
          {...common}
        />
      );
      break;
    case 'users':
      body = (
        <>
          <Circle cx="9" cy="8.5" r="3.2" {...common} />
          <Path d="M3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" {...common} />
          <Path d="M15.5 6a3 3 0 0 1 0 5.5M20.5 19.5c0-2.5-1.6-4.3-4-4.8" {...common} />
        </>
      );
      break;
    case 'kebab':
      body = (
        <>
          <Circle cx="12" cy="5.5" r="1.6" fill={color} />
          <Circle cx="12" cy="12" r="1.6" fill={color} />
          <Circle cx="12" cy="18.5" r="1.6" fill={color} />
        </>
      );
      break;
    case 'close':
      body = (
        <>
          <Line x1="6" y1="6" x2="18" y2="18" {...common} />
          <Line x1="18" y1="6" x2="6" y2="18" {...common} />
        </>
      );
      break;
    default:
      body = <Circle cx="12" cy="12" r="8" {...common} />;
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {body}
    </Svg>
  );
}
