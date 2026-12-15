/**
 * Entrada con contraseña SOLO para las pruebas E2E (Maestro en un emulador de GitHub Actions: no
 * pueden leer un correo). El interruptor se fija al EMPAQUETAR (`EXPO_PUBLIC_E2E=1`) y los builds
 * de EAS no lo tienen, así que en la app que se instala no existe esta puerta. Las cuentas con
 * contraseña las crea el workflow con `mandado-e2e-*@example.test` y las borra al terminar.
 */
export const E2E_PASSWORD_LOGIN = process.env.EXPO_PUBLIC_E2E === '1';
