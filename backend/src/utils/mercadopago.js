import { createHmac, timingSafeEqual } from 'node:crypto';

const MP_API_BASE = 'https://api.mercadopago.com';

const MERCADO_PAGO_METHODS = new Set([
  'mercadopago',
  'pix_automatico',
  'credito',
  'debito',
]);

export function isMercadoPagoMethod(method) {
  return MERCADO_PAGO_METHODS.has(String(method ?? '').trim().toLowerCase());
}

export function getMercadoPagoAccessToken() {
  return String(process.env.MP_ACCESS_TOKEN ?? '').trim();
}

function trimTrailingSlash(value) {
  return String(value ?? '').replace(/\/+$/, '');
}

function getBackendBaseUrl(req) {
  const configured = String(process.env.BACKEND_URL ?? process.env.PUBLIC_URL ?? '').trim();
  if (configured) return trimTrailingSlash(configured);
  return `${req.protocol}://${req.get('host')}`;
}

function getFrontendBaseUrl(req) {
  const configured = String(process.env.FRONTEND_URL ?? '').trim();
  if (configured) return trimTrailingSlash(configured);
  const origin = req.get('origin');
  if (origin) return trimTrailingSlash(origin);
  return 'http://localhost:4200';
}

export async function createMercadoPagoPreference(order, req) {
  const accessToken = getMercadoPagoAccessToken();
  if (!accessToken) {
    throw new Error('MP_ACCESS_TOKEN não configurado.');
  }

  const backendUrl = getBackendBaseUrl(req);
  const frontendUrl = getFrontendBaseUrl(req);
  const orderId = encodeURIComponent(order.id);

  const preference = {
    items: [
      {
        id: order.id,
        title: `Pedido Candy Cat ${order.id}`,
        description: `Pedido de ${order.customer?.name ?? 'cliente'} na Candy Cat`,
        category_id: 'food',
        quantity: 1,
        currency_id: 'BRL',
        unit_price: Number(order.total),
      },
    ],
    payer: {
      name: order.customer?.name ?? '',
      email: order.customer?.email ?? '',
    },
    external_reference: order.id,
    notification_url: `${backendUrl}/api/orders/webhook/mercadopago`,
    back_urls: {
      success: `${frontendUrl}/meus-pedidos?order=${orderId}`,
      pending: `${frontendUrl}/meus-pedidos?order=${orderId}`,
      failure: `${frontendUrl}/finalizar-pedido?order=${orderId}`,
    },
    auto_return: 'approved',
    statement_descriptor: 'CANDY CAT',
    metadata: {
      order_id: order.id,
    },
  };

  const response = await fetch(`${MP_API_BASE}/checkout/preferences`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(preference),
    signal: AbortSignal.timeout(12000),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new Error(
      `Mercado Pago retornou HTTP ${response.status} ao criar preferência: ${details.slice(0, 300)}`,
    );
  }

  const data = await response.json();
  const isTestToken = accessToken.startsWith('TEST-');
  const checkoutUrl = isTestToken
    ? data.sandbox_init_point || data.init_point
    : data.init_point || data.sandbox_init_point;

  if (!data.id || !checkoutUrl) {
    throw new Error('Resposta inválida do Mercado Pago ao criar preferência.');
  }

  return {
    preferenceId: String(data.id),
    checkoutUrl: String(checkoutUrl),
  };
}

export async function fetchMercadoPagoPayment(paymentId) {
  const accessToken = getMercadoPagoAccessToken();
  if (!accessToken) {
    throw new Error('MP_ACCESS_TOKEN não configurado.');
  }

  const response = await fetch(
    `${MP_API_BASE}/v1/payments/${encodeURIComponent(String(paymentId))}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(12000),
    },
  );

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new Error(
      `Mercado Pago retornou HTTP ${response.status} ao consultar pagamento: ${details.slice(0, 300)}`,
    );
  }

  return response.json();
}

export function extractMercadoPagoPaymentId(req) {
  const body = req.body ?? {};
  const rawType = body.type ?? body.topic ?? req.query.type ?? req.query.topic;
  const rawId =
    body.data?.id ??
    body.id ??
    req.query['data.id'] ??
    req.query.id ??
    null;

  return {
    type: rawType ? String(rawType).toLowerCase() : null,
    paymentId: rawId !== null && rawId !== undefined ? String(rawId) : null,
  };
}

export function verifyMercadoPagoWebhookSignature(req, paymentId) {
  const secret = String(process.env.MP_WEBHOOK_SECRET ?? '').trim();
  if (!secret) return true;

  const signature = String(req.headers['x-signature'] ?? '');
  const requestId = String(req.headers['x-request-id'] ?? '');
  const parts = {};
  for (const part of signature.split(',')) {
    const [key, ...rest] = part.trim().split('=');
    if (key) parts[key] = rest.join('=');
  }

  const ts = parts.ts;
  const v1 = parts.v1?.toLowerCase();
  if (!ts || !v1) return false;

  const manifest = `id:${paymentId};request-id:${requestId};ts:${ts};`;
  const expected = createHmac('sha256', secret).update(manifest).digest('hex');
  const providedBuf = Buffer.from(v1);
  const expectedBuf = Buffer.from(expected);

  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}
