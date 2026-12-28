/** Pone una contraseña nueva y cierra las sesiones de esa cuenta. Uso: npm run pwa:password -- correo */
import { randomBytes } from 'node:crypto';

import { Pool } from 'pg';

import { hashPassword } from '../server/auth';

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !process.env.DATABASE_URL) throw new Error('Falta el correo o DATABASE_URL');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const password = randomBytes(9).toString('base64url');
    const { rows } = await pool.query(
      'update auth.users set password_hash = $1 where email = $2 returning id',
      [await hashPassword(password), email],
    );
    if (!rows[0]) throw new Error('No hay una cuenta con ese correo');
    await pool.query('delete from mandado.sessions where user_id = $1', [rows[0].id]);
    console.log(`Contraseña nueva: ${password}`);
  } finally {
    await pool.end();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
