import { Router } from 'express';
import {
  createDeliveryFee,
  deleteDeliveryFee,
  getDeliveryFeeFromDb,
  getDeliverySettings,
  updateDefaultDeliveryFee,
  updateDeliveryFee,
} from '../data/database.js';
import { normalizeNeighborhood } from '../data/shipping.js';
import { requireAdmin } from '../middleware/admin.middleware.js';

const router = Router();

function parseFeeValue(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const numeric = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 999.99) return null;
  return Number(numeric.toFixed(2));
}

function parseNeighborhood(raw) {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

function validateNeighborhood(neighborhood) {
  if (neighborhood.length < 2 || neighborhood.length > 80) {
    return 'Informe um nome de bairro com 2 a 80 caracteres.';
  }
  if (!normalizeNeighborhood(neighborhood)) {
    return 'Informe um nome de bairro válido.';
  }
  return null;
}

router.get('/fee', async (req, res, next) => {
  try {
    const neighborhood = String(req.query.neighborhood ?? '').trim();
    const mode = req.query.mode === 'retirada' ? 'retirada' : 'entrega';
    const fee = mode === 'retirada' ? 0 : await getDeliveryFeeFromDb(neighborhood);
    return res.json({
      neighborhood: normalizeNeighborhood(neighborhood),
      mode,
      fee,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/fees', requireAdmin, async (_req, res, next) => {
  try {
    return res.json(await getDeliverySettings());
  } catch (err) {
    return next(err);
  }
});

router.post('/fees', requireAdmin, async (req, res, next) => {
  try {
    const neighborhood = parseNeighborhood(req.body?.neighborhood);
    const neighborhoodError = validateNeighborhood(neighborhood);
    if (neighborhoodError) {
      return res.status(400).json({ message: neighborhoodError });
    }
    const fee = parseFeeValue(req.body?.fee);
    if (fee === null) {
      return res.status(400).json({ message: 'Informe uma taxa válida entre R$ 0,00 e R$ 999,99.' });
    }

    const result = await createDeliveryFee({ neighborhood, fee });
    if (result.error) {
      return res.status(result.status ?? 400).json({ message: result.error });
    }
    return res.status(201).json(await getDeliverySettings());
  } catch (err) {
    return next(err);
  }
});

router.patch('/fees/:id', requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'Bairro inválido.' });
    }

    const neighborhood = parseNeighborhood(req.body?.neighborhood);
    const neighborhoodError = validateNeighborhood(neighborhood);
    if (neighborhoodError) {
      return res.status(400).json({ message: neighborhoodError });
    }
    const fee = parseFeeValue(req.body?.fee);
    if (fee === null) {
      return res.status(400).json({ message: 'Informe uma taxa válida entre R$ 0,00 e R$ 999,99.' });
    }

    const result = await updateDeliveryFee(id, { neighborhood, fee });
    if (result.error) {
      return res.status(result.status ?? 400).json({ message: result.error });
    }
    return res.json(await getDeliverySettings());
  } catch (err) {
    return next(err);
  }
});

router.delete('/fees/:id', requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'Bairro inválido.' });
    }

    const result = await deleteDeliveryFee(id);
    if (result.error) {
      return res.status(result.status ?? 400).json({ message: result.error });
    }
    return res.json(await getDeliverySettings());
  } catch (err) {
    return next(err);
  }
});

router.patch('/default-fee', requireAdmin, async (req, res, next) => {
  try {
    const fee = parseFeeValue(req.body?.fee);
    if (fee === null) {
      return res.status(400).json({ message: 'Informe uma taxa válida entre R$ 0,00 e R$ 999,99.' });
    }
    await updateDefaultDeliveryFee(fee);
    return res.json(await getDeliverySettings());
  } catch (err) {
    return next(err);
  }
});

export default router;
