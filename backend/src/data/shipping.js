// Valores iniciais da tabela de frete por bairro (em reais).
// Depois da primeira inicialização, a tabela fica salva no banco e pode ser
// editada pelo painel da loja em /admin.
export const DEFAULT_DELIVERY_FEES = [
  { neighborhood: 'Passagem de Areia', fee: 5 },
  { neighborhood: 'Cohabinal', fee: 8 },
  { neighborhood: 'Nova Esperança', fee: 9 },
];

// Taxa inicial usada para bairros que não estejam na tabela.
export const DEFAULT_DELIVERY_FEE = 5;

export function normalizeNeighborhood(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

// Mantido para compatibilidade com importações antigas.
export const DELIVERY_FEES_BY_NEIGHBORHOOD = Object.fromEntries(
  DEFAULT_DELIVERY_FEES.map(({ neighborhood, fee }) => [
    normalizeNeighborhood(neighborhood),
    Number(fee),
  ]),
);

export function getDefaultDeliveryFeeStatic() {
  return Number(DEFAULT_DELIVERY_FEE);
}
