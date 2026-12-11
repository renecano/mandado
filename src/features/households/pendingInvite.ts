// Código recibido por enlace antes de iniciar sesión. En memoria: el flujo de OTP
// ocurre dentro de la misma sesión de la app.
let pending: string | null = null;

export function setPendingInvite(code: string | null): void {
  pending = code;
}

export function takePendingInvite(): string | null {
  const code = pending;
  pending = null;
  return code;
}

export function peekPendingInvite(): string | null {
  return pending;
}
