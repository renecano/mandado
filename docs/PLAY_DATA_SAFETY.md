# Google Play: borrador del formulario "Seguridad de los datos"

**Borrador, no enviado.** Hay que revisarlo contra la versión que se publique. Las respuestas salen de [PRIVACIDAD.md](PRIVACIDAD.md) y del código.

## Preguntas generales

| Pregunta                                          | Respuesta                                                                                                                                                                                                                                                                                            | Respaldo                                                            |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| ¿Recopila o comparte datos de usuario requeridos? | Sí, recopila                                                                                                                                                                                                                                                                                         | Cuenta, contenido de listas                                         |
| ¿Todos los datos se cifran en tránsito?           | Sí                                                                                                                                                                                                                                                                                                   | Supabase y PowerSync solo por HTTPS/WSS                             |
| ¿Puede la persona pedir que se borren sus datos?  | Sí                                                                                                                                                                                                                                                                                                   | Perfil → Borrar mi cuenta (pantalla `delete-account`), y por correo |
| URL para pedir el borrado                         | `https://renecano.com/mandado/privacidad/` (publicar primero)                                                                                                                                                                                                                                        | ver [PUBLICAR_WEB.md](PUBLICAR_WEB.md)                              |
| ¿Comparte datos con terceros?                     | **No se "comparte"** para fines propios de ellos; hay proveedores que procesan por encargo (Supabase, PowerSync, Resend, Expo/FCM). Google distingue "compartir" de "transferir a un proveedor de servicios": esto es lo segundo. **Revisar con el texto vigente de la política de Play al enviar.** |                                                                     |

## Tipos de datos

| Categoría de Play                                                  | Dato                                                                        | Recopilado | Compartido | Obligatorio                                                           | Finalidad                                |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------- | ---------- | ---------- | --------------------------------------------------------------------- | ---------------------------------------- |
| Información personal → Dirección de correo                         | Correo                                                                      | Sí         | No         | Sí                                                                    | Gestión de cuenta, autenticación         |
| Información personal → Nombre                                      | Nombre visible (puede ser un apodo)                                         | Sí         | No         | Sí                                                                    | Funcionalidad de la app                  |
| Info. personal → ID de usuario                                     | UUID de cuenta                                                              | Sí         | No         | Sí                                                                    | Funcionalidad, cuenta                    |
| Actividad en la app → Contenido de la app / otro                   | Listas, artículos, comentarios                                              | Sí         | No         | Sí                                                                    | Funcionalidad                            |
| Información financiera → Historial de compras                      | Tickets guardados e historial de compras (sin datos de pago)                | Sí         | No         | No (el escaneo es opcional; marcar comprado también genera historial) | Funcionalidad, predicción en el teléfono |
| Identificadores de dispositivo u otros                             | Token de avisos                                                             | Sí         | No         | No (puede negarse el permiso)                                         | Funcionalidad (avisos)                   |
| Fotos y videos                                                     | La foto del ticket **no se recopila**: se procesa en el teléfono y se borra | No         | No         | —                                                                     | —                                        |
| Ubicación, contactos, mensajes, salud, audio, archivos, calendario | —                                                                           | No         | —          | —                                                                     | —                                        |
| Información de la app y rendimiento (fallos, diagnósticos)         | No hay SDK de fallos ni analítica                                           | No         | —          | —                                                                     | —                                        |

## Declaraciones

- No hay publicidad, ni SDK de analítica, ni rastreo entre apps.
- Permisos de Android: cámara y lectura de imágenes (solo al escanear un ticket), notificaciones.
- Cuenta de prueba para la revisión de Google: la app inicia sesión con un código por correo; hay que dar una dirección que el equipo de Google pueda usar. **Pendiente de decidir** (p. ej. un buzón dedicado).
- Público objetivo: adultos y familias; no está dirigida a menores de 13.

## Pendientes antes de enviar

1. Publicar el aviso de privacidad y poner la URL real.
2. Completar responsable y correo de contacto en el aviso.
3. Confirmar la región de producción de Supabase y PowerSync (hoy solo existe el proyecto de desarrollo, us-east-1).
4. Subir capturas, ícono (ver [ADR de identidad](adr/0009-identidad-visual.md)) y descripción.
