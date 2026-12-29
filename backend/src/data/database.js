import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { COUPONS, DONATION_RATE, PRODUCTS } from './catalog.js';
import { generatePixPayload, PIX_KEY } from '../utils/pix.js';
import { generateQrSvg } from '../utils/qr.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '../../data');
export const DB_PATH = join(DATA_DIR, 'candycat.db');
const LEGACY_JSON_PATH = join(DATA_DIR, 'db.json');

let dbInstance = null;

export function getDb() {
  if (dbInstance) return dbInstance;
  mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedDefaults(db);
  migrateLegacyJsonIfNeeded(db);
  dbInstance = db;
  return db;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      zip_code TEXT NOT NULL,
      street TEXT NOT NULL,
      number TEXT NOT NULL,
      complement TEXT NOT NULL DEFAULT '',
      neighborhood TEXT NOT NULL,
      city TEXT NOT NULL,
      reference TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      price REAL NOT NULL,
      unit TEXT NOT NULL,
      image TEXT NOT NULL,
      alt TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 30,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS coupons (
      code TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('percent', 'fixed')),
      value REAL NOT NULL,
      min_subtotal REAL NOT NULL DEFAULT 0,
      owner_email TEXT,
      owner_user_id TEXT,
      single_use INTEGER NOT NULL DEFAULT 0,
      used_at TEXT,
      used_order_id TEXT,
      source TEXT NOT NULL DEFAULT 'promo',
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      customer_name TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      delivery_mode TEXT NOT NULL DEFAULT 'entrega',
      delivery_street TEXT NOT NULL DEFAULT '',
      delivery_number TEXT NOT NULL DEFAULT '',
      delivery_complement TEXT NOT NULL DEFAULT '',
      delivery_neighborhood TEXT NOT NULL DEFAULT '',
      delivery_city TEXT NOT NULL DEFAULT '',
      delivery_zip_code TEXT NOT NULL DEFAULT '',
      delivery_reference TEXT NOT NULL DEFAULT '',
      payment_method TEXT NOT NULL DEFAULT 'pix',
      payment_change_for REAL,
      payment_status TEXT NOT NULL DEFAULT 'aguardando_pagamento',
      pix_code TEXT,
      pix_txid TEXT,
      coupon_code TEXT,
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      donated_amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'recebido',
      reward_coupon_code TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      title TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL,
      line_total REAL NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON orders(customer_email);
    CREATE INDEX IF NOT EXISTS idx_coupons_owner_email ON coupons(owner_email);
    CREATE INDEX IF NOT EXISTS idx_coupons_owner_user_id ON coupons(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON addresses(user_id);
  `);
}

function seedDefaults(db) {
  const now = new Date().toISOString();

  const insertProduct = db.prepare(`
    INSERT OR IGNORE INTO products
      (id, title, category, description, price, unit, image, alt, stock, active, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  PRODUCTS.forEach((p, idx) => {
    insertProduct.run(
      p.id,
      p.title,
      p.category,
      p.description,
      p.price,
      p.unit,
      p.image,
      p.alt,
      p.stock ?? 30,
      idx,
    );
  });

  const insertCoupon = db.prepare(`
    INSERT OR IGNORE INTO coupons
      (code, description, type, value, min_subtotal, owner_email, owner_user_id, single_use, source, created_at)
    VALUES (?, ?, ?, ?, ?, NULL, NULL, 0, 'promo', ?)
  `);
  for (const c of COUPONS) {
    insertCoupon.run(c.code, c.description, c.type, c.value, c.minSubtotal ?? 0, now);
  }
}

function migrateLegacyJsonIfNeeded(db) {
  if (!existsSync(LEGACY_JSON_PATH)) return;
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const orderCount = db.prepare('SELECT COUNT(*) AS count FROM orders').get().count;
  if (userCount > 0 || orderCount > 0) return;

  try {
    const raw = JSON.parse(readFileSync(LEGACY_JSON_PATH, 'utf8'));
    const users = Array.isArray(raw.users) ? raw.users : [];
    const orders = Array.isArray(raw.orders) ? raw.orders : [];

    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (id, name, email, password_hash, phone, created_at)
      VALUES (?, ?, ?, ?, '', ?)
    `);
    const insertOrder = db.prepare(`
      INSERT OR IGNORE INTO orders (
        id, user_id, customer_name, customer_email, customer_phone,
        delivery_mode, delivery_street, delivery_number, delivery_complement,
        delivery_neighborhood, delivery_city, delivery_zip_code, delivery_reference,
        payment_method, payment_change_for, payment_status,
        coupon_code, subtotal, discount, total, donated_amount, status, created_at
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, title, unit_price, quantity, line_total)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    db.exec('BEGIN');
    try {
      for (const u of users) {
        if (!u?.id || !u?.email || !u?.passwordHash) continue;
        insertUser.run(
          u.id,
          String(u.name ?? 'Cliente'),
          String(u.email).toLowerCase(),
          u.passwordHash,
          u.createdAt || new Date().toISOString(),
        );
      }

      for (const o of orders) {
        if (!o?.id) continue;
        const c = o.customer ?? {};
        const d = o.delivery ?? {};
        const p = o.payment ?? {};
        insertOrder.run(
          o.id,
          c.name ?? '',
          String(c.email ?? '').toLowerCase(),
          c.phone ?? '',
          d.mode ?? 'entrega',
          d.street ?? '',
          d.number ?? '',
          d.complement ?? '',
          d.neighborhood ?? '',
          d.city ?? '',
          d.zipCode ?? '',
          d.reference ?? '',
          p.method ?? 'pix',
          p.changeFor ?? null,
          p.method === 'pix' ? 'aguardando_pix' : 'aguardando_pagamento',
          o.couponCode ?? null,
          Number(o.subtotal ?? 0),
          Number(o.discount ?? 0),
          Number(o.total ?? 0),
          Number(o.donatedAmount ?? 0),
          o.status ?? 'recebido',
          o.createdAt || new Date().toISOString(),
        );
        for (const item of Array.isArray(o.items) ? o.items : []) {
          insertOrderItem.run(
            o.id,
            item.productId,
            item.title,
            Number(item.unitPrice ?? 0),
            Number(item.quantity ?? 1),
            Number(item.lineTotal ?? 0),
          );
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } catch (err) {
    console.warn('Falha ao migrar db.json legado:', err.message);
  }
}

export function mapProductRow(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    description: row.description,
    price: Number(row.price),
    unit: row.unit,
    image: row.image,
    alt: row.alt,
    stock: Number(row.stock),
  };
}

export function mapCouponRow(row) {
  return {
    code: row.code,
    description: row.description,
    type: row.type,
    value: Number(row.value),
    minSubtotal: Number(row.min_subtotal),
    singleUse: Boolean(row.single_use),
    personal: Boolean(row.owner_email || row.owner_user_id),
    source: row.source,
    usedAt: row.used_at ?? null,
  };
}

export function mapAddressRow(row) {
  return {
    id: row.id,
    label: row.label,
    zipCode: row.zip_code,
    street: row.street,
    number: row.number,
    complement: row.complement,
    neighborhood: row.neighborhood,
    city: row.city,
    reference: row.reference,
  };
}

export function listProducts() {
  const db = getDb();
  return db
    .prepare('SELECT * FROM products WHERE active = 1 ORDER BY sort_order ASC, title ASC')
    .all()
    .map(mapProductRow);
}

export function getProductById(id) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(id);
  return row ? mapProductRow(row) : null;
}

export function listPublicCoupons() {
  const db = getDb();
  return db
    .prepare(
      `SELECT * FROM coupons
       WHERE owner_email IS NULL AND owner_user_id IS NULL
       ORDER BY min_subtotal ASC, code ASC`,
    )
    .all()
    .map(mapCouponRow);
}

export function listUserCoupons({ userId = null, email = null }) {
  const db = getDb();
  const cleanEmail = email ? String(email).trim().toLowerCase() : null;
  if (!userId && !cleanEmail) return [];

  const rows = db
    .prepare(
      `SELECT * FROM coupons
       WHERE ((? IS NOT NULL AND owner_user_id = ?) OR (? IS NOT NULL AND LOWER(owner_email) = ?))
       ORDER BY used_at IS NOT NULL ASC, created_at DESC`,
    )
    .all(userId, userId, cleanEmail, cleanEmail);

  return rows.map(mapCouponRow);
}

export function evaluateCouponFromDb(rawCode, subtotal, { userId = null, email = null } = {}) {
  const code = String(rawCode ?? '').trim().toUpperCase();
  if (!code) {
    return { valid: false, message: 'Digite um código de cupom.' };
  }

  const db = getDb();
  const row = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ?').get(code);
  if (!row) {
    return { valid: false, message: 'Cupom não encontrado ou expirado.' };
  }

  if (row.single_use && row.used_at) {
    return { valid: false, message: 'Este cupom já foi utilizado.' };
  }

  const cleanEmail = email ? String(email).trim().toLowerCase() : null;
  if (row.owner_email || row.owner_user_id) {
    const matchesUser = userId && row.owner_user_id && row.owner_user_id === userId;
    const matchesEmail = cleanEmail && row.owner_email && row.owner_email.toLowerCase() === cleanEmail;
    if (!matchesUser && !matchesEmail) {
      return {
        valid: false,
        message: 'Este cupom é exclusivo da conta/e-mail que realizou a primeira compra.',
      };
    }
  }

  const minSubtotal = Number(row.min_subtotal);
  if (subtotal < minSubtotal) {
    return {
      valid: false,
      message: `Este cupom exige pedido mínimo de R$ ${minSubtotal.toFixed(2).replace('.', ',')}.`,
    };
  }

  const rawDiscount = row.type === 'percent' ? subtotal * (Number(row.value) / 100) : Number(row.value);
  const discount = Math.min(Number(rawDiscount.toFixed(2)), subtotal);

  return {
    valid: true,
    coupon: mapCouponRow(row),
    discount,
  };
}

function generateUniqueRewardCode(db) {
  for (let i = 0; i < 10; i++) {
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    const candidate = `VOLTE20-${suffix}`;
    const exists = db.prepare('SELECT 1 FROM coupons WHERE code = ?').get(candidate);
    if (!exists) return candidate;
  }
  return `VOLTE20-${randomUUID().slice(0, 6).toUpperCase()}`;
}

export function buildOrderObject(row, includeQr = false) {
  const db = getDb();
  const items = db
    .prepare(
      'SELECT product_id, title, unit_price, quantity, line_total FROM order_items WHERE order_id = ? ORDER BY id ASC',
    )
    .all(row.id)
    .map((item) => ({
      productId: item.product_id,
      title: item.title,
      unitPrice: Number(item.unit_price),
      quantity: Number(item.quantity),
      lineTotal: Number(item.line_total),
    }));

  let pix = null;
  if (row.payment_method === 'pix' && row.pix_code) {
    pix = {
      key: PIX_KEY,
      txid: row.pix_txid || row.id.replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
      amount: Number(row.total),
      code: row.pix_code,
      qrSvg: includeQr ? generateQrSvg(row.pix_code) : undefined,
    };
  }

  let rewardCoupon = null;
  if (row.reward_coupon_code) {
    const rewardRow = db.prepare('SELECT * FROM coupons WHERE code = ?').get(row.reward_coupon_code);
    if (rewardRow) rewardCoupon = mapCouponRow(rewardRow);
  }

  return {
    id: row.id,
    userId: row.user_id ?? null,
    items,
    customer: {
      name: row.customer_name,
      email: row.customer_email,
      phone: row.customer_phone,
    },
    delivery: {
      mode: row.delivery_mode,
      street: row.delivery_street,
      number: row.delivery_number,
      complement: row.delivery_complement,
      neighborhood: row.delivery_neighborhood,
      city: row.delivery_city,
      zipCode: row.delivery_zip_code,
      reference: row.delivery_reference,
    },
    payment: {
      method: row.payment_method,
      changeFor: row.payment_change_for === null ? null : Number(row.payment_change_for),
      status: row.payment_status,
    },
    pix,
    couponCode: row.coupon_code ?? null,
    rewardCoupon,
    subtotal: Number(row.subtotal),
    discount: Number(row.discount),
    total: Number(row.total),
    donatedAmount: Number(row.donated_amount),
    status: row.status,
    createdAt: row.created_at,
  };
}

export function createOrderInDb({ items, couponCode, customer, delivery, payment, userId = null }) {
  const db = getDb();
  const cleanEmail = customer.email.trim().toLowerCase();
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    // Resolve linked user account if buyer isn't logged in but email already exists
    let resolvedUserId = userId;
    if (!resolvedUserId) {
      const existingUser = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
      if (existingUser) resolvedUserId = existingUser.id;
    }

    // Validate items & stock against SQLite
    const orderItems = [];
    for (const rawItem of items) {
      const productRow = db
        .prepare('SELECT * FROM products WHERE id = ? AND active = 1')
        .get(rawItem.productId);
      const quantity = Number(rawItem.quantity);
      if (!productRow || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        db.exec('ROLLBACK');
        return { error: 'Item inválido na sacola.', status: 400 };
      }
      if (Number(productRow.stock) < quantity) {
        db.exec('ROLLBACK');
        return {
          error: `Estoque insuficiente para ${productRow.title} (disponível: ${productRow.stock}).`,
          status: 409,
        };
      }
      orderItems.push({
        productId: productRow.id,
        title: productRow.title,
        unitPrice: Number(productRow.price),
        quantity,
        lineTotal: Number((Number(productRow.price) * quantity).toFixed(2)),
      });
    }

    const subtotal = Number(orderItems.reduce((sum, i) => sum + i.lineTotal, 0).toFixed(2));
    let discount = 0;
    let appliedCoupon = null;

    if (couponCode) {
      const check = evaluateCouponFromDb(couponCode, subtotal, {
        userId: resolvedUserId,
        email: cleanEmail,
      });
      if (!check.valid) {
        db.exec('ROLLBACK');
        return { error: check.message, status: 400 };
      }
      discount = check.discount;
      appliedCoupon = check.coupon;
    }

    const total = Number(Math.max(0, subtotal - discount).toFixed(2));
    const donatedAmount = Number((total * DONATION_RATE).toFixed(2));

    if (
      payment.method === 'dinheiro' &&
      payment.changeFor !== null &&
      payment.changeFor < total
    ) {
      db.exec('ROLLBACK');
      return {
        error: 'O valor para troco deve ser maior ou igual ao total do pedido.',
        status: 400,
      };
    }

    // Check if this is the buyer's FIRST purchase (no prior orders AND no prior first-purchase reward coupon)
    const priorOrders = db
      .prepare(
        `SELECT COUNT(*) AS count FROM orders
         WHERE LOWER(customer_email) = ?
            OR (? IS NOT NULL AND user_id = ?)`,
      )
      .get(cleanEmail, resolvedUserId, resolvedUserId).count;

    const priorReward = db
      .prepare(
        `SELECT 1 FROM coupons
         WHERE source = 'primeira_compra'
           AND (LOWER(owner_email) = ? OR (? IS NOT NULL AND owner_user_id = ?))`,
      )
      .get(cleanEmail, resolvedUserId, resolvedUserId);

    const isFirstPurchase = priorOrders === 0 && !priorReward;

    const orderId = `CC-${randomUUID().slice(0, 8).toUpperCase()}`;
    const txid = orderId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const pixData =
      payment.method === 'pix'
        ? generatePixPayload({ amount: total, txid })
        : null;
    const paymentStatus = payment.method === 'pix' ? 'aguardando_pix' : 'aguardando_pagamento';

    let rewardCouponCode = null;
    if (isFirstPurchase) {
      rewardCouponCode = generateUniqueRewardCode(db);
      db.prepare(
        `INSERT INTO coupons
          (code, description, type, value, min_subtotal, owner_email, owner_user_id, single_use, source, created_at)
         VALUES (?, ?, 'percent', 20, 0, ?, ?, 1, 'primeira_compra', ?)`,
      ).run(
        rewardCouponCode,
        '20% de desconto — recompensa pela sua primeira compra!',
        cleanEmail,
        resolvedUserId,
        now,
      );
    }

    db.prepare(
      `INSERT INTO orders (
        id, user_id, customer_name, customer_email, customer_phone,
        delivery_mode, delivery_street, delivery_number, delivery_complement,
        delivery_neighborhood, delivery_city, delivery_zip_code, delivery_reference,
        payment_method, payment_change_for, payment_status, pix_code, pix_txid,
        coupon_code, subtotal, discount, total, donated_amount, status, reward_coupon_code, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recebido', ?, ?)`,
    ).run(
      orderId,
      resolvedUserId,
      customer.name,
      cleanEmail,
      customer.phone,
      delivery.mode,
      delivery.street,
      delivery.number,
      delivery.complement,
      delivery.neighborhood,
      delivery.city,
      delivery.zipCode,
      delivery.reference,
      payment.method,
      payment.changeFor,
      paymentStatus,
      pixData?.code ?? null,
      pixData?.txid ?? null,
      appliedCoupon?.code ?? null,
      subtotal,
      discount,
      total,
      donatedAmount,
      rewardCouponCode,
      now,
    );

    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, title, unit_price, quantity, line_total)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const decrementStock = db.prepare(`
      UPDATE products SET stock = stock - ? WHERE id = ?
    `);
    for (const item of orderItems) {
      insertItem.run(orderId, item.productId, item.title, item.unitPrice, item.quantity, item.lineTotal);
      decrementStock.run(item.quantity, item.productId);
    }

    if (appliedCoupon?.singleUse) {
      db.prepare('UPDATE coupons SET used_at = ?, used_order_id = ? WHERE code = ?').run(
        now,
        orderId,
        appliedCoupon.code,
      );
    }

    // Save address automatically for logged-in users when delivering
    if (resolvedUserId && delivery.mode === 'entrega' && delivery.street && delivery.number) {
      const existingAddr = db
        .prepare(
          `SELECT id FROM addresses
           WHERE user_id = ? AND zip_code = ? AND LOWER(street) = LOWER(?) AND number = ?`,
        )
        .get(resolvedUserId, delivery.zipCode, delivery.street, delivery.number);
      if (!existingAddr) {
        db.prepare(
          `INSERT INTO addresses
            (id, user_id, label, zip_code, street, number, complement, neighborhood, city, reference, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          `addr-${randomUUID().slice(0, 8)}`,
          resolvedUserId,
          `${delivery.street}, ${delivery.number}`,
          delivery.zipCode,
          delivery.street,
          delivery.number,
          delivery.complement,
          delivery.neighborhood,
          delivery.city,
          delivery.reference,
          now,
        );
      }
      if (customer.phone) {
        db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(customer.phone, resolvedUserId);
      }
    }

    db.exec('COMMIT');

    const createdRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    return { order: buildOrderObject(createdRow, true), status: 201 };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignora rollback redundante
    }
    throw err;
  }
}

export function getDatabaseStats() {
  const db = getDb();
  return {
    products: db.prepare('SELECT COUNT(*) AS count FROM products WHERE active = 1').get().count,
    users: db.prepare('SELECT COUNT(*) AS count FROM users').get().count,
    orders: db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,
    coupons: db.prepare('SELECT COUNT(*) AS count FROM coupons').get().count,
  };
}
