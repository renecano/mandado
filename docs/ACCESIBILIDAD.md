# Accesibilidad: revisión de todas las pantallas (2026-12-17)

Qué se revisó y cómo. Lo verificable por código está fijado con pruebas (`src/lib/__tests__/theme.test.ts` y `scripts/__tests__/a11yStatic.node-test.ts`); lo que necesita un lector de pantalla real queda como lista de comprobación manual al final.

## Resultados de la revisión

| Criterio                                                   | Resultado                                                                                                                                                                                                                         | Respaldo                          |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Contraste del texto (WCAG 1.4.3, ≥ 4.5:1)                  | Cumple en claro y oscuro: texto 16.7/17.3, texto atenuado 7.3/7.5, botón primario 5.5/7.8, peligro 6.2/6.8, éxito 4.8/10.8                                                                                                        | `theme.test.ts`                   |
| Contraste de contornos de campos y botones (1.4.11, ≥ 3:1) | **Fallaba**: el contorno `border` daba 1.42:1 (claro) y 1.72:1 (oscuro). Se agregó `borderStrong` (4.6:1 y 5.1:1) en campos, botones secundarios, chips y el interruptor apagado; `border` queda solo para divisiones decorativas | `theme.test.ts`                   |
| Área táctil mínima (44 pt)                                 | Cumple: `MIN_TOUCH` en 78 usos; ningún `Pressable` sin tamaño mínimo ni `hitSlop`                                                                                                                                                 | revisión estática (script del PR) |
| Rol de cada control (`accessibilityRole`)                  | Cumple en todos los `Pressable`                                                                                                                                                                                                   | `a11yStatic.node-test.ts`         |
| Etiqueta de controles sin texto (íconos)                   | Cumple: todo `Pressable` sin `<Text>` propio trae `accessibilityLabel`                                                                                                                                                            | `a11yStatic.node-test.ts`         |
| Etiqueta de campos de texto                                | Cumple: todo `TextInput` trae `accessibilityLabel` (el placeholder no cuenta como etiqueta)                                                                                                                                       | `a11yStatic.node-test.ts`         |
| Encabezados                                                | Cada pantalla con texto marca su título con `accessibilityRole="header"`                                                                                                                                                          | `a11yStatic.node-test.ts`         |
| Tamaño de letra del sistema                                | Ningún texto desactiva `allowFontScaling`                                                                                                                                                                                         | `a11yStatic.node-test.ts`         |
| Estados (seleccionado, deshabilitado, ocupado)             | `accessibilityState` en botones, chips y casillas                                                                                                                                                                                 | pruebas de componentes            |
| Modo oscuro y claro                                        | Las pantallas se ven en los dos (capturas del E2E)                                                                                                                                                                                | E2E, capturas en el README        |
| No depender solo del color                                 | El estado «comprado» se marca además con tachado y la casilla con palomita; los errores llevan texto                                                                                                                              | revisión manual                   |

## Lista manual con TalkBack (no se pudo automatizar)

Hacer en un teléfono Android con TalkBack activado (Ajustes → Accesibilidad → TalkBack) y letra del sistema al máximo:

1. Iniciar sesión y verificar el código: el foco avanza título → correo → botón, y anuncia errores.
2. Lista: palomear un artículo anuncia «marcado como comprado»; el botón de comentarios dice el nombre del artículo.
3. Agregar un artículo y deshacer un borrado (el aviso debe leerse).
4. «Voy a una tienda»: cada tienda se lee con su número de pendientes.
5. Escanear ticket y pantalla de revisión: cada campo se lee con su nombre y el error de importe se anuncia.
6. Borrar mi cuenta: el campo de confirmación y el botón deshabilitado lo anuncian.
7. Con letra al 200 %: ningún botón queda cortado y las pantallas se desplazan.

## Límites

- No hay pruebas con personas usuarias de lector de pantalla: lo anterior es revisión de código y de contraste.
- El orden de foco se deja al orden de lectura natural de React Native; no se fijó manualmente.
- Las animaciones del sistema (reducir movimiento) no se evaluaron: la app casi no anima.
