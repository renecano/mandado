# Identidad visual: cómo cambiar el ícono

El ícono vigente es **C2 · cinta plegada, de forma provisional** (el dueño del proyecto aún no elige la definitiva; ver [ADR 0009](../adr/0009-identidad-visual.md)).

## Cambiar de variante: un solo ajuste

1. Edita `variante` en [`identidad.config.json`](../../identidad.config.json) (en la raíz). Valores válidos:

   | Valor                 | Descripción                                                 |
   | --------------------- | ----------------------------------------------------------- |
   | `c1-asa-afinada`      | M nítida; el asa nace del borde exterior de cada poste      |
   | `c2-cinta-plegada`    | Arco bajo y ancho; la V es un pliegue de cinta en dos tonos |
   | `c3-canasta-remaches` | Postes abiertos como canasta y asa alta unida con remaches  |
   | `c3-pliegue`          | El cuerpo y el asa de C3 con el pliegue en dos tonos de C2  |

2. Corre `npm run assets:icons`. Reescribe en `assets/`: `icon.png`, `android-icon-foreground/background/monochrome.png`, `splash-icon.png` (para fondo claro), `splash-icon-dark.png`, `notification-icon.png` y `favicon.png`, y imprime el contraste de la marca contra cada fondo (todos deben dar ≥ 3:1).
3. El siguiente build de EAS ya lleva el ícono nuevo (los recursos nativos se generan al compilar).

Para solo ver otra variante sin cambiar la config: `npm run assets:icons -- --variante c3-pliegue` (sí reescribe `assets/`; vuelve a correr sin la bandera para regresar a la activa). `npm run assets:icons -- --hoja` regenera además los SVG de cada variante y la hoja comparativa [`variantes.png`](variantes.png).

## Dónde se usa cada archivo

| Archivo                                    | Uso                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `icon.png`                                 | Ícono de la app (cuadrado completo; el sistema aplica la máscara)     |
| `android-icon-foreground.png` + fondo      | Ícono adaptable de Android (marca dentro de la zona segura de 66/108) |
| `android-icon-monochrome.png`              | Ícono temático de Android 13+ (silueta)                               |
| `splash-icon.png` / `splash-icon-dark.png` | Pantalla de arranque en modo claro y oscuro                           |
| `notification-icon.png`                    | Ícono pequeño de las notificaciones (blanco sobre transparente)       |

## Archivos de esta carpeta

- `c1-asa-afinada.svg`, `c2-cinta-plegada.svg`, `c3-canasta-remaches.svg`, `c3-pliegue.svg`: cada variante sobre el mosaico oscuro.
- `variantes.png`: hoja comparativa (mosaico oscuro y claro a 256 px, y a 48 px sobre fondo claro y oscuro).
- `opcion-a-bolsa.svg`, `opcion-b-lista.svg`, `opcion-c-monograma.svg`, `variantes-c.png`: bocetos y hoja de la primera ronda (descartados).

El color de acento de la interfaz sigue siendo el verde azulado de la app; el ícono usa ámbar sobre grafito. Si se elige definitivamente esta identidad, queda por decidir si la interfaz adopta también el ámbar (no se cambió).
