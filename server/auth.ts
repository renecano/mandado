import {
  createHash,
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

import type { Db, Tx } from './db';
import { asUser } from './postgrest';

/**
 * El trozo de Supabase Auth que usa la app web, con correo y contraseña. No manda correos: crear
 * cuenta requiere una invitación vigente a un hogar, salvo la primera (quien instala la app).
 */
export const TOKEN_SECONDS = 3600;
export const PASSWORD_MIN = 8;
const FAILURE_WINDOW = '15 minutes';
const MAX_BY_ACCOUNT = 10;
const MAX_BY_IP = 40;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  length: number,
) => Promise<Buffer>;

export type Claims = { sub: string; sid: string; exp: number };
export type AuthReply = { status: number; body: unknown };
type User = { id: string; email: string };

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const fail = (status: number, code: string, msg: string): AuthReply => ({
  status,
  body: { code, error_code: code, msg },
});

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password.normalize('NFKC'), salt, 32);
  return `${salt.toString('base64')}.${hash.toString('base64')}`;
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt = '', hash = ''] = stored.split('.');
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), 32);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export class Auth {
  private key: Promise<string> | null = null;

  constructor(private readonly db: Db) {}

  private sessionKey(): Promise<string> {
    this.key ??= this.db
      .query<{ session_key: string }>('select session_key from mandado.config')
      .then(({ rows }) => rows[0]!.session_key)
      .catch((e) => {
        this.key = null;
        throw e;
      });
    return this.key;
  }

  private async sign(payload: string): Promise<string> {
    return createHmac('sha256', await this.sessionKey())
      .update(payload)
      .digest('base64url');
  }

  /** Quién hace la petición, o null si el token falta, fue alterado o venció. */
  async verify(authorization: string | null): Promise<Claims | null> {
    const [header, payload, signature] = authorization?.replace(/^\w+ /, '').split('.') ?? [];
    if (!header || !payload || !signature) return null;
    const expected = Buffer.from(await this.sign(`${header}.${payload}`));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Claims;
    return claims.exp > Date.now() / 1000 ? claims : null;
  }

  /** Sesión con la forma que espera supabase-js. */
  private async session(user: User, sid: string, refreshToken: string): Promise<AuthReply> {
    const now = Math.floor(Date.now() / 1000);
    const claims = { sub: user.id, sid, role: 'authenticated', aud: 'authenticated', iat: now };
    const payload = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({
      ...claims,
      exp: now + TOKEN_SECONDS,
    })}`;
    return {
      status: 200,
      body: {
        access_token: `${payload}.${await this.sign(payload)}`,
        token_type: 'bearer',
        expires_in: TOKEN_SECONDS,
        expires_at: now + TOKEN_SECONDS,
        refresh_token: refreshToken,
        user: {
          id: user.id,
          email: user.email,
          aud: 'authenticated',
          role: 'authenticated',
          app_metadata: {},
          user_metadata: {},
          created_at: new Date().toISOString(),
        },
      },
    };
  }

  private async open(tx: Tx, user: User): Promise<AuthReply> {
    const token = randomBytes(32).toString('base64url');
    const { rows } = await tx.query<{ id: string }>(
      'insert into mandado.sessions (user_id, token_hash) values ($1, $2) returning id',
      [user.id, sha256(token)],
    );
    return this.session(user, rows[0]!.id, token);
  }

  private async tooMany(ip: string, account: string): Promise<boolean> {
    const { rows } = await this.db.query<{ mine: number; ip: number }>(
      `select count(*) filter (where key = $1)::int as mine, count(*) filter (where key = $2)::int as ip
       from mandado.failures where key in ($1, $2) and at > now() - interval '${FAILURE_WINDOW}'`,
      [`${ip} ${account}`, ip],
    );
    return rows[0]!.mine >= MAX_BY_ACCOUNT || rows[0]!.ip >= MAX_BY_IP;
  }

  private async noteFailure(ip: string, account: string): Promise<void> {
    await this.db.query('insert into mandado.failures (key) values ($1), ($2)', [
      `${ip} ${account}`,
      ip,
    ]);
  }

  async signUp(input: Record<string, unknown>, ip: string): Promise<AuthReply> {
    const email = String(input.email ?? '')
      .trim()
      .toLowerCase();
    const password = String(input.password ?? '');
    const data = (input.data ?? {}) as Record<string, unknown>;
    const code = String(data.invite ?? '')
      .trim()
      .toUpperCase();
    if (!EMAIL_RE.test(email) || email.length > 200)
      return fail(400, 'email_address_invalid', 'Correo no válido');
    if (password.length < PASSWORD_MIN || password.length > 200)
      return fail(422, 'weak_password', `Usa al menos ${PASSWORD_MIN} caracteres`);
    if (await this.tooMany(ip, 'registro'))
      return fail(429, 'over_request_rate_limit', 'Demasiados intentos');

    const hash = await hashPassword(password);
    await this.sessionKey(); // Se lee antes: dentro de la transacción pediría otra conexión.
    const reply = await this.db.transaction(async (tx) => {
      // Dos «primeras cuentas» a la vez: solo una puede serlo.
      await tx.exec('select pg_advisory_xact_lock(727002)');
      const { rows: state } = await tx.query<{ first: boolean; invited: boolean }>(
        `select not exists (select 1 from auth.users) as first,
           exists (select 1 from public.invitations
                   where code = $1 and revoked_at is null and expires_at > now()) as invited`,
        [code],
      );
      if (!state[0]!.first && !state[0]!.invited)
        return fail(403, 'signup_disabled', 'Hace falta una invitación vigente');
      const { rows } = await tx.query<User>(
        `insert into auth.users (email, password_hash) values ($1, $2)
         on conflict (email) do nothing returning id, email`,
        [email, hash],
      );
      if (!rows[0]) return fail(422, 'user_already_exists', 'Ya hay una cuenta con ese correo');
      return this.open(tx, rows[0]);
    });
    if (reply.status === 403) await this.noteFailure(ip, 'registro');
    if (reply.status === 200 && code) {
      const { user } = reply.body as { user: User };
      // De una vez al hogar que invitó. Si justo venció, la cuenta queda y puede pedir otro código.
      await asUser(this.db, user.id, (tx) =>
        tx.query('select public.accept_invitation($1)', [code]),
      ).catch((e) => console.warn('[auth] invitación', e));
    }
    return reply;
  }

  async signIn(input: Record<string, unknown>, ip: string): Promise<AuthReply> {
    const email = String(input.email ?? '')
      .trim()
      .toLowerCase();
    if (await this.tooMany(ip, email))
      return fail(429, 'over_request_rate_limit', 'Demasiados intentos');
    const { rows } = await this.db.query<User & { password_hash: string | null }>(
      'select id, email, password_hash from auth.users where email = $1',
      [email],
    );
    const user = rows[0];
    const ok =
      !!user?.password_hash &&
      (await passwordMatches(String(input.password ?? ''), user.password_hash));
    if (!ok) {
      await this.noteFailure(ip, email);
      return fail(400, 'invalid_credentials', 'Correo o contraseña incorrectos');
    }
    return this.open(this.db, user);
  }

  /**
   * El token de renovación no cambia en cada uso: si la respuesta se pierde por mala señal, la
   * persona no se queda fuera. Vence tras 180 días sin abrir la app.
   */
  async refresh(input: Record<string, unknown>): Promise<AuthReply> {
    const token = String(input.refresh_token ?? '');
    const { rows } = await this.db.query<User & { sid: string }>(
      `update mandado.sessions s set used_at = now() from auth.users u
       where s.token_hash = $1 and u.id = s.user_id and s.used_at > now() - interval '180 days'
       returning u.id, u.email, s.id as sid`,
      [sha256(token)],
    );
    const found = rows[0];
    if (!found) return fail(400, 'refresh_token_not_found', 'La sesión ya no es válida');
    return this.session(found, found.sid, token);
  }

  async signOut(claims: Claims | null): Promise<AuthReply> {
    if (claims) await this.db.query('delete from mandado.sessions where id = $1', [claims.sid]);
    return { status: 204, body: null };
  }

  /** Limpieza que en Supabase hacía pg_cron. Se llama al renovar una sesión. */
  async housekeeping(): Promise<void> {
    await this.db.exec(`
      delete from mandado.failures where at < now() - interval '1 day';
      delete from mandado.sessions where used_at < now() - interval '180 days';
      select public.purge_activity();
      select public.purge_restock_dismissals();
      select public.purge_notifications();`);
  }
}
