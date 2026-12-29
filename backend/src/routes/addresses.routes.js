import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { getDb, mapAddressRow } from '../data/database.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  res.json(rows.map(mapAddressRow));
});

router.post('/', requireAuth, (req, res) => {
  const zipCode = String(req.body?.zipCode ?? '').trim();
  const street = String(req.body?.street ?? '').trim();
  const number = String(req.body?.number ?? '').trim();
  const complement = String(req.body?.complement ?? '').trim();
  const neighborhood = String(req.body?.neighborhood ?? '').trim();
  const city = String(req.body?.city ?? '').trim();
  const reference = String(req.body?.reference ?? '').trim();

  if (zipCode.replace(/\D/g, '').length !== 8 || street.length < 3 || !number || !neighborhood || !city) {
    return res.status(400).json({ message: 'Preencha todos os campos obrigatórios do endereço.' });
  }

  const db = getDb();
  const id = `addr-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const label = `${street}, ${number}`;
  db.prepare(
    `INSERT INTO addresses
      (id, user_id, label, zip_code, street, number, complement, neighborhood, city, reference, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, req.user.id, label, zipCode, street, number, complement, neighborhood, city, reference, now);

  const created = db.prepare('SELECT * FROM addresses WHERE id = ?').get(id);
  return res.status(201).json(mapAddressRow(created));
});

router.delete('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const result = db
    .prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ message: 'Endereço não encontrado.' });
  }
  return res.status(204).end();
});

export default router;
