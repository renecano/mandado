# Pendientes de René

Todo lo que falta y solo puedes hacer tú, **en orden**, para hacerlo en una sola sentada (≈ 1.5 a 2 horas, sin contar descargas). Cada paso dice qué menú tocar, qué botón pulsar, qué escribir y **qué decirme al terminar**. Lo que ya hice yo está en la última sección, para que no lo repitas.

> Regla: ningún secreto (llaves, archivos `.json` de Firebase) se pega en el chat ni se sube al repo. Cuando un paso diga «avísame», basta con la frase que te propongo.

## Orden y tiempo

| #   | Qué                                                             | Tiempo    | Desbloquea                                             |
| --- | --------------------------------------------------------------- | --------- | ------------------------------------------------------ |
| 1   | Desplegar las reglas de sync en tu PowerSync                    | 5 min     | Que la app real (no el E2E) vea tiendas, compras, etc. |
| 2   | Firebase (proyecto, `google-services.json`, llave FCM V1) y EAS | 25 min    | Avisos push en el APK de la familia                    |
| 3   | Elegir ícono                                                    | 2 min     | Build final con el ícono definitivo                    |
| 4   | Fotos de tickets                                                | 30–40 min | Evaluación del OCR                                     |
| 5   | Descargar dunnhumby                                             | 10 min    | Backtest de las predicciones                           |
| 6   | Descargar Profeco                                               | 10 min    | Precios de referencia / cobertura Toluca-Metepec       |
| 7   | Cuando yo te pase los APK: instalar y medir desde el celular    | 30 min    | Cifras finales de latencia en celular                  |
| 8   | Prueba con dos celulares y el video                             | 1 h       | Demo del README                                        |

Los pasos 1 a 6 no dependen entre sí; haz primero el 1 y el 2.

---

## 1. Desplegar `sync-streams.yaml` en PowerSync (5 min)

Tu instancia de PowerSync Cloud todavía tiene las reglas de la Fase 1: no manda tiendas, precios, compras, comentarios, historial ni sugerencias. (El E2E automático ya no lo necesita: usa su propio PowerSync.)

1. Abre el archivo `powersync/sync-streams.yaml` del repo (en `D:\Documentos\proyectos\mandado`, después de `git pull`) y **copia todo su contenido** (Ctrl+A, Ctrl+C).
2. Entra a <https://dashboard.powersync.com> e inicia sesión.
3. Elige tu proyecto y la instancia de Mandado.
4. En el menú lateral pulsa **Sync Streams** (en algunas versiones del panel se llama _Sync Rules_).
5. Borra todo lo que hay en el editor (Ctrl+A, Supr) y **pega** lo que copiaste (Ctrl+V).
6. Pulsa **Validate** si existe; debe decir que es válido. Luego pulsa **Deploy**.
7. Espera a que el estado de la instancia vuelva a **Running** (1 a 2 minutos).

Si el validador marca un error, copia el mensaje completo y mándamelo.

**Avísame con:** «Listo PowerSync» (o el mensaje de error).

---

## 2. Firebase y EAS: avisos push (25 min)

Sin esto el APK compila e instala, pero **no recibe avisos**. Son tres cosas distintas; no las mezcles.

### 2a. Crear el proyecto y registrar la app

1. Abre <https://console.firebase.google.com> con tu cuenta de Google.
2. **Create a project** (o _Add project_) → nombre `mandado` → **Continue**. Desactiva Google Analytics → **Create project** → **Continue**.
3. En la página del proyecto pulsa el **ícono de Android** (robot verde) para agregar una app.
4. En **Android package name** escribe exactamente `mx.mandado.app` (sin espacios). El apodo es opcional (`Mandado`). Deja vacío el SHA-1. Pulsa **Register app**.
5. Pulsa **Download google-services.json** y guarda el archivo en `D:\Documentos\proyectos\mandado\google-services.json`. (Está en `.gitignore`: nunca se sube.) Pulsa **Next** hasta el final y **Continue to console**; ignora las instrucciones de Gradle.

> El build de medición (`mx.mandado.app.measure`) no usa push, así que **no** hace falta registrarlo en Firebase.

### 2b. Subir `google-services.json` a EAS (solo `development` y `preview`)

Opción A, desde el navegador:

1. Entra a <https://expo.dev> → tu cuenta `renecano` → proyecto **mandado**.
2. Menú lateral: **Environment variables** → **Create variable**.
3. **Name:** `GOOGLE_SERVICES_JSON`. **Type:** `File`. **Visibility:** `Sensitive`. En **Value** sube el archivo `google-services.json`.
4. En **Environments** marca **solo** `Development` y `Preview` (deja `Production` sin marcar). Pulsa **Save**.

Opción B, por consola (en `D:\Documentos\proyectos\mandado-work`):

```bash
npx -y eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment development --environment preview --visibility sensitive
```

### 2c. La llave FCM V1 (cuenta de servicio) para que Expo pueda enviar

1. En Firebase: engrane ⚙ junto a _Project Overview_ → **Project settings** → pestaña **Service accounts**.
2. Pulsa **Generate new private key** → **Generate key**. Se descarga un `.json`. **Es un secreto**: no lo abras en el chat ni lo subas al repo.
3. En <https://expo.dev> → proyecto **mandado** → **Credentials** → **Android** → **mx.mandado.app** (si no aparece, pulsa _Add application identifier_ y escribe `mx.mandado.app`).
4. Sección **FCM V1 service account key** → **Add a service account key** → sube el `.json` del paso 2 → **Save**.
5. Borra el `.json` de Descargas y vacía la papelera.

**Avísame con:** «Listo Firebase» (sin pegar ningún archivo). Yo compruebo que `GOOGLE_SERVICES_JSON` aparece en `eas env:list development` y `preview` y que no está en `production`.

---

## 3. Elegir ícono (2 min)

Abre `docs/identidad/variantes.png` (en el repo) y mira las cuatro variantes en grande y a 48 px. Ahora mismo está aplicada **C2 · cinta plegada** de forma provisional.

Para cambiar: no hace falta que hagas nada técnico; **dime cuál** (`c1-asa-afinada`, `c2-cinta-plegada`, `c3-canasta-remaches` o `c3-pliegue`) y yo cambio `identidad.config.json` y regenero. Si prefieres hacerlo tú: edita `variante` en `identidad.config.json` y corre `npm run assets:icons` (ver `docs/identidad/README.md`).

**Avísame con:** «Ícono: <nombre>» o «Me quedo con C2».

---

## 4. Fotos de tickets (30–40 min)

Se necesitan **20 a 30 tickets reales** de varias cadenas (Costco, Sam's Club, Walmart, Bodega Aurrerá, Soriana, Chedraui, La Comer, Garis, Oxxo, algún mercado o tiendita; mínimo 3 por cadena si se puede). Con menos de 3 por cadena solo se reportan globales.

**Cómo tomarlas**

- Ticket **plano** sobre una mesa, luz de día o lámpara de frente (sin sombra de tu mano ni brillo).
- Toda la hoja dentro del encuadre, de arriba (nombre de la tienda) a abajo (total). Si es largo, tómalo en 2 fotos en orden: «`_a`» (arriba) y «`_b`» (abajo).
- Cámara del celular en foto normal (no panorámica ni modo retrato). Sin flash.
- Incluye tickets arrugados o con letra borrosa: son los casos que importan.

**Qué tapar (antes de pasarlas a la laptop)** con un papel opaco o un marcador negro sobre el ticket, **no** con filtros de la galería:

- Tu nombre o el de otra persona, dirección, teléfono, RFC de tu factura.
- Número de tarjeta, últimos dígitos, aprobación/autorización y firmas.
- Folio de monedero o programa de lealtad, correo.
- **No** tapes la tienda, la fecha, los renglones ni los importes.

**Dónde dejarlas:** copia las fotos a `D:\Documentos\proyectos\mandado-tickets\` (carpeta nueva, **fuera** del repo). Nómbralas `tienda_numero.jpg` (por ejemplo `costco_01.jpg`, `walmart_02_a.jpg`). Se quedan en tu laptop; nunca se suben a internet.

**Qué pasa después:** el OCR corre en el teléfono con la pantalla de evaluación de un build de desarrollo, que yo te mando al final (paso 7). Las etiquetas (tienda, fecha, total, renglones) las hago yo viendo las fotos. Cuando tengas las fotos listas, no hay que hacer nada más hasta que te pase ese build.

**Avísame con:** «Listas las fotos: N tickets de estas cadenas: …».

---

## 5. Descargar dunnhumby «The Complete Journey» (10 min)

Datos de compras de supermercado de **EE. UU.**; se usan solo para medir el método de predicción (no son de México). Ya aceptaste sus términos de uso no comercial; yo solo publico métricas agregadas.

1. Abre <https://www.dunnhumby.com/source-files/>.
2. Busca **The Complete Journey** y pulsa **Download** (si pide un formulario con tu correo, llénalo; **avísame si lo pide**).
3. Descomprime el `.zip` en `D:\Documentos\proyectos\mandado-data\dunnhumby\` (carpeta nueva, fuera del repo). Debes tener al menos `transaction_data.csv` y `product.csv`.
4. Verifica que `transaction_data.csv` pesa decenas de MB (no unos KB).

**Avísame con:** «Listo dunnhumby» y si pidió registro.

---

## 6. Descargar Profeco «Quién es Quién en los Precios» (10 min)

El servidor de datos.gob.mx bloquea las descargas automáticas, por eso va a mano.

1. Abre <https://datos.gob.mx> y en el buscador escribe `Quién es Quién en los Precios`. Abre el conjunto de datos de **Profeco**.
2. Anota (o toma captura de) lo que dice la ficha: **Licencia**, **Frecuencia de actualización**, **Fecha de última actualización** y **cobertura**.
3. En **Recursos** descarga los **CSV más recientes** (los 2 o 3 últimos periodos; son archivos grandes). Si hay un diccionario de datos, descárgalo también.
4. Guárdalos en `D:\Documentos\proyectos\mandado-data\profeco\` (carpeta nueva, fuera del repo).

**Avísame con:** «Listo Profeco», la licencia que decía y los periodos que bajaste. Yo filtro Toluca y Metepec y te digo qué cobertura hay; si no aparecen, uso la ciudad más cercana con su fecha visible y lo digo.

---

## 7. Instalar los APK y medir desde el celular (30 min)

Esto lo pides tú **después** de los pasos 1 a 6: es cuando yo lanzo los builds (el `preview` que usa la familia, el `measure` para medir y uno de desarrollo para el OCR). Te paso los tres enlaces.

**Instalar un APK en Android**

1. Abre el enlace de EAS desde el celular y pulsa **Install** (o descarga el `.apk`).
2. Si Android lo bloquea: **Ajustes → Seguridad → Instalar apps desconocidas** → elige Chrome (o el navegador usado) → activa **Permitir desde esta fuente**.
3. Abre el `.apk` descargado → **Instalar**. Si te pregunta por Play Protect, pulsa **Instalar de todos modos**.

El APK `measure` se instala **junto** al normal (otro applicationId, se llama «Mandado (medición)»); no lo reemplaza.

**Medición de latencia desde el celular** (detalle y límites en `docs/MEDICION_CELULAR.md`)

1. En «Mandado (medición)» inicia sesión y crea un **hogar de prueba solo para ti** (por ejemplo «Prueba medición»). No uses un hogar real: se agregan y borran 100 artículos.
2. En la laptop, en `D:\Documentos\proyectos\mandado` (donde está tu `.env`): `npm run measure:phone -- --email tu@correo.com` (tu correo de Mandado; solo se usa localmente para encontrar tu hogar). Si estás en más de un hogar, agrega `--household <id>` con el de prueba.
3. En el celular: hogar de prueba → **Medir ida y vuelta (solo pruebas)** → **Wi-Fi** → **Empezar** (tarda 3–4 minutos con la pantalla encendida) → **Compartir resultado (JSON)** y guárdalo como `phone-wifi.json`.
4. Repite apagando el Wi-Fi: elige **Datos móviles** y guarda `phone-datos.json`.

**OCR:** en el build de desarrollo → hogar → **Tickets y compras** → botón **Evaluación de OCR (desarrollo)** al final → elige las fotos de `mandado-tickets` (cópialas antes al celular) → comparte el texto resultante a la laptop (sin imágenes) y avísame.

**Avísame con:** «Medí en Wi-Fi y en datos», y cuándo está compartido el texto del OCR.

---

## 8. Prueba con dos celulares y video (1 h)

- Prueba funcional: sigue `docs/TWO_PHONES.md` completo (pasos 1 a 25). Anota qué paso falla y en qué celular.
- Video de 60–90 s para el README: guion y lista de tomas en `docs/GUION_VIDEO.md`. Súbelo a donde quieras y pásame el enlace (o guarda el `.mp4` en `D:\Documentos\proyectos\mandado-data\`).

**Avísame con:** «Prueba dos celulares: todo bien» o la lista de pasos que fallaron.

---

## Ya hecho por mí (no lo repitas)

- Secretos de GitHub para las mediciones contra tus servicios reales (`MANDADO_*`), variables `EXPO_PUBLIC_*` en EAS `development` y `preview`, Edge Function `send-notifications` desplegada en `mandado-dev`.
- **Vault** (`push_function_url` y `push_function_key`) creado en `mandado-dev` con `supabase db query --remote`, leyendo la llave anon de tu `.env` sin imprimirla.
- SMTP con Resend (lo hiciste tú).
- E2E hermético en GitHub Actions: Supabase local, PowerSync autoalojado con las reglas del commit y Maestro; no toca tus servicios.

## Lo que haré yo cuando termines

En este orden, cada uno con su PR y CI verde:

1. **Evaluación del OCR** con tus fotos: etiquetar, `npm run eval:split` y `npm run eval:tickets`; preguntarte antes de cualquier comparación con visión en la nube; llenar `docs/EVALUACION_TICKETS.md`.
2. **Backtest de predicciones** con dunnhumby (`npm run backtest:restock`) y llenar `docs/EVALUACION_PREDICCIONES.md` (y cotejar los valores por categoría con lo aprendido).
3. **Profeco**: confirmar la licencia, filtrar Toluca y Metepec, reportar cobertura y fechas, actualizar `docs/DATOS_EXTERNOS.md`.
4. **Builds**: `preview` (APK de la familia, sin Metro), `measure` (medición) y `development` (OCR); pasarte los enlaces.
5. **RESULTS.md y README con las cifras finales** (OCR, predicciones, latencia desde celular), y cerrar el ROADMAP.
