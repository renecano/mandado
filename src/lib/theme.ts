import { useColorScheme } from 'react-native';

export const MIN_TOUCH = 44;

export type Theme = {
  background: string;
  surface: string;
  text: string;
  textMuted: string;
  border: string;
  /** Contorno de campos, botones y chips: ≥ 3:1 contra el fondo (WCAG 1.4.11). `border` es solo decorativo. */
  borderStrong: string;
  primary: string;
  onPrimary: string;
  danger: string;
  success: string;
};

// Pares texto/fondo con contraste ≥ 4.5:1 (WCAG AA).
export const lightTheme: Theme = {
  background: '#FAFAF7',
  surface: '#FFFFFF',
  text: '#1C1917',
  textMuted: '#57534E',
  border: '#D6D3D1',
  borderStrong: '#78716C',
  primary: '#0F766E',
  onPrimary: '#FFFFFF',
  danger: '#B91C1C',
  success: '#15803D',
};

export const darkTheme: Theme = {
  background: '#121110',
  surface: '#1C1B19',
  text: '#F5F5F4',
  textMuted: '#A8A29E',
  border: '#3F3C39',
  borderStrong: '#8A847E',
  primary: '#2DD4BF',
  onPrimary: '#042F2E',
  danger: '#F87171',
  success: '#4ADE80',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}

/** Paleta fija de avatares; debe coincidir con `pick_avatar_color` en Postgres. */
export const AVATAR_COLORS = [
  '#C2410C',
  '#B45309',
  '#4D7C0F',
  '#047857',
  '#0E7490',
  '#1D4ED8',
  '#6D28D9',
  '#A21CAF',
  '#BE185D',
  '#B91C1C',
  '#475569',
  '#0F766E',
] as const;
