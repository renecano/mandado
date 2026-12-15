/** La pantalla de medición existe solo en builds con `EXPO_PUBLIC_MEASURE=1` (ver docs/MEDICION_CELULAR.md). */
export const MEASURE_ENABLED = process.env.EXPO_PUBLIC_MEASURE === '1';
