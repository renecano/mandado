# ADR 0009 — Identidad visual (ícono, splash, color)

- Estado: **dirección C elegida (2026-12-15); C2 aplicada de forma provisional (2026-12-17) a la espera de la elección definitiva.** Cambiar de variante es un solo ajuste: ver [docs/identidad/README.md](../identidad/README.md).
- Fecha: 2026-12-19

## Contexto

Para publicar en Google Play hacen falta ícono adaptable (primer plano, fondo y monocromo), pantalla de arranque (splash, claro y oscuro) e ícono de notificación (blanco sobre transparente). Hoy son los de la plantilla. El color de acento actual de la app es verde azulado `#0F766E` (claro) / `#5EEAD4` (oscuro); el fondo claro es `#FAFAF7` y el oscuro `#121110`.

## Requisitos (valen para cualquier opción)

- Se lee a 48 px (ícono de lanzador) y como silueta de un solo color (ícono monocromo de Android 13 y notificaciones).
- Contraste suficiente en claro y oscuro (se verifica con la herramienta de contraste antes de aplicar).
- Sin texto dentro del ícono (se traduce mal y no se lee pequeño).
- Dibujo propio en SVG, sin recursos de terceros: no hay licencias que atribuir.

## Opciones (bocetos en [`docs/identidad/`](../identidad))

|                                                                     | Concepto                                          | Colores                         | Pros                                                                                                 | Contras                                                                                                         |
| ------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **A. Bolsa con palomita** ([svg](../identidad/opcion-a-bolsa.svg))  | Una bolsa del súper con la palomita de "comprado" | Verde azulado `#0F766E` + crema | Dice "súper" y "hecho" de un vistazo; coincide con el acento actual (no hay que cambiar nada más)    | Muchas apps de listas usan bolsa o carrito: poco distintiva                                                     |
| **B. Lista con palomitas** ([svg](../identidad/opcion-b-lista.svg)) | Una hoja de lista con renglones palomeados        | Terracota `#C2410C` + crema     | Es literalmente lo que hace la app; el terracota es cálido y se distingue entre apps verdes y azules | Obliga a cambiar el acento de la app a terracota (o vivir con dos colores); la silueta monocroma es menos clara |
| **C. M como canasta** ([svg](../identidad/opcion-c-monograma.svg))  | La "M" de Mandado con asa de canasta              | Casi negro + ámbar `#F59E0B`    | Más distintiva y con carácter                                                                        | Una letra dice menos de qué hace la app; ámbar sobre claro necesita cuidar el contraste                         |

## Recomendación

**A**, por coherencia con la app tal como está (color de acento, pantallas ya probadas en claro y oscuro) y porque su silueta monocroma es la más legible. Si se busca más personalidad que continuidad, **B**.

## Qué se hará al elegir

1. Exportar `icon.png` (1024), `android-icon-foreground/background/monochrome.png`, `splash-icon.png` y `notification-icon.png` desde el SVG elegido con un script reproducible (`npm run assets:icons`, `sharp`).
2. Actualizar color del splash y de las notificaciones en `app.json` si cambia el acento.
3. Revisar contraste de los textos de la app con el acento nuevo (si es B o C), en claro y oscuro.
4. Nuevo build de EAS para verlo en el teléfono.

## Decisión

Dirección **C** (monograma con asa). Los tres bocetos de arriba se descartaron por genéricos y se trabajaron tres variantes nuevas, con una M dibujada a medida (postes de 52 en una cuadrícula de 512, picos planos, valle con muesca), el asa integrada a los postes, profundidad sutil (degradado, filo de luz y sombra suave) y revisadas a 48 px sobre fondos claro y oscuro:

| Variante                                                                  | Idea                                                                              |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **C1 asa afinada** ([svg](../identidad/c1-asa-afinada.svg))               | M nítida; el asa nace del borde exterior de cada poste y se adelgaza hacia arriba |
| **C2 cinta plegada** ([svg](../identidad/c2-cinta-plegada.svg))           | Arco más bajo y ancho; la V se lee como un pliegue de cinta con dos tonos         |
| **C3 canasta con remaches** ([svg](../identidad/c3-canasta-remaches.svg)) | Postes abiertos hacia arriba como canasta y asa delgada y alta unida con remaches |

Hoja comparativa (mosaico oscuro y claro, y 48 px sobre fondo claro y oscuro): [`variantes-c.png`](../identidad/variantes-c.png).

Provisional: **C2** aplicada con `npm run assets:icons` (ícono, adaptativo, monocromo, splash claro y oscuro, notificación y favicon, con contraste ≥ 3:1 comprobado por el script). Se agregó la variante `c3-pliegue` (C3 con el pliegue en dos tonos de C2) para compararla; la hoja con las cuatro está en [`variantes.png`](../identidad/variantes.png). Pendiente: elección definitiva.
