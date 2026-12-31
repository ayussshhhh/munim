import type { TextStyle } from 'react-native';

// Design tokens from design/prototype/tokens.css. Only this file holds raw values.

export type ThemeName = 'light' | 'dark' | 'black';

export interface Palette {
  canvas: string;
  surface: string;
  surfaceRaised: string;
  chip: string;
  divider: string;
  border: string;
  text: string;
  text2: string;
  text3: string;
  accent: string;
  accentOn: string;
  accentTint: string;
  negative: string;
  warning: string;
  planBudget: string;
  planBudget2: string;
  glass: string;
  glassRim: string;
  scrim: string;
  cardFill: string;
  raisedFill: string;
  rimTop: string;
}

const DARK: Palette = {
  canvas: '#15171A',
  surface: '#202227',
  surfaceRaised: '#24262C',
  chip: '#2B2E34',
  divider: '#202326',
  border: '#2B2E34',
  text: '#F4F4F5',
  text2: '#8A8D94',
  text3: '#5C5F66',
  accent: '#DDF769',
  accentOn: '#15171A',
  accentTint: '#33372E',
  negative: '#FF6B5E',
  warning: '#E8B04B',
  planBudget: '#7FB8FF',
  planBudget2: '#C79BFF',
  // Nav bar tint: mostly opaque so the bar reads as one surface over the blurred content.
  glass: 'rgba(40, 43, 50, 0.82)',
  glassRim: 'rgba(255, 255, 255, 0.12)',
  scrim: 'rgba(0, 0, 0, 0.6)',
  cardFill: 'rgba(255, 255, 255, 0.04)',
  raisedFill: 'rgba(255, 255, 255, 0.07)',
  rimTop: 'rgba(255, 255, 255, 0.07)',
};

export const PALETTES: Record<ThemeName, Palette> = {
  dark: DARK,
  black: {
    ...DARK,
    canvas: '#000000',
    surface: '#0E0F12',
    surfaceRaised: '#16181C',
    chip: '#1E2024',
    divider: '#15171A',
    border: '#1E2024',
    glass: 'rgba(14, 15, 18, 0.86)',
    glassRim: 'rgba(255, 255, 255, 0.10)',
  },
  light: {
    canvas: '#F5F5F2',
    surface: '#FFFFFF',
    surfaceRaised: '#F0F0EC',
    chip: '#E8E8E3',
    divider: '#E6E5DF',
    border: '#DAD9D2',
    text: '#15171A',
    text2: '#67675F',
    text3: '#A3A29A',
    accent: '#3E5A00',
    accentOn: '#FFFFFF',
    accentTint: '#E9F5C4',
    negative: '#C2412D',
    warning: '#A8741A',
    planBudget: '#2F5FA8',
    planBudget2: '#6B48A8',
    glass: 'rgba(255, 255, 255, 0.84)',
    glassRim: 'rgba(0, 0, 0, 0.10)',
    scrim: 'rgba(0, 0, 0, 0.45)',
    cardFill: 'rgba(0, 0, 0, 0.03)',
    raisedFill: 'rgba(0, 0, 0, 0.05)',
    rimTop: 'rgba(0, 0, 0, 0.06)',
  },
};

export const space = { half: 4, s1: 8, s2: 16, s3: 24, s4: 32, s5: 40, s6: 48, screen: 24 } as const;
export const radius = { sm: 8, md: 16, lg: 16, xl: 24, sheet: 32, nav: 32, pill: 999 } as const;
export const touch = 48;

export const type = {
  section: { fontSize: 12, lineHeight: 16, letterSpacing: 1.2, fontWeight: '500', textTransform: 'uppercase' },
  micro: { fontSize: 12, lineHeight: 16 },
  caption: { fontSize: 12, lineHeight: 16 },
  label: { fontSize: 16, lineHeight: 24 },
  body: { fontSize: 16, lineHeight: 24 },
  row: { fontSize: 16, lineHeight: 24, fontWeight: '500' },
  title: { fontSize: 24, lineHeight: 32, fontWeight: '600' },
  screenTitle: { fontSize: 24, lineHeight: 32, fontWeight: '600' },
  heading: { fontSize: 24, lineHeight: 32, fontWeight: '600' },
  figure: { fontSize: 40, lineHeight: 48, fontWeight: '500' },
  display: { fontSize: 40, lineHeight: 48, fontWeight: '500' },
} satisfies Record<string, TextStyle>;

// Avenir (bundled in assets/fonts). Two weights only: Roman for body, Black for headings and emphasis.
export const font = { regular: 'AvenirLTStd-Roman', bold: 'AvenirLTStd-Black' } as const;

// Amounts use the same family as the rest of the UI.
export const mono = font.regular;
