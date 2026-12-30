import { Router } from 'express';
import { getDeliveryFee, normalizeNeighborhood } from '../data/shipping.js';

const router = Router();

router.get('/fee', (req, res) => {
  const neighborhood = String(req.query.neighborhood ?? '').trim();
  const mode = req.query.mode === 'retirada' ? 'retirada' : 'entrega';
  const fee = mode === 'retirada' ? 0 : getDeliveryFee(neighborhood);
  return res.json({
    neighborhood: normalizeNeighborhood(neighborhood),
    mode,
    fee,
  });
});

export default router;
