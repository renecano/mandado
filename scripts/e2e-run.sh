#!/usr/bin/env bash
# Corre dentro del emulador (lo invoca el workflow e2e). Instala la app, corre los dos flujos de Maestro y
# deja capturas y reporte en e2e-out/.
set -euo pipefail

APK=$(ls android/app/build/outputs/apk/release/*.apk | head -n 1)
mkdir -p e2e-out

# El emulador de CI es lento y el lanzador a veces muestra «no responde» encima de la app; ocultar esos
# diálogos y esperar a que el sistema se asiente antes de empezar.
adb shell settings put global hide_error_dialogs 1 || true
sleep 20

adb install -r "$APK"
adb shell cmd uimode night no
adb logcat -c || true

status=0
maestro test .maestro/01-recorrido-claro.yaml \
  -e E2E_EMAIL="$E2E_EMAIL" -e E2E_PASSWORD="$E2E_PASSWORD" \
  --format junit --output e2e-out/reporte-claro.xml --test-output-dir e2e-out/claro || status=$?

if [ "$status" -eq 0 ]; then
  maestro test .maestro/03-hogar-demo.yaml \
    --format junit --output e2e-out/reporte-demo.xml --test-output-dir e2e-out/demo || status=$?
fi

if [ "$status" -eq 0 ]; then
  adb shell cmd uimode night yes
  maestro test .maestro/02-oscuro-y-borrar-cuenta.yaml \
    --format junit --output e2e-out/reporte-oscuro.xml --test-output-dir e2e-out/oscuro || status=$?
fi

adb logcat -d -s ReactNativeJS:V AndroidRuntime:E > e2e-out/logcat.txt || true
exit "$status"
