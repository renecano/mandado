import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Path, Pattern, Rect } from 'react-native-svg';

import { useTheme } from '@/lib/theme';

/**
 * El tejido de la bolsa de mandado: rafia de colores, un hilo pasa por encima y el siguiente por debajo.
 * Es la seña de la app (ADR 0014): va en la portada, en el avance de la lista y en las pantallas vacías.
 */
const GREEN = '#1F6B46';
const LEAF = '#2E8B57';
const AMBER = '#F5A524';
const PINK = '#D92C73';
const WHITE = '#FBF7EC';
const THREADS = [GREEN, GREEN, LEAF, AMBER, LEAF, GREEN, GREEN, PINK, WHITE, PINK];
const N = THREADS.length;

function threads(cell: number) {
  return THREADS.flatMap((_, row) =>
    THREADS.map((_, col) => (
      <Rect
        key={`${row}-${col}`}
        x={col * cell}
        y={row * cell}
        width={cell * 0.92}
        height={cell * 0.92}
        fill={(row + col) % 2 === 0 ? THREADS[col] : THREADS[row]}
      />
    )),
  );
}

function WeavePattern({ id, cell }: { id: string; cell: number }) {
  return (
    <Pattern id={id} width={N * cell} height={N * cell} patternUnits="userSpaceOnUse">
      <Rect width={N * cell} height={N * cell} fill="#123F2A" />
      {threads(cell)}
    </Pattern>
  );
}

// Un id por dibujo: si dos comparten id y el primero está en una pantalla oculta, el otro sale en blanco.
const useSvgId = () => `w${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

/** Franja tejida; llena el ancho que tenga. */
export function Weave({ height, cell = 5 }: { height: number; cell?: number }) {
  const id = useSvgId();
  return (
    <Svg width="100%" height={height} aria-hidden>
      <Defs>
        <WeavePattern id={id} cell={cell} />
      </Defs>
      <Rect width="100%" height={height} fill={`url(#${id})`} />
    </Svg>
  );
}

/** Avance de la lista: la bolsa se va tejiendo con lo que ya se compró. */
export function WeaveProgress({ value, label }: { value: number; label: string }) {
  const theme = useTheme();
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={[styles.track, { backgroundColor: theme.border }]}
    >
      <View style={[styles.fill, { width: `${percent}%` }]}>
        <Weave height={10} cell={2.5} />
      </View>
    </View>
  );
}

/** La bolsa de mandado, para la entrada y las pantallas vacías. */
export function Bag({ size = 96 }: { size?: number }) {
  const id = useSvgId();
  const body = 'M14 46H106L99 118Q98.5 124 92 124H28Q21.5 124 21 118Z';
  return (
    <Svg width={size} height={(size * 126) / 120} viewBox="0 0 120 126" aria-hidden>
      <Defs>
        <WeavePattern id={id} cell={4.6} />
        <ClipPath id={`${id}c`}>
          <Path d={body} />
        </ClipPath>
      </Defs>
      <Path d="M38 48V30C38 2 82 2 82 30V48" fill="none" stroke={AMBER} strokeWidth={6} />
      <G clipPath={`url(#${id}c)`}>
        <Rect y={40} width={120} height={86} fill={`url(#${id})`} />
        <Rect y={46} width={120} height={9} fill={GREEN} />
      </G>
    </Svg>
  );
}

const styles = StyleSheet.create({
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, overflow: 'hidden' },
});
