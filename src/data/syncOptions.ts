import { type SyncOptions, SyncStreamConnectionMethod } from '@powersync/common';

/**
 * Cómo se conecta PowerSync, igual en la app y en las mediciones.
 *
 * WebSocket a propósito. El SDK usaría streaming HTTP con `expo/fetch`, pero el inspector de
 * red de los builds de desarrollo de Android retiene una respuesta HTTP/2 sin Content-Length
 * hasta juntar 1 MB, y el sync vence a los 30 s sin conectar (expo/expo#55271). OkHttp no
 * aplica esos interceptores a WebSocket. Antes de cambiarlo, ver ADR 0002.
 */
export const SYNC_OPTIONS: SyncOptions = {
  connectionMethod: SyncStreamConnectionMethod.WEB_SOCKET,
};
