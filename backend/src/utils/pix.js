export function getPixKey() {
  return String(process.env.PIX_KEY ?? '').trim();
}

export const PIX_MERCHANT_NAME = process.env.PIX_MERCHANT_NAME || 'CANDY CAT DOCERIA';
export const PIX_MERCHANT_CITY = process.env.PIX_MERCHANT_CITY || 'SAO PAULO';

function normalizeAscii(value, maxLen) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, maxLen);
}

function normalizeTxid(value) {
  const cleaned = String(value ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 25);
  return cleaned || '***';
}

function tlv(id, value) {
  const str = String(value);
  const len = String(str.length).padStart(2, '0');
  return `${id}${len}${str}`;
}

export function crc16Ccitt(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Generates an official Banco Central do Brasil Pix BR Code (EMV QRCPS-MPM).
 */
export function generatePixPayload({
  key,
  amount,
  txid,
  merchantName = PIX_MERCHANT_NAME,
  merchantCity = PIX_MERCHANT_CITY,
}) {
  const resolvedKey = String(key ?? getPixKey()).trim();
  if (!resolvedKey) {
    throw new Error('PIX_KEY não configurada.');
  }
  const safeAmount = Number(amount);
  const safeTxid = normalizeTxid(txid);
  const gui = tlv('00', 'br.gov.bcb.pix');
  const keyField = tlv('01', resolvedKey);
  const merchantAccount = tlv('26', `${gui}${keyField}`);

  const fields = [
    tlv('00', '01'),
    tlv('01', '12'),
    merchantAccount,
    tlv('52', '0000'),
    tlv('53', '986'),
  ];

  if (Number.isFinite(safeAmount) && safeAmount > 0) {
    fields.push(tlv('54', safeAmount.toFixed(2)));
  }

  fields.push(
    tlv('58', 'BR'),
    tlv('59', normalizeAscii(merchantName, 25) || 'CANDY CAT'),
    tlv('60', normalizeAscii(merchantCity, 15) || 'SAO PAULO'),
    tlv('62', tlv('05', safeTxid)),
  );

  const withoutCrc = `${fields.join('')}6304`;
  const crc = crc16Ccitt(withoutCrc);
  return {
    key: resolvedKey,
    txid: safeTxid,
    amount: Number.isFinite(safeAmount) ? Number(safeAmount.toFixed(2)) : 0,
    code: `${withoutCrc}${crc}`,
  };
}
