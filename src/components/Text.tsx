import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';

import { FONTS, type Theme, useTheme } from '@/lib/theme';

type Props = TextProps & {
  /** `title` una vez por pantalla; `heading` para secciones y nombres de listas; `item` para renglones. */
  kind?: keyof typeof styles;
  tone?: keyof Theme;
};

/** Texto de la app: tipografía, tamaños y colores salen de aquí, no de cada pantalla. */
export function Text({ kind = 'body', tone, style, ...rest }: Props) {
  const theme = useTheme();
  return <NativeText style={[styles[kind], { color: theme[tone ?? 'text'] }, style]} {...rest} />;
}

const styles = StyleSheet.create({
  title: { fontFamily: FONTS.title, fontSize: 30, lineHeight: 36 },
  heading: { fontFamily: FONTS.heading, fontSize: 20, lineHeight: 26 },
  item: { fontFamily: FONTS.medium, fontSize: 17, lineHeight: 23 },
  body: { fontFamily: FONTS.body, fontSize: 16, lineHeight: 23 },
  strong: { fontFamily: FONTS.strong, fontSize: 16, lineHeight: 22 },
  small: { fontFamily: FONTS.body, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20 },
});
