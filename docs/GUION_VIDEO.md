# Guion y tomas: video de demostración (60–90 s)

Como la app no se publica, el video es la forma en que otra persona la ve funcionar. Este guion está pensado para **dos celulares sincronizando** en la misma toma y dura unos 80 segundos.

## Antes de grabar

- Dos celulares con el APK `preview` instalado (Ana y Beto, ya dentro del mismo hogar «Familia»). Modo claro en los dos; el modo oscuro se enseña en la toma 9.
- Lista del súper con 4 o 5 artículos sembrados (leche, huevo, tortillas, jabón, aguacate) para que la pantalla no se vea vacía.
- Cinco minutos antes, abre la app en los dos con red y espera el indicador «Conectado · al día». Silencia notificaciones de otras apps y activa «No molestar» salvo la de Mandado.
- Ticket de papel limpio y con buena luz (uno que no tenga datos que no quieras mostrar; si trae nombre o tarjeta, tápalos con papel).
- Un tercer apoyo: un tripié o dos libros para dejar un celular quieto, y otro celular o cámara para grabar **a los dos juntos** desde arriba. Alternativa sin cámara externa: graba la pantalla de cada celular por separado (grabador de pantalla de Android) y júntalos lado a lado en un editor (CapCut, DaVinci Resolve o Clipchamp).
- Pon el celular de Beto en modo avión para la toma 6 (el «sin conexión»). Aviso: en modo avión no llegan los avisos push; es parte de la toma.

## Guion

| Tiempo  | Toma                                | Qué se ve                                                                                                                                                          | Qué se dice (texto en pantalla)                                |
| ------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| 0–6 s   | 1. Los dos celulares, lista abierta | Plano cenital de los dos celulares con la misma lista                                                                                                              | «Una lista de compras para toda la familia»                    |
| 6–16 s  | 2. Agregar y ver aparecer           | Ana escribe «Café» y lo agrega; en el celular de Beto aparece en menos de un segundo                                                                               | «Ana agrega. Beto lo ve al instante»                           |
| 16–24 s | 3. Palomear                         | Beto marca «Huevo» como comprado; en el de Ana se tacha                                                                                                            | «Y se tacha en el otro celular»                                |
| 24–36 s | 4. Tiendas y precios                | En «Café» Ana marca Costco y Sam's y escribe el precio; toca «Voy a una tienda», elige Costco y se ve «Voy a Costco» con el «Total estimado»                       | «Qué comprar en cada tienda y cuánto cuesta»                   |
| 36–42 s | 5. Aviso push                       | Beto toca «Avisar a los demás que voy»; en el celular de Ana llega el aviso agrupado (y su lista muestra «Beto va a Costco»)                                       | «Aviso agrupado a la familia»                                  |
| 42–54 s | 6. Sin conexión                     | Beto activa modo avión, agrega «Pilas» y palomea «Tortillas»; se ve el indicador «Sin conexión · 2 cambios pendientes»; desactiva el modo avión y todo llega a Ana | «Sin señal en el súper, sin problema: se sincroniza al volver» |
| 54–66 s | 7. Escanear ticket                  | Ana abre «Tickets y compras» → «Escanear ticket», fotografía el ticket, revisa los renglones leídos y confirma; los artículos quedan comprados con su precio       | «El ticket se lee en el teléfono; tú confirmas»                |
| 66–74 s | 8. Sugerencias                      | Pantalla de lista con «Se te está acabando» mostrando una sugerencia con su rango («entre 6 y 9 días») y Ana toca «Agregar»                                        | «Sugiere qué se acaba, y dice qué tan seguro está»             |
| 74–80 s | 9. Modo oscuro y cierre             | Los dos celulares cambian a modo oscuro; cierre con el nombre del proyecto y la dirección del repositorio                                                          | «Mandado · github.com/renecano/mandado»                        |

Si pasas de 90 s, quita la toma 8 (las sugerencias necesitan historial y se explican mejor en el README); no recortes la 6, que es la que prueba el sin conexión.

## Notas de toma

- **Toma 2 y 3:** deja el reloj o un cronómetro de pantalla visible en el encuadre si quieres que se aprecie la latencia; la medida real está en [RESULTS.md](RESULTS.md) (no la anuncies en el video si no la has repetido en el APK `preview`).
- **Toma 5:** el aviso tarda hasta unos 30 s en llegar si la función de envío acaba de despertar; graba la toma varias veces y usa la mejor. Requiere Firebase configurado (ver [SETUP.md](SETUP.md) §1b).
- **Toma 7:** si el escáner de Google no se abre, la app ofrece cámara de respaldo; usa el que funcione en tu celular y no muestres el ticket con datos personales.
- **Sin voz en off:** los textos de la tercera columna van como subtítulos grandes (una línea) para que el video se entienda en silencio, como se ve en un portafolio.
- Exporta en vertical 9:16 para redes y en horizontal 16:9 para el README (los dos celulares lado a lado). El GIF del README sale de la toma 2 y 3 (≤ 10 s, 480 px de ancho).

## Lista de tomas de apoyo (para editar)

1. Plano detalle: el indicador de sincronización pasando de «Sin conexión» a «Conectado · al día».
2. Plano detalle: el aviso push en la pantalla bloqueada.
3. Plano detalle: pantalla «Voy a Costco» con el total.
4. Plano detalle: pantalla de revisión del ticket con una línea corregida a mano.
5. Plano general: la mesa con los dos celulares y el ticket (sirve de apertura alternativa).
6. Pantalla de «Borrar mi cuenta» (opcional, para mostrar el cuidado con los datos).
