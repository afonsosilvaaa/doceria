import { Router } from 'express';
import {
  evaluateCouponFromDb,
  listPublicCoupons,
  listUserCoupons,
} from '../data/database.js';
import { optionalAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json(listPublicCoupons());
});

router.get('/mine', optionalAuth, (req, res) => {
  const email = req.user?.email || (req.query.email ? String(req.query.email).trim().toLowerCase() : null);
  const userId = req.user?.id || null;
  if (!userId && !email) {
    return res.json([]);
  }
  return res.json(listUserCoupons({ userId, email }));
});

router.post('/validate', optionalAuth, (req, res) => {
  const { code, subtotal, email } = req.body ?? {};
  const numericSubtotal = Number(subtotal ?? 0);
  if (!Number.isFinite(numericSubtotal) || numericSubtotal < 0) {
    return res.status(400).json({ valid: false, message: 'Subtotal inválido.' });
  }

  const effectiveEmail = email ? String(email).trim().toLowerCase() : req.user?.email ?? null;
  const result = evaluateCouponFromDb(code, numericSubtotal, {
    userId: req.user?.id ?? null,
    email: effectiveEmail,
  });
  if (!result.valid) {
    return res.status(400).json(result);
  }
  return res.json(result);
});

export default router;
