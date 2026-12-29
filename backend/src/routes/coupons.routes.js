import { Router } from 'express';
import { COUPONS, evaluateCoupon } from '../data/catalog.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json(COUPONS);
});

router.post('/validate', (req, res) => {
  const { code, subtotal } = req.body ?? {};
  const numericSubtotal = Number(subtotal ?? 0);
  if (!Number.isFinite(numericSubtotal) || numericSubtotal < 0) {
    return res.status(400).json({ valid: false, message: 'Subtotal inválido.' });
  }

  const result = evaluateCoupon(code, numericSubtotal);
  if (!result.valid) {
    return res.status(400).json(result);
  }
  return res.json(result);
});

export default router;
