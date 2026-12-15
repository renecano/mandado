# Medir la latencia desde el celular

Qué mide: el **ida y vuelta** real entre celular y laptop con el reloj del celular, incluyendo `op-sqlite`, Hermes, el WebSocket de React Native y la red (Wi-Fi o datos). No se pueden restar marcas de tiempo de dos aparatos porque sus relojes no coinciden; por eso se mide una vuelta completa con un solo reloj.

```
celular: escribe "lat-…-1" (t0) → sube → servidor → PowerSync → laptop
laptop : lo ve y lo palomea, anotando en la nota cuánto tardó en reaccionar
laptop → sube → servidor → PowerSync → celular: lo ve palomeado (t1)
muestra = (t1 − t0) − reacción de la laptop
```

Son **dos** recorridos de sincronización: no es la latencia de un sentido, y dividirla entre dos sería una estimación (se reporta como lo que es).

## Cómo hacerlo

1. **Instalar el build "measure"** (contiene la pantalla de medición; los demás builds no la tienen): `eas build --profile measure --platform android` y abrir el enlace desde el celular.
2. En la app, crea un **hogar de prueba solo para ti** (p. ej. "Prueba medición"). No uses un hogar real: se agregan y borran 100 artículos y la laptop entra como miembro temporal.
3. En la laptop, con `.env` lleno:
   ```bash
   npm run measure:phone -- --email tu@correo.com
   ```
   (si estás en más de un hogar, agrega `--household <id>` con el de prueba). El correo solo sirve para encontrar tu hogar en tu propio proyecto de Supabase.
4. En el celular: Hogar de prueba → **Medir ida y vuelta (solo pruebas)** → elige **Wi-Fi** → **Empezar**. Tarda unos 3–4 minutos. Al terminar, **Compartir resultado (JSON)** y guárdalo (p. ej. en `docs/results/phone-wifi.json`).
5. Repite con **Datos móviles** (apaga el Wi-Fi del celular y elige "Datos móviles").
6. El script de la laptop termina solo y borra su cuenta efímera.

## Qué reporta

`net` (ida y vuelta menos la reacción de la laptop): p50, p95, mínimo, máximo y media; `roundTrip` y `turnaround` por separado; muestras perdidas (no llegaron en 30 s). Cada muestra va en el JSON.

## Límites

- Es ida y vuelta, con la laptop en medio; la laptop también está en una red (la suya).
- Pierde las muestras en que la laptop no respondió a tiempo; se cuentan como `lost`, no se promedian.
- Una corrida por red; para variación entre horas o días hay que repetirla.
- Con el celular en modo ahorro de batería o la pantalla apagada los números cambian: dejar la pantalla encendida.
- La reacción de la laptop se mide en su proceso (mide su propio retraso hasta la escritura local); no incluye su subida, que sí está en el ida y vuelta.
