import { Router } from 'express';
import {
  buildOrderObject,
  cancelUnpaidOrderInDb,
  createOrderInDb,
  getDb,
  getOrderRow,
  markOrderPaidByMercadoPago,
  markOrderPixPaymentInformed,
  updateOrderCheckoutInfo,
} from '../data/database.js';
import { requireAdmin } from '../middleware/admin.middleware.js';
import { optionalAuth, requireAuth } from '../middleware/auth.middleware.js';
import { notifyNewOrder } from '../utils/email.js';
import {
  createMercadoPagoPreference,
  extractMercadoPagoPaymentId,
  fetchMercadoPagoPayment,
  getMercadoPagoAccessToken,
  isMercadoPagoMethod,
  verifyMercadoPagoWebhookSignature,
} from '../utils/mercadopago.js';

const router = Router();

const STORE_ADDRESS = 'Rua dos Bigodes, 248 — Centro';
const VALID_PAYMENT_METHODS = ['pix', 'mercadopago', 'pix_automatico', 'credito', 'debito', 'dinheiro'];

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

router.post('/webhook/mercadopago', async (req, res, next) => {
  try {
    const { type, paymentId } = extractMercadoPagoPaymentId(req);
    if (type && type !== 'payment') {
      return res.status(200).json({ received: true });
    }
    if (!paymentId) {
      return res.status(200).json({ received: true });
    }

    if (!verifyMercadoPagoWebhookSignature(req, paymentId)) {
      return res.status(401).json({ message: 'Assinatura do webhook inválida.' });
    }

    if (!getMercadoPagoAccessToken()) {
      console.error('Webhook Mercado Pago recebido sem MP_ACCESS_TOKEN configurado.');
      return res.status(503).json({ message: 'Integração Mercado Pago não configurada.' });
    }

    const payment = await fetchMercadoPagoPayment(paymentId);
    if (String(payment.id) !== String(paymentId)) {
      console.warn(`Webhook Mercado Pago: pagamento ${paymentId} divergente da consulta.`);
      return res.status(200).json({ received: true });
    }

    const orderId = payment.external_reference ? String(payment.external_reference) : '';
    if (!orderId) {
      return res.status(200).json({ received: true });
    }

    const orderRow = await getOrderRow(orderId);
    if (!orderRow) {
      return res.status(200).json({ received: true });
    }

    if (!isMercadoPagoMethod(orderRow.payment_method)) {
      return res.status(200).json({ received: true });
    }

    const transactionAmount = Number(payment.transaction_amount);
    const expectedAmount = Number(orderRow.total);
    if (
      !Number.isFinite(transactionAmount) ||
      Math.abs(transactionAmount - expectedAmount) > 0.01
    ) {
      console.warn(`Webhook Mercado Pago: valor divergente para o pedido ${orderId}.`);
      return res.status(200).json({ received: true });
    }

    if (payment.currency_id && payment.currency_id !== 'BRL') {
      console.warn(`Webhook Mercado Pago: moeda divergente para o pedido ${orderId}.`);
      return res.status(200).json({ received: true });
    }

    if (payment.status !== 'approved') {
      return res.status(200).json({ received: true, paymentStatus: payment.status });
    }

    if (orderRow.payment_status !== 'pago') {
      await markOrderPaidByMercadoPago(orderId, payment.id);
    }

    return res.status(200).json({ received: true, orderId, status: 'approved' });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (_req, res) => {
  const db = await getDb();
  const { rows } = await db.execute('SELECT * FROM orders ORDER BY created_at DESC');
  res.json(await Promise.all(rows.map((row) => buildOrderObject(row, false))));
});

router.get('/mine', requireAuth, async (req, res) => {
  const db = await getDb();
  const { rows } = await db.execute({
    sql: `SELECT * FROM orders
          WHERE user_id = ? OR LOWER(customer_email) = ?
          ORDER BY created_at DESC`,
    args: [req.user.id, String(req.user.email).toLowerCase()],
  });
  res.json(await Promise.all(rows.map((row) => buildOrderObject(row, true))));
});

router.get('/admin', requireAdmin, async (_req, res) => {
  const db = await getDb();
  const { rows } = await db.execute('SELECT * FROM orders ORDER BY created_at DESC');
  res.json(await Promise.all(rows.map((row) => buildOrderObject(row, false))));
});

router.get('/:id', async (req, res) => {
  const db = await getDb();
  const { rows } = await db.execute({
    sql: 'SELECT * FROM orders WHERE id = ?',
    args: [req.params.id],
  });
  const row = rows[0];
  if (!row) {
    return res.status(404).json({ message: 'Pedido não encontrado.' });
  }
  return res.json(await buildOrderObject(row, true));
});

router.post('/', optionalAuth, async (req, res) => {
  const { items, couponCode } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'A sacola está vazia.' });
  }

  const details = parseCustomerAndDelivery(req.body);
  if (details.error) {
    return res.status(400).json({ message: details.error });
  }

  if (isMercadoPagoMethod(details.payment.method) && !getMercadoPagoAccessToken()) {
    return res.status(503).json({ message: 'Pagamento online indisponível no momento.' });
  }

  const result = await createOrderInDb({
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

  let order = result.order;
  if (isMercadoPagoMethod(order.payment.method)) {
    try {
      const preference = await createMercadoPagoPreference(order, req);
      order = await updateOrderCheckoutInfo(order.id, {
        preferenceId: preference.preferenceId,
        checkoutUrl: preference.checkoutUrl,
      });
    } catch (err) {
      console.error(`Falha ao iniciar pagamento Mercado Pago do pedido ${order.id}:`, err?.message ?? err);
      try {
        await cancelUnpaidOrderInDb(order.id);
      } catch (cancelErr) {
        console.error(`Falha ao cancelar pedido ${order.id} após erro no Mercado Pago:`, cancelErr?.message ?? cancelErr);
      }
      return res.status(502).json({
        message: 'Não foi possível iniciar o pagamento no Mercado Pago. Tente novamente.',
      });
    }
  }

  try {
    await notifyNewOrder(order);
  } catch (err) {
    console.error('Falha inesperada ao notificar novo pedido por e-mail:', err?.message ?? err);
  }

  return res.status(201).json(order);
});

router.patch('/:id/notify-pix', async (req, res, next) => {
  try {
    const row = await getOrderRow(req.params.id);
    if (!row) {
      return res.status(404).json({ message: 'Pedido não encontrado.' });
    }
    if (row.payment_method !== 'pix') {
      return res.status(400).json({ message: 'Este pedido não utiliza pagamento via Pix.' });
    }

    const providedEmail = sanitizeText(req.body?.email).toLowerCase();
    if (
      providedEmail &&
      row.customer_email &&
      providedEmail !== String(row.customer_email).toLowerCase()
    ) {
      return res.status(403).json({ message: 'Não foi possível localizar este pedido para este e-mail.' });
    }

    if (row.payment_status === 'pago' || row.payment_status === 'pagamento_informado') {
      return res.json(await buildOrderObject(row, true));
    }

    const updatedRow = await markOrderPixPaymentInformed(row.id);
    return res.json(await buildOrderObject(updatedRow ?? row, true));
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/confirm-pix', requireAdmin, async (req, res) => {
  const db = await getDb();
  const { rows } = await db.execute({
    sql: 'SELECT * FROM orders WHERE id = ?',
    args: [req.params.id],
  });
  const row = rows[0];
  if (!row) {
    return res.status(404).json({ message: 'Pedido não encontrado.' });
  }
  if (row.payment_method !== 'pix') {
    return res.status(400).json({ message: 'Este pedido não utiliza pagamento via Pix.' });
  }

  await db.execute({
    sql: "UPDATE orders SET payment_status = 'pago', status = 'confirmado' WHERE id = ?",
    args: [row.id],
  });

  const { rows: updatedRows } = await db.execute({
    sql: 'SELECT * FROM orders WHERE id = ?',
    args: [row.id],
  });
  return res.json(await buildOrderObject(updatedRows[0], true));
});

export default router;
