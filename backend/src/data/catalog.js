export const DONATION_RATE = 0.15;

export const PRODUCTS = [
  {
    id: 'bolo-gatinho',
    title: 'Bolo de Gatinho',
    category: 'bolos',
    description:
      'Massa leve de baunilha com recheio cremoso, orelhinhas delicadas, bigodes de chocolate e morangos frescos.',
    price: 115,
    unit: 'Inteiro (12 fatias)',
    image: 'images/bolos.jpg',
    alt: 'Bolo artesanal em formato de gatinho com cobertura de baunilha, orelhinhas e morangos frescos',
  },
  {
    id: 'caixa-brigadeiros-patinhas',
    title: 'Brigadeiros & Patinhas',
    category: 'brigadeiros',
    description:
      'Brigadeiros com orelhinhas de chocolate, pistache, macarons de patinha e biscoitos amanteigados.',
    price: 52,
    unit: 'Caixa com 12 unidades',
    image: 'images/brigadeiros.jpg',
    alt: 'Prato de cerâmica com brigadeiros de chocolate e pistache, macarons de patinha e biscoitos de gato',
  },
  {
    id: 'duo-tortas-cafe',
    title: 'Tortas & Café',
    category: 'tortas',
    description:
      'Massa amanteigada, merengue maçaricado e cremes delicados para saborear ao lado de um bom café.',
    price: 24,
    unit: 'Porção individual',
    image: 'images/tortas.jpg',
    alt: 'Torta de limão com merengue, tartelete de morango e choux ao lado de uma xícara de café espresso',
  },
  // PRODUTO DE TESTE (R$ 1,00) — remova este objeto para tirá-lo do cardápio.
  {
    id: 'item-teste-1-real',
    title: 'Item de teste — R$ 1,00',
    category: 'teste',
    description:
      'Produto de teste para validar pedidos e pagamentos. Pode ser removido do cardápio depois.',
    price: 1,
    unit: 'Unidade',
    image: 'images/tortas.jpg',
    alt: 'Item de teste do cardápio Candy Cat',
  },
];

export const COUPONS = [
  {
    code: 'MIAU10',
    description: '10% de desconto em qualquer pedido',
    type: 'percent',
    value: 10,
    minSubtotal: 0,
  },
  {
    code: 'GATO15',
    description: '15% de desconto acima de R$ 50',
    type: 'percent',
    value: 15,
    minSubtotal: 50,
  },
  {
    code: 'CANDY20',
    description: 'R$ 20 de desconto acima de R$ 80',
    type: 'fixed',
    value: 20,
    minSubtotal: 80,
  },
];

export function evaluateCoupon(rawCode, subtotal) {
  const code = String(rawCode ?? '').trim().toUpperCase();
  if (!code) {
    return { valid: false, message: 'Digite um código de cupom.' };
  }

  const coupon = COUPONS.find((c) => c.code === code);
  if (!coupon) {
    return { valid: false, message: 'Cupom não encontrado ou expirado.' };
  }

  if (subtotal < coupon.minSubtotal) {
    return {
      valid: false,
      message: `Este cupom exige pedido mínimo de R$ ${coupon.minSubtotal.toFixed(2).replace('.', ',')}.`,
    };
  }

  const rawDiscount = coupon.type === 'percent' ? subtotal * (coupon.value / 100) : coupon.value;
  const discount = Math.min(Number(rawDiscount.toFixed(2)), subtotal);

  return {
    valid: true,
    coupon: {
      code: coupon.code,
      description: coupon.description,
      type: coupon.type,
      value: coupon.value,
      minSubtotal: coupon.minSubtotal,
    },
    discount,
  };
}
