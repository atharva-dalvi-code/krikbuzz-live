import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export async function initDb() {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    // An existing account is never promoted, so nobody can claim admin by signing up first.
    await pool.query(
      `INSERT INTO users (email,name,password_hash,role) VALUES ($1,'Admin',$2,'admin')
       ON CONFLICT (email) DO NOTHING`,
      [ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 10)],
    );
  }
}
