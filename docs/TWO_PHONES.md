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

Si algo no coincide con lo descrito, anótalo con la hora: sirve para revisar los registros.
