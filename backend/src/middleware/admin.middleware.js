import { timingSafeEqual } from 'node:crypto';

export function requireAdmin(req, res, next) {
  const configured = String(process.env.ADMIN_TOKEN ?? '').trim();
  if (!configured) {
    return res.status(503).json({ message: 'Confirmação manual indisponível: ADMIN_TOKEN não configurado.' });
  }

  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
  const provided = String(req.headers['x-admin-token'] || bearer).trim();
  const expectedBuf = Buffer.from(configured);
  const providedBuf = Buffer.from(provided);

  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return res.status(401).json({ message: 'Acesso administrativo não autorizado.' });
  }
  return next();
}
