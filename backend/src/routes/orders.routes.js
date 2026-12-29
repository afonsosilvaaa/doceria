import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { DONATION_RATE, PRODUCTS, evaluateCoupon } from '../data/catalog.js';
import { readDb, writeDb } from '../data/store.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = readDb();
  res.json(db.orders);
});

router.post('/', (req, res) => {
  const { items, couponCode } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'A sacola está vazia.' });
  }

  const orderItems = [];
  for (const rawItem of items) {
    const product = PRODUCTS.find((p) => p.id === rawItem.productId);
    const quantity = Number(rawItem.quantity);
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return res.status(400).json({ message: 'Item inválido na sacola.' });
    }
    orderItems.push({
      productId: product.id,
      title: product.title,
      unitPrice: product.price,
      quantity,
      lineTotal: Number((product.price * quantity).toFixed(2)),
    });
  }

  const subtotal = Number(orderItems.reduce((sum, i) => sum + i.lineTotal, 0).toFixed(2));
  let discount = 0;
  let appliedCoupon = null;

  if (couponCode) {
    const check = evaluateCoupon(couponCode, subtotal);
    if (!check.valid) {
      return res.status(400).json({ message: check.message });
    }
    discount = check.discount;
    appliedCoupon = check.coupon.code;
  }

  const total = Number(Math.max(0, subtotal - discount).toFixed(2));
  const donatedAmount = Number((total * DONATION_RATE).toFixed(2));

  const order = {
    id: `CC-${randomUUID().slice(0, 8).toUpperCase()}`,
    items: orderItems,
    couponCode: appliedCoupon,
    subtotal,
    discount,
    total,
    donatedAmount,
    status: 'recebido',
    createdAt: new Date().toISOString(),
  };

  const db = readDb();
  db.orders.push(order);
  writeDb(db);

  return res.status(201).json(order);
});

export default router;
