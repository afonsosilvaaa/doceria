export const DONATION_RATE = 0.15;

// Cardápio da Candy Cat. Cada categoria é identificada pelo campo `category`
// e exibida em uma seção própria no site. Edite livremente sabores e preços.
export const PRODUCTS = [
  // Brownies
  {
    id: 'brownie-chocolate',
    title: 'Brownie de Chocolate',
    category: 'brownies',
    description:
      'Massa intensa de chocolate meio amargo, com casquinha crocante e centro macio e úmido.',
    price: 8,
    unit: 'Unidade (70 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Brownie artesanal de chocolate da Candy Cat',
  },
  {
    id: 'brownie-ninho',
    title: 'Brownie de Ninho',
    category: 'brownies',
    description:
      'Brownie macio de chocolate com recheio cremoso de leite Ninho e finalização de chocolate branco.',
    price: 9,
    unit: 'Unidade (70 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Brownie artesanal de leite Ninho da Candy Cat',
  },
  {
    id: 'brownie-morango',
    title: 'Brownie de Morango',
    category: 'brownies',
    description:
      'Brownie de chocolate com recheio cremoso de morango e pedacinhos de morango fresco.',
    price: 9.5,
    unit: 'Unidade (70 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Brownie artesanal de morango da Candy Cat',
  },

  // Bolos de pote
  {
    id: 'bolo-pote-chocolate',
    title: 'Bolo de Pote de Chocolate',
    category: 'bolos-de-pote',
    description:
      'Camadas de bolo fofinho de chocolate com recheio cremoso de chocolate meio amargo.',
    price: 16,
    unit: 'Pote (250 ml)',
    image: 'images/bolos.jpg',
    alt: 'Bolo de pote de chocolate da Candy Cat',
  },
  {
    id: 'bolo-pote-ninho',
    title: 'Bolo de Pote de Ninho',
    category: 'bolos-de-pote',
    description:
      'Bolo amanteigado com creme de leite Ninho e finalização de leite em pó.',
    price: 17,
    unit: 'Pote (250 ml)',
    image: 'images/bolos.jpg',
    alt: 'Bolo de pote de leite Ninho da Candy Cat',
  },
  {
    id: 'bolo-pote-morango',
    title: 'Bolo de Pote de Morango',
    category: 'bolos-de-pote',
    description:
      'Bolo de baunilha com creme de morango e pedaços de morango fresco.',
    price: 17,
    unit: 'Pote (250 ml)',
    image: 'images/bolos.jpg',
    alt: 'Bolo de pote de morango da Candy Cat',
  },

  // Docinhos
  {
    id: 'docinho-chocolate',
    title: 'Docinhos de Chocolate',
    category: 'docinhos',
    description:
      'Brigadeiros gourmet de chocolate meio amargo, feitos à mão e finalizados com granulado.',
    price: 18,
    unit: 'Caixa com 6 unidades',
    image: 'images/brigadeiros.jpg',
    alt: 'Caixa de docinhos de chocolate da Candy Cat',
  },
  {
    id: 'docinho-ninho',
    title: 'Docinhos de Ninho',
    category: 'docinhos',
    description:
      'Docinhos cremosos de leite Ninho enrolados em leite em pó.',
    price: 19,
    unit: 'Caixa com 6 unidades',
    image: 'images/brigadeiros.jpg',
    alt: 'Caixa de docinhos de leite Ninho da Candy Cat',
  },
  {
    id: 'docinho-morango',
    title: 'Docinhos de Morango',
    category: 'docinhos',
    description:
      'Docinhos de chocolate branco com recheio de morango e finalização rosada.',
    price: 19,
    unit: 'Caixa com 6 unidades',
    image: 'images/brigadeiros.jpg',
    alt: 'Caixa de docinhos de morango da Candy Cat',
  },

  // Palha italiana
  {
    id: 'palha-italiana-chocolate',
    title: 'Palha Italiana de Chocolate',
    category: 'palha-italiana',
    description:
      'Quadradinhos de palha italiana com chocolate meio amargo e pedaços de biscoito crocante.',
    price: 16,
    unit: 'Caixa com 4 unidades',
    image: 'images/tortas.jpg',
    alt: 'Palha italiana de chocolate da Candy Cat',
  },
  {
    id: 'palha-italiana-ninho',
    title: 'Palha Italiana de Ninho',
    category: 'palha-italiana',
    description:
      'Palha italiana cremosa de leite Ninho com biscoito crocante e finalização de leite em pó.',
    price: 17,
    unit: 'Caixa com 4 unidades',
    image: 'images/tortas.jpg',
    alt: 'Palha italiana de leite Ninho da Candy Cat',
  },
  {
    id: 'palha-italiana-morango',
    title: 'Palha Italiana de Morango',
    category: 'palha-italiana',
    description:
      'Palha italiana com chocolate branco, morango e pedaços de biscoito crocante.',
    price: 17,
    unit: 'Caixa com 4 unidades',
    image: 'images/tortas.jpg',
    alt: 'Palha italiana de morango da Candy Cat',
  },

  // Trufas
  {
    id: 'trufa-chocolate',
    title: 'Trufa de Chocolate',
    category: 'trufas',
    description:
      'Trufa artesanal de chocolate meio amargo com recheio cremoso e cacau polvilhado.',
    price: 6.5,
    unit: 'Unidade (30 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Trufa artesanal de chocolate da Candy Cat',
  },
  {
    id: 'trufa-ninho',
    title: 'Trufa de Ninho',
    category: 'trufas',
    description:
      'Trufa de chocolate branco com recheio cremoso de leite Ninho.',
    price: 7,
    unit: 'Unidade (30 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Trufa artesanal de leite Ninho da Candy Cat',
  },
  {
    id: 'trufa-morango',
    title: 'Trufa de Morango',
    category: 'trufas',
    description:
      'Trufa de chocolate ao leite com recheio cremoso de morango.',
    price: 7,
    unit: 'Unidade (30 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Trufa artesanal de morango da Candy Cat',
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
