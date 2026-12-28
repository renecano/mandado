import Svg, { Path } from 'react-native-svg';

import { type IconName, ICONS } from './iconPaths';

type Props = { name: IconName; color: string; size?: number; strokeWidth?: number };

/** Ícono de línea. Es decorativo: el nombre para lector de pantalla lo pone el botón que lo contiene. */
export function Icon({ name, color, size = 22, strokeWidth = 2 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d={ICONS[name]}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
