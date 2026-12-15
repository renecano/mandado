# Probar con dos celulares

Requisitos: haber completado [SETUP.md](SETUP.md) (Supabase, PowerSync y el development build instalado en **los dos** celulares). Necesitas dos correos distintos.

1. **Celular 1 (Ana):** abre la app → escribe tu correo → llega un código de 6 dígitos → escríbelo. Entras directo. En el perfil cambia tu nombre y color.
2. **Ana:** "Crear hogar" → nombre (p. ej. "Familia") → se crea con la lista "Casa". Entra al hogar → _Invitaciones_ → "Crear invitación" → "Compartir" (llega un código de 6 caracteres y un enlace `mandado://invite/CODE`).
3. **Celular 2 (Beto):** inicia sesión con otro correo → "Tengo un código" → escribe el código (o abre el enlace con la app instalada). Beto ve el hogar y a Ana como miembro.
4. **Lista compartida:** los dos abren "Casa". Ana escribe "leche" → toca la sugerencia → aparece en el celular de Beto en menos de un par de segundos. Beto la palomea → Ana ve la tacha.
5. **Duplicados:** Ana agrega "Leche" otra vez → la app avisa "Leche ya está en la lista" y ofrece sumar cantidad.
6. **Offline:** pon el celular de Beto en modo avión (el indicador dice "Sin conexión"). Beto agrega 3 artículos y palomea 2: el indicador muestra "N cambios pendientes". Mientras, Ana agrega otros 2. Quita el modo avión en el celular de Beto: el indicador pasa a "Subiendo" y luego "Conectado · al día"; los dos celulares muestran la misma lista.
7. **Conflictos (ADR 0003):** con Beto en modo avión, Ana y Beto palomean el mismo artículo; al reconectar queda comprado por quien llegó primero. Prueba también: Ana borra un artículo y Beto lo edita sin conexión → queda borrado.
8. **Seguridad:** una tercera persona con otra cuenta que no use el código no ve nada de este hogar.
9. **Limpiar comprados:** en la lista, el botón al final borra (lógico) todos los comprados en ambos celulares.

10. **Sumas sin conexión:** con los dos en modo avión, cada quien agrega «Leche» (que ya está) y toca «Sumar cantidad». Al reconectar, la cantidad refleja las dos sumas.
11. **Deshacer:** Ana borra un artículo y toca «Deshacer» en el aviso: vuelve en los dos celulares.
12. **Sesión vencida:** deja un celular en modo avión más de una hora y ábrelo: entra directo a sus datos. Al quitar el modo avión, en menos de un minuto vuelve a decir «Conectado».

13. **Quién entró:** Ana abre el hogar → en _Invitaciones_ aparece Beto bajo el código que usó, también si después revoca la invitación.

## Fases 2 a 6 (lo nuevo)

Antes de empezar: el build debe ser **posterior a las Fases 2–6**, la Edge Function `send-notifications` desplegada, `powersync/sync-streams.yaml` vuelto a desplegar en el panel de PowerSync y las llaves de avisos (Firebase) puestas (ver [SETUP.md](SETUP.md)). Sin eso, todo lo de los avisos (puntos 14, 16 y 17) no llegará y lo demás sí funciona.

14. **Tiendas y precios (Fase 2):** Ana abre un artículo → elige tienda **Costco** y pone el precio **$38.50**. En el celular de Beto aparece la tienda y el precio. Beto agrega otra tienda con otro precio: el artículo muestra el más reciente por tienda.
15. **"Voy a" (Fase 2):** Ana, en la lista, toca **Voy a…** → Costco. Beto ve el aviso "Ana va a Costco" en la lista y, si activó los avisos, le llega la notificación (una sola, agrupada, aunque Ana agregue varios artículos seguidos).
16. **Avisos agrupados:** Ana agrega 3 artículos en 10 segundos. Beto recibe **una** notificación ("Ana agregó 3 artículos"), no tres. Al tocarla se abre la lista. En Perfil → Avisos, Beto apaga "comentarios" y Ana comenta: no llega nada.
17. **Comentarios (Fase 3):** Beto abre un artículo → **Comentarios** → "La marca azul" → en el celular de Ana aparece el comentario, el artículo muestra el contador y le llega la notificación con el texto. Prueba también borrar un comentario propio y que no se pueda borrar el de otra persona.
18. **Historial (Fase 3):** Hogar → **Actividad**: aparecen "Ana agregó Leche", "Beto palomeó…", "Beto comentó…" con quién y cuándo, en orden. Nadie puede editarlo ni borrarlo desde la app.
19. **Escanear ticket (Fase 4):** Ana → lista → **Escanear ticket** → fotografía un ticket real → revisa la pantalla de confirmación: tienda y fecha detectadas, renglones, y cuáles se ligaron con artículos de la lista (los dudosos se marcan). Corrige lo que esté mal → **Guardar**. Los artículos ligados quedan palomeados en los dos celulares y el precio queda en la tienda. Después **no queda foto** en la galería ni en la app (se puede comprobar en los archivos del teléfono). Prueba también **elegir de la galería** y un ticket ilegible: la app debe decir que no entendió y dejarte capturar a mano.
20. **Historial de compras (Fase 4):** Hogar → **Tickets**: el ticket aparece con su total; ábrelo y bórralo: desaparece en los dos celulares y las compras que generó también.
21. **Sugerencias (Fase 5):** con un hogar que ya tenga varias compras de un producto (marca "Leche" como comprada 3 veces en días distintos; se puede adelantar con tickets de fechas pasadas), en la lista aparece **"Se te está acabando"** con la leche, el rango de días y la última tienda y precio. **Agregar** la pone en la lista en los dos celulares y la sugerencia desaparece. **Descartar** la oculta unos días en **los dos** celulares. Con una sola compra, avisa que es un estimado por categoría.
22. **Aislamiento:** una tercera cuenta que no pertenece al hogar no ve tiendas, precios, comentarios, actividad, tickets ni sugerencias.
23. **Invitación por enlace (Fase 6):** con el sitio publicado y `EXPO_PUBLIC_INVITE_WEB_BASE` puesto, Ana comparte la invitación: el mensaje trae un enlace `https://renecano.com/mandado/invitar/CÓDIGO`. En un celular **con** la app, abre la app en "Unirme" con el código; en uno **sin** ella, abre la página con el código. (Si el sitio aún no está publicado, el mensaje trae `mandado://invite/CÓDIGO`.)
24. **Borrar cuenta (Fase 6):** con una cuenta **de prueba** (no la tuya): Perfil → **Borrar mi cuenta** → la pantalla lista qué se borra y qué se queda → escribe BORRAR → confirmar. Vuelve al inicio de sesión. Si esa cuenta estaba en un hogar compartido con Ana, Ana sigue viendo la lista y los artículos, **sin el nombre** de quien se fue (y si era la única propietaria, Ana pasa a serlo). Con la cuenta en modo avión el botón no deja borrar y lo dice.
25. **Claro y oscuro, lector de pantalla:** repite los pasos 14–21 con el tema oscuro del sistema y con TalkBack encendido: todos los botones se anuncian por su nombre (p. ej. "Agregar Leche a la lista", no solo "Agregar").

Si algo no coincide con lo descrito, anótalo con la hora: sirve para revisar los registros.
