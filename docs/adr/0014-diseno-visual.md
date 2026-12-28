# ADR 0014: diseño visual propio

- Estado: aceptada (2026-12-28)
- Continúa: [ADR 0009](0009-identidad-visual.md) (el ícono no cambia)

## Contexto

René usó la app web y no le gustó: botones grandes de colores apilados, aspecto simple y genérico. Todas las pantallas eran texto del sistema, cajas con contorno y botones a todo lo ancho con el mismo peso.

## Decisión

- **Seña propia:** el tejido de la bolsa de mandado (`src/components/Weave.tsx`). Va en la portada, en el avance de la lista (la bolsa se teje con lo que ya se compró), en el total de la tienda, en los tickets y en las pantallas vacías. En ningún otro lado: si está en todas partes deja de decir algo.
- **Color:** verde del tejido para lo que se toca, neutros verdosos para lo demás. Cada pasillo tiene su color, pero solo en el ícono (`src/features/items/categoryLook.ts`).
- **Tipografía:** Sansita en títulos y Asap en el resto (ambas de Omnibus-Type, licencia OFL), incluidas en `assets/fonts`; no se pide nada a internet.
- **Botones:** a lo más uno relleno por pantalla. Las alternativas van en tono suave, cancelar y borrar en texto, y la navegación en renglones (`Group` y `Row`), no en botones.
- **Íconos:** de línea, copiados de Lucide (ISC) en `src/components/iconPaths.ts`.

Tamaños, colores y fuentes salen de `src/components/Text.tsx` y `src/lib/theme.ts`; las pantallas no los repiten.

## Consecuencias

- Se conservan los nombres para lector de pantalla, las áreas táctiles de 44 y el contraste AA, con prueba para los colores nuevos, también los de pasillo.
- El inicio muestra las listas con lo que falta: se llega a la lista en un toque en lugar de dos.
- Las capturas del README son de la versión anterior y se renuevan con el E2E de Android.
- La demo comparte pantallas y también cambia de aspecto.
