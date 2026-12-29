import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { getDb, listUserCoupons } from '../data/database.js';
import {
  hashPassword,
  requireAuth,
  signToken,
  verifyPassword,
} from '../middleware/auth.middleware.js';

const router = Router();

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

router.post('/register', (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (name.length < 2) {
    return res.status(400).json({ message: 'Informe seu nome (mínimo de 2 caracteres).' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ message: 'Informe um e-mail válido.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ message: 'A senha deve ter pelo menos 6 caracteres.' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
  if (existing) {
    return res.status(409).json({ message: 'Já existe uma conta cadastrada com este e-mail.' });
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO users (id, name, email, password_hash, phone, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, name, email, hashPassword(password), '', now);

  // Link any previous guest orders/coupons made with the same email
  db.prepare('UPDATE orders SET user_id = ? WHERE user_id IS NULL AND LOWER(customer_email) = ?').run(
    id,
    email,
  );
  db.prepare(
    'UPDATE coupons SET owner_user_id = ? WHERE owner_user_id IS NULL AND LOWER(owner_email) = ?',
  ).run(id, email);

  const profile = { id, name, email, phone: '' };
  const token = signToken({ id, name, email });
  const coupons = listUserCoupons({ userId: id, email });
  return res.status(201).json({ user: profile, token, coupons });
});

router.post('/login', (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ message: 'E-mail ou senha incorretos.' });
  }

  const profile = { id: user.id, name: user.name, email: user.email, phone: user.phone || '' };
  const token = signToken({ id: user.id, name: user.name, email: user.email });
  const coupons = listUserCoupons({ userId: user.id, email: user.email });
  return res.json({ user: profile, token, coupons });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT id, name, email, phone FROM users WHERE id = ?').get(req.user.id);
  if (!user) {
    return res.status(404).json({ message: 'Usuário não encontrado.' });
  }
  const coupons = listUserCoupons({ userId: user.id, email: user.email });
  return res.json({ user, coupons });
});

export default router;
