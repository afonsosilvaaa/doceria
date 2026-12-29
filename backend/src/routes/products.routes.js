import { Router } from 'express';
import { getProductById, listProducts } from '../data/database.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json(listProducts());
});

router.get('/:id', (req, res) => {
  const product = getProductById(req.params.id);
  if (!product) {
    return res.status(404).json({ message: 'Produto não encontrado.' });
  }
  return res.json(product);
});

export default router;
