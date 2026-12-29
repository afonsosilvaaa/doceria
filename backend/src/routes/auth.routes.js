import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { readDb, writeDb } from '../data/store.js';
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

  const db = readDb();
  if (db.users.some((u) => u.email === email)) {
    return res.status(409).json({ message: 'Já existe uma conta cadastrada com este e-mail.' });
  }

  const user = {
    id: randomUUID(),
    name,
    email,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };

  db.users.push(user);
  writeDb(db);

  const profile = { id: user.id, name: user.name, email: user.email };
  const token = signToken(profile);
  return res.status(201).json({ user: profile, token });
});

router.post('/login', (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  const db = readDb();
  const user = db.users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ message: 'E-mail ou senha incorretos.' });
  }

  const profile = { id: user.id, name: user.name, email: user.email };
  const token = signToken(profile);
  return res.json({ user: profile, token });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

export default router;
