import type { PushMessage } from '../../supabase/functions/_shared/push';

/**
 * Contrato entre la página (que tiene el servidor) y cada teléfono (un iframe del mismo origen).
 * Solo viajan datos planos: los objetos Request/Response de una ventana no sirven en la otra.
 */
export type PhoneId = 'ana' | 'luis';

export type WireRequest = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
};
export type WireResponse = { status: number; body: string | null };

/** Host inventado: ninguna petición sale del navegador. `.invalid` nunca resuelve (RFC 2606). */
export const DEMO_ORIGIN = 'https://demo.mandado.invalid';

export type StreamHandlers = { onLine: (line: string) => void; onClose: () => void };

export type DemoBridge = {
  /** Espera a que el servidor esté listo y devuelve la sesión con la que arranca ese teléfono. */
  session(phone: PhoneId): Promise<unknown>;
  request(phone: PhoneId, request: WireRequest): Promise<WireResponse>;
  stream(phone: PhoneId, request: WireRequest, handlers: StreamHandlers): Promise<() => void>;
  /** Avisos push para ese teléfono. */
  onPush(phone: PhoneId, listener: (message: PushMessage) => void): () => void;
  /** El teléfono ya pintó su primera pantalla con datos. */
  ready(phone: PhoneId): void;
};

declare global {
  interface Window {
    mandadoDemo?: DemoBridge;
  }
}
