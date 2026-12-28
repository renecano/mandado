import { useColorScheme } from 'react-native';

export const MIN_TOUCH = 44;

export type Theme = {
  background: string;
  surface: string;
  text: string;
  textMuted: string;
  border: string;
  /** Contorno de campos y casillas: ≥ 3:1 contra el fondo (WCAG 1.4.11). `border` es solo decorativo. */
  borderStrong: string;
  primary: string;
  onPrimary: string;
  /** Fondo tenue de botones secundarios y opciones elegidas; encima va `primary`. */
  primarySoft: string;
  /** Avisos que piden atención sin ser un error («Ana va a Costco»); encima va `onAccentSoft`. */
  accentSoft: string;
  onAccentSoft: string;
  danger: string;
  success: string;
};

// Pares texto/fondo con contraste ≥ 4.5:1 (WCAG AA). La dirección visual está en el ADR 0014.
export const lightTheme: Theme = {
  background: '#F1F4F0',
  surface: '#FFFFFF',
  text: '#17231C',
  textMuted: '#55625A',
  border: '#DDE3DC',
  borderStrong: '#748179',
  primary: '#1C5B3D',
  onPrimary: '#FFFFFF',
  primarySoft: '#E1ECE4',
  accentSoft: '#FCECC8',
  onAccentSoft: '#5F3D00',
  danger: '#B3261E',
  success: '#1D7341',
};

export const darkTheme: Theme = {
  background: '#101512',
  surface: '#1A211C',
  text: '#EEF3EE',
  textMuted: '#A3AFA6',
  border: '#2D3730',
  borderStrong: '#7F8C84',
  primary: '#8AD3A5',
  onPrimary: '#0B2A19',
  primarySoft: '#23382B',
  accentSoft: '#3A2E14',
  onAccentSoft: '#FAD58A',
  danger: '#FF8A7A',
  success: '#7FD89C',
};

/** Tipografías (assets/fonts): Sansita para títulos, Asap para lo demás. Cada peso es un archivo. */
export const FONTS = {
  title: 'Sansita-ExtraBold',
  heading: 'Sansita-Bold',
  body: 'Asap-Regular',
  medium: 'Asap-Medium',
  strong: 'Asap-SemiBold',
} as const;

/** En pantallas anchas el contenido no se estira: es una app de teléfono. */
export const COLUMN = { width: '100%', maxWidth: 600, alignSelf: 'center' } as const;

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
