const RESEND_API_URL = 'https://api.resend.com/emails';

const PAYMENT_LABELS = {
  pix: 'Pix direto',
  mercadopago: 'Cartão ou Pix automático (Mercado Pago)',
  pix_automatico: 'Pix automático (Mercado Pago)',
  credito: 'Cartão de crédito',
  debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
};

function formatBRL(value) {
  return Number(value ?? 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDelivery(order) {
  const d = order.delivery;
  if (!d) return '';
  if (d.mode === 'retirada') {
    return `Retirada na loja — ${d.street}`;
  }
  const complement = d.complement ? `, ${d.complement}` : '';
  const reference = d.reference ? ` (${d.reference})` : '';
  return `${d.street}, ${d.number}${complement} — ${d.neighborhood}, ${d.city} · CEP ${d.zipCode}${reference}`;
}

export function buildNewOrderEmail(order) {
  const items = Array.isArray(order.items) ? order.items : [];
  const paymentLabel = PAYMENT_LABELS[order.payment?.method] ?? order.payment?.method ?? '';
  const deliveryText = formatDelivery(order);

  const textLines = [
    `Novo pedido recebido na Candy Cat: ${order.id}`,
    '',
    'Cliente:',
    `Nome: ${order.customer?.name ?? ''}`,
    `E-mail: ${order.customer?.email ?? ''}`,
    `Telefone: ${order.customer?.phone ?? ''}`,
    '',
    `${order.delivery?.mode === 'retirada' ? 'Retirada' : 'Entrega'}: ${deliveryText}`,
    '',
    'Itens:',
    ...items.map(
      (item) => `- ${item.quantity}x ${item.title} — ${formatBRL(item.lineTotal)}`,
    ),
    '',
    `Subtotal: ${formatBRL(order.subtotal)}`,
    ...(order.couponCode
      ? [`Cupom: ${order.couponCode} (-${formatBRL(order.discount)})`]
      : []),
    ...(order.delivery?.mode === 'entrega'
      ? [`Entrega: ${formatBRL(order.deliveryFee)}`]
      : []),
    `Total: ${formatBRL(order.total)}`,
    `Doação (15%): ${formatBRL(order.donatedAmount)}`,
    '',
    `Pagamento: ${paymentLabel}`,
    `Status do pagamento: ${order.payment?.status ?? ''}`,
    ...(order.payment?.checkoutUrl
      ? [`Link de pagamento Mercado Pago: ${order.payment.checkoutUrl}`]
      : []),
  ];

  if (order.rewardCoupon?.code) {
    textLines.push(`Cupom de recompensa gerado: ${order.rewardCoupon.code}`);
  }

  const itemsHtml = items
    .map(
      (item) =>
        `<li>${escapeHtml(item.quantity)}x ${escapeHtml(item.title)} — ${escapeHtml(formatBRL(item.lineTotal))}</li>`,
    )
    .join('');

  const html = `
    <h2>Novo pedido ${escapeHtml(order.id)}</h2>
    <p><strong>Cliente:</strong> ${escapeHtml(order.customer?.name)}<br>
    <strong>E-mail:</strong> ${escapeHtml(order.customer?.email)}<br>
    <strong>Telefone:</strong> ${escapeHtml(order.customer?.phone)}</p>
    <p><strong>${order.delivery?.mode === 'retirada' ? 'Retirada' : 'Entrega'}:</strong> ${escapeHtml(deliveryText)}</p>
    <h3>Itens</h3>
    <ul>${itemsHtml}</ul>
    <p>
      Subtotal: ${escapeHtml(formatBRL(order.subtotal))}<br>
      ${order.couponCode ? `Cupom ${escapeHtml(order.couponCode)}: -${escapeHtml(formatBRL(order.discount))}<br>` : ''}
      ${order.delivery?.mode === 'entrega' ? `Entrega: ${escapeHtml(formatBRL(order.deliveryFee))}<br>` : ''}
      <strong>Total: ${escapeHtml(formatBRL(order.total))}</strong><br>
      Doação (15%): ${escapeHtml(formatBRL(order.donatedAmount))}
    </p>
    <p><strong>Pagamento:</strong> ${escapeHtml(paymentLabel)}<br>
    <strong>Status do pagamento:</strong> ${escapeHtml(order.payment?.status)}</p>
    ${order.payment?.checkoutUrl ? `<p>Link de pagamento Mercado Pago: ${escapeHtml(order.payment.checkoutUrl)}</p>` : ''}
    ${order.rewardCoupon?.code ? `<p>Cupom de recompensa gerado: ${escapeHtml(order.rewardCoupon.code)}</p>` : ''}
  `.trim();

  return {
    subject: `Novo pedido ${order.id} — ${formatBRL(order.total)}`,
    text: textLines.join('\n'),
    html,
  };
}

export async function notifyNewOrder(order) {
  const apiKey = String(process.env.RESEND_API_KEY ?? '').trim();
  const storeEmail = String(process.env.EMAIL_LOJA ?? '').trim();

  if (!apiKey || !storeEmail) {
    console.warn('E-mail de novo pedido não enviado: RESEND_API_KEY ou EMAIL_LOJA não configuradas.');
    return { sent: false, reason: 'not_configured' };
  }

  try {
    const { subject, text, html } = buildNewOrderEmail(order);
    const from =
      String(process.env.EMAIL_REMETENTE ?? '').trim() ||
      'Candy Cat <onboarding@resend.dev>';

    const response = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [storeEmail],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const details = await response.text().catch(() => '');
      console.error(
        `Falha ao enviar e-mail do pedido ${order.id}: HTTP ${response.status} ${details.slice(0, 300)}`,
      );
      return { sent: false, status: response.status };
    }

    return { sent: true, status: response.status };
  } catch (err) {
    console.error(`Falha ao enviar e-mail do pedido ${order.id}:`, err?.message ?? err);
    return { sent: false, reason: 'request_failed' };
  }
}
