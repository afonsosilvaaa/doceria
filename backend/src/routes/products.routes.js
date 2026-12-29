import { Router } from 'express';
import { PRODUCTS } from '../data/catalog.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json(PRODUCTS);
});

router.get('/:id', (req, res) => {
  const product = PRODUCTS.find((item) => item.id === req.params.id);
  if (!product) {
    return res.status(404).json({ message: 'Produto não encontrado.' });
  }
  return res.json(product);
});

export default router;
