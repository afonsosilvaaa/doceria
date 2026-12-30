import { Router } from 'express';
import { getProductById, listProducts } from '../data/database.js';

const router = Router();

router.get('/', async (_req, res) => {
  res.json(await listProducts());
});

router.get('/:id', async (req, res) => {
  const product = await getProductById(req.params.id);
  if (!product) {
    return res.status(404).json({ message: 'Produto não encontrado.' });
  }
  return res.json(product);
});

export default router;
