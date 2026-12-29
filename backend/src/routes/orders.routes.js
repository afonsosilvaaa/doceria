import { Router } from 'express';
import { buildOrderObject, createOrderInDb, getDb } from '../data/database.js';
import { optionalAuth, requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

const STORE_ADDRESS = 'Rua dos Bigodes, 248 — Centro';
const VALID_PAYMENT_METHODS = ['pix', 'credito', 'debito', 'dinheiro'];

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function onlyDigits(value) {
  return String(value ?? '').replace(/\D/g, '');
}

function sanitizeText(value) {
  return String(value ?? '').trim();
}

function parseCustomerAndDelivery(body) {
  const rawCustomer = body?.customer ?? {};
  const rawDelivery = body?.delivery ?? {};
  const rawPayment = body?.payment ?? {};

  const customer = {
    name: sanitizeText(rawCustomer.name),
    email: sanitizeText(rawCustomer.email).toLowerCase(),
    phone: sanitizeText(rawCustomer.phone),
  };

  if (customer.name.length < 2) {
    return { error: 'Informe seu nome completo (mínimo de 2 caracteres).' };
  }
  if (!isValidEmail(customer.email)) {
    return { error: 'Informe um e-mail válido.' };
  }
  const phoneDigits = onlyDigits(customer.phone);
  if (phoneDigits.length < 10 || phoneDigits.length > 13) {
    return { error: 'Informe um número de telefone válido com DDD.' };
  }

  const mode = rawDelivery.mode === 'retirada' ? 'retirada' : 'entrega';
  let delivery;
  if (mode === 'retirada') {
    delivery = {
      mode: 'retirada',
      street: STORE_ADDRESS,
      number: '',
      complement: '',
      neighborhood: 'Centro',
      city: '',
      zipCode: '',
      reference: sanitizeText(rawDelivery.reference),
    };
  } else {
    const street = sanitizeText(rawDelivery.street);
    const number = sanitizeText(rawDelivery.number);
    const neighborhood = sanitizeText(rawDelivery.neighborhood);
    const city = sanitizeText(rawDelivery.city);
    const zipCode = sanitizeText(rawDelivery.zipCode);

    if (onlyDigits(zipCode).length !== 8) {
      return { error: 'Informe um CEP válido com 8 dígitos.' };
    }
    if (street.length < 3) {
      return { error: 'Informe a rua ou avenida para entrega.' };
    }
    if (!number) {
      return { error: 'Informe o número do endereço.' };
    }
    if (neighborhood.length < 2) {
      return { error: 'Informe o bairro para entrega.' };
    }
    if (city.length < 2) {
      return { error: 'Informe a cidade para entrega.' };
    }

    delivery = {
      mode: 'entrega',
      street,
      number,
      complement: sanitizeText(rawDelivery.complement),
      neighborhood,
      city,
      zipCode,
      reference: sanitizeText(rawDelivery.reference),
    };
  }

  const method = sanitizeText(rawPayment.method).toLowerCase();
  if (!VALID_PAYMENT_METHODS.includes(method)) {
    return { error: 'Escolha uma forma de pagamento válida.' };
  }

  let changeFor = null;
  if (
    method === 'dinheiro' &&
    rawPayment.changeFor !== null &&
    rawPayment.changeFor !== undefined &&
    rawPayment.changeFor !== ''
  ) {
    const parsedChange = Number(rawPayment.changeFor);
    if (!Number.isFinite(parsedChange) || parsedChange < 0) {
      return { error: 'Informe um valor de troco válido.' };
    }
    changeFor = Number(parsedChange.toFixed(2));
  }

  return {
    customer,
    delivery,
    payment: { method, changeFor },
  };
}

router.get('/', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  res.json(rows.map((row) => buildOrderObject(row, false)));
});

router.get('/mine', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM orders
       WHERE user_id = ? OR LOWER(customer_email) = ?
       ORDER BY created_at DESC`,
    )
    .all(req.user.id, String(req.user.email).toLowerCase());
  res.json(rows.map((row) => buildOrderObject(row, true)));
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!row) {
    return res.status(404).json({ message: 'Pedido não encontrado.' });
  }
  return res.json(buildOrderObject(row, true));
});

router.post('/', optionalAuth, (req, res) => {
  const { items, couponCode } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'A sacola está vazia.' });
  }

  const details = parseCustomerAndDelivery(req.body);
  if (details.error) {
    return res.status(400).json({ message: details.error });
  }

  const result = createOrderInDb({
    items,
    couponCode,
    customer: details.customer,
    delivery: details.delivery,
    payment: details.payment,
    userId: req.user?.id ?? null,
  });

  if (result.error) {
    return res.status(result.status ?? 400).json({ message: result.error });
  }
  return res.status(201).json(result.order);
});

router.patch('/:id/confirm-pix', (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!row) {
    return res.status(404).json({ message: 'Pedido não encontrado.' });
  }
  if (row.payment_method !== 'pix') {
    return res.status(400).json({ message: 'Este pedido não utiliza pagamento via Pix.' });
  }

  db.prepare(
    "UPDATE orders SET payment_status = 'pago', status = 'confirmado' WHERE id = ?",
  ).run(row.id);

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id);
  return res.json(buildOrderObject(updated, true));
});

export default router;
