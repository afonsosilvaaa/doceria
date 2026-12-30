// Tabela de frete por bairro (valores em reais). Edite aqui para ajustar a taxa.
export const DELIVERY_FEES_BY_NEIGHBORHOOD = {
  'passagem de areia': 5,
  'cohabinal': 8,
  'nova esperança': 9,
};

// Taxa usada para bairros que ainda não estejam na tabela acima.
export const DEFAULT_DELIVERY_FEE = 5;

export function normalizeNeighborhood(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const NORMALIZED_DELIVERY_FEES = Object.fromEntries(
  Object.entries(DELIVERY_FEES_BY_NEIGHBORHOOD).map(([neighborhood, fee]) => [
    normalizeNeighborhood(neighborhood),
    Number(fee),
  ]),
);

export function getDeliveryFee(neighborhood) {
  const key = normalizeNeighborhood(neighborhood);
  if (key && Object.hasOwn(NORMALIZED_DELIVERY_FEES, key)) {
    return NORMALIZED_DELIVERY_FEES[key];
  }
  return Number(DEFAULT_DELIVERY_FEE);
}
