import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';

// Munim's own line icons, drawn on a 24-unit grid with round caps and joins.
// Each name maps to one or more stroke paths. Names match the keys saved in Category.icon.
const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

export const ICON_PATHS = {
  'alert-circle': [circle(12, 12, 9), 'M12 7.5v5', 'M12 16.2v.1'],
  'arrow-down-left': ['M17 7L7 17', 'M7 9v8h8'],
  'arrow-left': ['M19 12H5', 'M11 6l-6 6 6 6'],
  'arrow-right': ['M5 12h14', 'M13 6l6 6-6 6'],
  'arrow-up-right': ['M7 17L17 7', 'M9 7h8v8'],
  bell: ['M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z', 'M10 21h4'],
  calendar: ['M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  'chevron-down': ['M6 9l6 6 6-6'],
  'chevron-left': ['M15 6l-6 6 6 6'],
  'chevron-right': ['M9 6l6 6-6 6'],
  clock: [circle(12, 12, 9), 'M12 7v5l3 2'],
  coffee: ['M5 9h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z', 'M16 10h1.5a2.5 2.5 0 0 1 0 5H16', 'M8 3v3', 'M12 3v3'],
  'corner-up-left': ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 6 6v5'],
  'corner-up-right': ['M15 14l5-5-5-5', 'M20 9H10a6 6 0 0 0-6 6v5'],
  'credit-card': ['M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z', 'M3 10.5h18', 'M7 15h3'],
  database: ['M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z', 'M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6', 'M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'],
  download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
  'edit-2': ['M15.5 4.5l4 4L8 20l-5 1 1-5z', 'M13 7l4 4'],
  'external-link': ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  'file-text': ['M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M14 3v5h5', 'M8.5 13h7', 'M8.5 17h5'],
  folder: ['M3 7a1 1 0 0 1 1-1h5l2 2.5h8a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z'],
  grid: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'],
  heart: ['M12 20s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.2 12 20 12 20z'],
  home: ['M4 11l8-7 8 7', 'M6 9.5V19a1 1 0 0 0 1 1h3v-5h4v5h3a1 1 0 0 0 1-1V9.5'],
  image: ['M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', circle(9, 9, 1.8), 'M4 17l5-5 4 4 3-3 4 4'],
  layers: ['M12 3l9 5-9 5-9-5z', 'M3 12.5l9 5 9-5', 'M3 16.5l9 5 9-5'],
  list: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.1', 'M4.5 12h.1', 'M4.5 18h.1'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  'message-circle': ['M20 11.5A8 8 0 0 1 8.5 18.7L4 20l1.4-4.2A8 8 0 1 1 20 11.5z'],
  mic: ['M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z', 'M6 11a6 6 0 0 0 12 0', 'M12 17v4', 'M9 21h6'],
  'more-horizontal': ['M5 12h.1', 'M12 12h.1', 'M19 12h.1'],
  package: ['M12 3l8 4v10l-8 4-8-4V7z', 'M4 7l8 4 8-4', 'M12 11v10'],
  'pie-chart': ['M12 3v9h9', 'M20.5 15A9 9 0 1 1 9 3.5'],
  plus: ['M12 5v14', 'M5 12h14'],
  search: [circle(11, 11, 6.5), 'M16 16l4.5 4.5'],
  send: ['M21 3L10 14', 'M21 3l-7 18-4-7-7-4z'],
  slash: [circle(12, 12, 9), 'M5.6 5.6l12.8 12.8'],
  sliders: ['M4 7h9', 'M17 7h3', 'M15 5v4', 'M4 17h3', 'M11 17h9', 'M9 15v4'],
  target: [circle(12, 12, 9), circle(12, 12, 5), 'M12 12h.1'],
  'trash-2': ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v6', 'M14 11v6'],
  'trending-up': ['M3 17l6-6 4 4 8-8', 'M15 7h6v6'],
  upload: ['M12 16V5', 'M7 9l5-5 5 5', 'M5 20h14'],
  user: [circle(12, 8, 4), 'M4.5 20a7.5 7.5 0 0 1 15 0'],
  'user-plus': [circle(10, 8, 4), 'M2.5 20a7.5 7.5 0 0 1 15 0', 'M19 8v6', 'M16 11h6'],
  users: [circle(9, 8, 3.5), 'M2.5 19.5a6.5 6.5 0 0 1 13 0', 'M16 4.8a3.5 3.5 0 0 1 0 6.4', 'M18 13.5a6.5 6.5 0 0 1 3.5 6'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  zap: ['M13 3L5 13.5h6L10 21l8-10.5h-6z'],
  // New names.
  filter: ['M4 6h16', 'M7 12h10', 'M10 18h4'],
  repeat: ['M4 11V9a3 3 0 0 1 3-3h12', 'M16 3l3 3-3 3', 'M20 13v2a3 3 0 0 1-3 3H5', 'M8 15l-3 3 3 3'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  'skip-forward': ['M5 5l10 7-10 7z', 'M19 5v14'],
  lock: ['M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z', 'M8 11V8a4 4 0 0 1 8 0v3', 'M12 15v2'],
  archive: ['M4 4h16a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9', 'M10 13h4'],
  sparkle: ['M12 3c.8 4.6 2.4 6.2 7 7-4.6.8-6.2 2.4-7 7-.8-4.6-2.4-6.2-7-7 4.6-.8 6.2-2.4 7-7z', 'M19 16.5v4', 'M17 18.5h4'],
} as const satisfies Record<string, readonly string[]>;

export type AppIconName = keyof typeof ICON_PATHS;
type FeatherName = keyof typeof Feather.glyphMap;

export function Icon({
  name,
  size = 20,
  color,
  strokeWidth = 2,
}: {
  name: AppIconName | FeatherName;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  const paths = (ICON_PATHS as Record<string, readonly string[]>)[name];
  if (!paths) return <Feather name={name as FeatherName} size={size} color={color} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {paths.map((d, i) => (
        <Path key={i} d={d} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      ))}
    </Svg>
  );
}
