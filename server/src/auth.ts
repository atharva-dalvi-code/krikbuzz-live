import bcrypt from 'bcryptjs';
import { Router, type RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from './db.js';

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET is not set');
  return s;
};

const credentials = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(72),
});
const signupBody = credentials.extend({ name: z.string().trim().min(1).max(40) });
const dummyHash = bcrypt.hashSync('not-a-real-password', 10);

type User = { id: number; email: string; name: string; role: 'fan' | 'admin' };

const session = ({ id, email, name, role }: User) => ({
  token: jwt.sign({}, secret(), { subject: String(id), expiresIn: '7d' }),
  user: { id, email, name, role },
});

export const authRouter = Router();

// Ten wrong passwords for one email from one address pause further attempts for 15 minutes.
const failures = new Map<string, { count: number; until: number }>();

authRouter.post('/signup', async (req, res) => {
  const body = signupBody.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Invalid email, password (8+ characters) or name' });
  const { email, password, name } = body.data;
  const { rows } = await pool.query(
    `INSERT INTO users (email,name,password_hash) VALUES ($1,$2,$3)
     ON CONFLICT (email) DO NOTHING RETURNING id,email,name,role`,
    [email, name, await bcrypt.hash(password, 10)],
  );
  if (!rows[0]) return void res.status(409).json({ error: 'Email already registered' });
  res.status(201).json(session(rows[0]));
});

authRouter.post('/login', async (req, res) => {
  const body = credentials.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Invalid email or password' });
  const key = `${req.ip}|${body.data.email}`;
  const now = Date.now();
  const seen = failures.get(key);
  const current = seen && seen.until > now ? seen : { count: 0, until: now + 15 * 60_000 };
  if (current.count >= 10) return void res.status(429).json({ error: 'Too many attempts. Try again in a few minutes' });
  // Counted before the slow password check, so parallel guesses cannot slip past.
  current.count += 1;
  if (failures.size > 10_000) failures.clear();
  failures.set(key, current);
  const { rows } = await pool.query('SELECT * FROM users WHERE email=$1', [body.data.email]);
  const ok = await bcrypt.compare(body.data.password, rows[0]?.password_hash ?? dummyHash);
  if (!rows[0] || !ok) return void res.status(401).json({ error: 'Wrong email or password' });
  failures.delete(key);
  res.json(session(rows[0]));
});

export const requireAuth: RequestHandler = async (req, res, next) => {
  let id: string | undefined;
  try {
    const token = req.headers.authorization?.replace(/^Bearer /, '') ?? '';
    const payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
    if (typeof payload !== 'string') id = payload.sub;
  } catch { /* handled below */ }
  if (!id) return void res.status(401).json({ error: 'Login required' });
  // The role is read from the database on each request, never trusted from the client.
  const { rows } = await pool.query('SELECT id,email,name,role FROM users WHERE id=$1', [id]);
  if (!rows[0]) return void res.status(401).json({ error: 'Login required' });
  res.locals.user = rows[0];
  next();
};

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.user?.role !== 'admin') return void res.status(403).json({ error: 'Admins only' });
  next();
};
