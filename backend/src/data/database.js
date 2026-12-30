import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import { COUPONS, DONATION_RATE, PRODUCTS } from './catalog.js';
import {
  DEFAULT_DELIVERY_FEE,
  DEFAULT_DELIVERY_FEES,
  normalizeNeighborhood,
} from './shipping.js';
import { generatePixPayload, getPixKey } from '../utils/pix.js';
import { generateQrSvg } from '../utils/qr.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '../../data');
const LEGACY_JSON_PATH = join(DATA_DIR, 'db.json');

let dbInstance = null;
let dbInitPromise = null;

export async function getDb() {
  if (dbInstance) return dbInstance;
  if (!dbInitPromise) {
    dbInitPromise = initializeDb().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
}

async function initializeDb() {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) {
    throw new Error('TURSO_DATABASE_URL não configurada.');
  }

  const db = createClient({
    url,
    authToken: process.env.TURSO_AUTH_TOKEN,
  });

  await db.execute('PRAGMA foreign_keys = ON;');
  await initSchema(db);
  await seedDefaults(db);
  await migrateLegacyJsonIfNeeded(db);
  dbInstance = db;
  return db;
}

async function initSchema(db) {
  await db.executeMultiple(`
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
      delivery_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      donated_amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'recebido',
      reward_coupon_code TEXT,
      checkout_url TEXT,
      mp_preference_id TEXT,
      mp_payment_id TEXT,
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

    CREATE TABLE IF NOT EXISTS delivery_fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      neighborhood TEXT NOT NULL,
      normalized_neighborhood TEXT NOT NULL UNIQUE,
      fee REAL NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON orders(customer_email);
    CREATE INDEX IF NOT EXISTS idx_coupons_owner_email ON coupons(owner_email);
    CREATE INDEX IF NOT EXISTS idx_coupons_owner_user_id ON coupons(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON addresses(user_id);
  `);

  // Migrações incrementais para bancos já criados.
  const { rows: orderColumns } = await db.execute('PRAGMA table_info(orders)');
  const existingOrderColumns = new Set(orderColumns.map((column) => column.name));
  const orderMigrations = [
    ['delivery_fee', 'REAL NOT NULL DEFAULT 0'],
    ['checkout_url', 'TEXT'],
    ['mp_preference_id', 'TEXT'],
    ['mp_payment_id', 'TEXT'],
  ];
  for (const [columnName, definition] of orderMigrations) {
    if (!existingOrderColumns.has(columnName)) {
      await db.execute(`ALTER TABLE orders ADD COLUMN ${columnName} ${definition}`);
    }
  }
}

async function seedDefaults(db) {
  const now = new Date().toISOString();
  const statements = [];

  PRODUCTS.forEach((p, idx) => {
    statements.push({
      sql: `
        INSERT INTO products
          (id, title, category, description, price, unit, image, alt, stock, active, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          category = excluded.category,
          description = excluded.description,
          price = excluded.price,
          unit = excluded.unit,
          image = excluded.image,
          alt = excluded.alt,
          active = 1,
          sort_order = excluded.sort_order
      `,
      args: [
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
      ],
    });
  });

  for (const c of COUPONS) {
    statements.push({
      sql: `
        INSERT OR IGNORE INTO coupons
          (code, description, type, value, min_subtotal, owner_email, owner_user_id, single_use, source, created_at)
        VALUES (?, ?, ?, ?, ?, NULL, NULL, 0, 'promo', ?)
      `,
      args: [c.code, c.description, c.type, c.value, c.minSubtotal ?? 0, now],
    });
  }

  const deliverySeed = await db.execute({
    sql: "SELECT value FROM settings WHERE key = 'delivery_fees_seeded'",
    args: [],
  });
  if (!deliverySeed.rows[0]) {
    for (const entry of DEFAULT_DELIVERY_FEES) {
      statements.push({
        sql: `
          INSERT OR IGNORE INTO delivery_fees
            (neighborhood, normalized_neighborhood, fee, updated_at)
          VALUES (?, ?, ?, ?)
        `,
        args: [
          entry.neighborhood,
          normalizeNeighborhood(entry.neighborhood),
          Number(entry.fee),
          now,
        ],
      });
    }

    statements.push({
      sql: `
        INSERT OR IGNORE INTO settings (key, value)
        VALUES ('default_delivery_fee', ?)
      `,
      args: [String(Number(DEFAULT_DELIVERY_FEE))],
    });

    statements.push({
      sql: `
        INSERT OR IGNORE INTO settings (key, value)
        VALUES ('delivery_fees_seeded', '1')
      `,
      args: [],
    });
  }

  if (statements.length > 0) {
    await db.batch(statements, 'write');
  }

  // Produtos removidos de catalog.js deixam de aparecer no cardápio.
  const catalogIds = PRODUCTS.map((p) => p.id);
  if (catalogIds.length > 0) {
    await db.execute({
      sql: `UPDATE products SET active = 0 WHERE id NOT IN (${catalogIds.map(() => '?').join(', ')})`,
      args: catalogIds,
    });
  }
}

async function migrateLegacyJsonIfNeeded(db) {
  if (!existsSync(LEGACY_JSON_PATH)) return;
  const userCount = Number(
    (await db.execute('SELECT COUNT(*) AS count FROM users')).rows[0].count,
  );
  const orderCount = Number(
    (await db.execute('SELECT COUNT(*) AS count FROM orders')).rows[0].count,
  );
  if (userCount > 0 || orderCount > 0) return;

  try {
    const raw = JSON.parse(readFileSync(LEGACY_JSON_PATH, 'utf8'));
    const users = Array.isArray(raw.users) ? raw.users : [];
    const orders = Array.isArray(raw.orders) ? raw.orders : [];
    const statements = [];

    for (const u of users) {
      if (!u?.id || !u?.email || !u?.passwordHash) continue;
      statements.push({
        sql: `
          INSERT OR IGNORE INTO users (id, name, email, password_hash, phone, created_at)
          VALUES (?, ?, ?, ?, '', ?)
        `,
        args: [
          u.id,
          String(u.name ?? 'Cliente'),
          String(u.email).toLowerCase(),
          u.passwordHash,
          u.createdAt || new Date().toISOString(),
        ],
      });
    }

    for (const o of orders) {
      if (!o?.id) continue;
      const c = o.customer ?? {};
      const d = o.delivery ?? {};
      const p = o.payment ?? {};
      statements.push({
        sql: `
          INSERT OR IGNORE INTO orders (
            id, user_id, customer_name, customer_email, customer_phone,
            delivery_mode, delivery_street, delivery_number, delivery_complement,
            delivery_neighborhood, delivery_city, delivery_zip_code, delivery_reference,
            payment_method, payment_change_for, payment_status,
            coupon_code, subtotal, discount, total, donated_amount, status, created_at
          ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        args: [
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
          'aguardando_pagamento',
          o.couponCode ?? null,
          Number(o.subtotal ?? 0),
          Number(o.discount ?? 0),
          Number(o.total ?? 0),
          Number(o.donatedAmount ?? 0),
          o.status ?? 'recebido',
          o.createdAt || new Date().toISOString(),
        ],
      });

      for (const item of Array.isArray(o.items) ? o.items : []) {
        statements.push({
          sql: `
            INSERT INTO order_items (order_id, product_id, title, unit_price, quantity, line_total)
            VALUES (?, ?, ?, ?, ?, ?)
          `,
          args: [
            o.id,
            item.productId,
            item.title,
            Number(item.unitPrice ?? 0),
            Number(item.quantity ?? 1),
            Number(item.lineTotal ?? 0),
          ],
        });
      }
    }

    if (statements.length > 0) {
      await db.batch(statements, 'write');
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

export function mapDeliveryFeeRow(row) {
  return {
    id: Number(row.id),
    neighborhood: row.neighborhood,
    normalizedNeighborhood: row.normalized_neighborhood,
    fee: Number(row.fee),
    updatedAt: row.updated_at,
  };
}

export async function getDefaultDeliveryFee() {
  const db = await getDb();
  const { rows } = await db.execute({
    sql: "SELECT value FROM settings WHERE key = 'default_delivery_fee'",
    args: [],
  });
  const parsed = rows[0] ? Number(rows[0].value) : Number(DEFAULT_DELIVERY_FEE);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : Number(DEFAULT_DELIVERY_FEE);
}

export async function listDeliveryFees() {
  const db = await getDb();
  const { rows } = await db.execute(
    'SELECT * FROM delivery_fees ORDER BY neighborhood COLLATE NOCASE ASC',
  );
  return rows.map(mapDeliveryFeeRow);
}

export async function getDeliverySettings() {
  const [defaultFee, fees] = await Promise.all([
    getDefaultDeliveryFee(),
    listDeliveryFees(),
  ]);
  return { defaultFee, fees };
}

export async function getDeliveryFeeFromDb(neighborhood, executor = null) {
  const db = executor ?? (await getDb());
  const key = normalizeNeighborhood(neighborhood);
  if (key) {
    const { rows } = await db.execute({
      sql: 'SELECT fee FROM delivery_fees WHERE normalized_neighborhood = ?',
      args: [key],
    });
    if (rows[0]) return Number(rows[0].fee);
  }

  const { rows } = await db.execute({
    sql: "SELECT value FROM settings WHERE key = 'default_delivery_fee'",
    args: [],
  });
  const parsed = rows[0] ? Number(rows[0].value) : Number(DEFAULT_DELIVERY_FEE);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : Number(DEFAULT_DELIVERY_FEE);
}

async function getDeliveryFeeRowById(id) {
  const db = await getDb();
  const { rows } = await db.execute({
    sql: 'SELECT * FROM delivery_fees WHERE id = ?',
    args: [id],
  });
  return rows[0] ? mapDeliveryFeeRow(rows[0]) : null;
}

export async function createDeliveryFee({ neighborhood, fee }) {
  const db = await getDb();
  const cleanNeighborhood = String(neighborhood ?? '').trim().replace(/\s+/g, ' ');
  const normalized = normalizeNeighborhood(cleanNeighborhood);
  if (!normalized) {
    return { error: 'Informe o nome do bairro.', status: 400 };
  }

  const existing = await db.execute({
    sql: 'SELECT id FROM delivery_fees WHERE normalized_neighborhood = ?',
    args: [normalized],
  });
  if (existing.rows[0]) {
    return { error: 'Este bairro já está cadastrado na tabela.', status: 409 };
  }

  const now = new Date().toISOString();
  try {
    const result = await db.execute({
      sql: `INSERT INTO delivery_fees (neighborhood, normalized_neighborhood, fee, updated_at)
            VALUES (?, ?, ?, ?)`,
      args: [cleanNeighborhood, normalized, Number(fee), now],
    });
    const created = await getDeliveryFeeRowById(Number(result.lastInsertRowid));
    return { fee: created };
  } catch (err) {
    if (String(err?.message ?? '').includes('UNIQUE')) {
      return { error: 'Este bairro já está cadastrado na tabela.', status: 409 };
    }
    throw err;
  }
}

export async function updateDeliveryFee(id, { neighborhood, fee }) {
  const db = await getDb();
  const existing = await getDeliveryFeeRowById(id);
  if (!existing) {
    return { error: 'Bairro não encontrado na tabela.', status: 404 };
  }

  const cleanNeighborhood = String(neighborhood ?? '').trim().replace(/\s+/g, ' ');
  const normalized = normalizeNeighborhood(cleanNeighborhood);
  if (!normalized) {
    return { error: 'Informe o nome do bairro.', status: 400 };
  }

  const duplicate = await db.execute({
    sql: 'SELECT id FROM delivery_fees WHERE normalized_neighborhood = ? AND id != ?',
    args: [normalized, id],
  });
  if (duplicate.rows[0]) {
    return { error: 'Já existe outro bairro com este nome na tabela.', status: 409 };
  }

  const now = new Date().toISOString();
  try {
    await db.execute({
      sql: `UPDATE delivery_fees
            SET neighborhood = ?, normalized_neighborhood = ?, fee = ?, updated_at = ?
            WHERE id = ?`,
      args: [cleanNeighborhood, normalized, Number(fee), now, id],
    });
    return { fee: await getDeliveryFeeRowById(id) };
  } catch (err) {
    if (String(err?.message ?? '').includes('UNIQUE')) {
      return { error: 'Já existe outro bairro com este nome na tabela.', status: 409 };
    }
    throw err;
  }
}

export async function deleteDeliveryFee(id) {
  const db = await getDb();
  const result = await db.execute({
    sql: 'DELETE FROM delivery_fees WHERE id = ?',
    args: [id],
  });
  if (Number(result.rowsAffected ?? 0) === 0) {
    return { error: 'Bairro não encontrado na tabela.', status: 404 };
  }
  return { deleted: true };
}

export async function updateDefaultDeliveryFee(fee) {
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO settings (key, value)
          VALUES ('default_delivery_fee', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    args: [String(Number(fee))],
  });
  return Number(fee);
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

export async function listProducts() {
  const db = await getDb();
  const { rows } = await db.execute(
    'SELECT * FROM products WHERE active = 1 ORDER BY sort_order ASC, title ASC',
  );
  return rows.map(mapProductRow);
}

export async function getProductById(id) {
  const db = await getDb();
  const { rows } = await db.execute({
    sql: 'SELECT * FROM products WHERE id = ? AND active = 1',
    args: [id],
  });
  return rows[0] ? mapProductRow(rows[0]) : null;
}

export async function listPublicCoupons() {
  const db = await getDb();
  const { rows } = await db.execute(
    `SELECT * FROM coupons
     WHERE owner_email IS NULL AND owner_user_id IS NULL
     ORDER BY min_subtotal ASC, code ASC`,
  );
  return rows.map(mapCouponRow);
}

export async function listUserCoupons({ userId = null, email = null }) {
  const db = await getDb();
  const cleanEmail = email ? String(email).trim().toLowerCase() : null;
  if (!userId && !cleanEmail) return [];

  const { rows } = await db.execute({
    sql: `SELECT * FROM coupons
          WHERE ((? IS NOT NULL AND owner_user_id = ?) OR (? IS NOT NULL AND LOWER(owner_email) = ?))
          ORDER BY used_at IS NOT NULL ASC, created_at DESC`,
    args: [userId, userId, cleanEmail, cleanEmail],
  });

  return rows.map(mapCouponRow);
}

async function evaluateCoupon(executor, rawCode, subtotal, { userId = null, email = null } = {}) {
  const code = String(rawCode ?? '').trim().toUpperCase();
  if (!code) {
    return { valid: false, message: 'Digite um código de cupom.' };
  }

  const { rows } = await executor.execute({
    sql: 'SELECT * FROM coupons WHERE UPPER(code) = ?',
    args: [code],
  });
  const row = rows[0];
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

export async function evaluateCouponFromDb(rawCode, subtotal, options = {}) {
  const db = await getDb();
  return evaluateCoupon(db, rawCode, subtotal, options);
}

async function generateUniqueRewardCode(executor) {
  for (let i = 0; i < 10; i++) {
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    const candidate = `VOLTE20-${suffix}`;
    const { rows } = await executor.execute({
      sql: 'SELECT 1 FROM coupons WHERE code = ?',
      args: [candidate],
    });
    if (rows.length === 0) return candidate;
  }
  return `VOLTE20-${randomUUID().slice(0, 6).toUpperCase()}`;
}

async function buildOrderObjectWith(executor, row, includeQr = false) {
  const { rows: itemRows } = await executor.execute({
    sql: 'SELECT product_id, title, unit_price, quantity, line_total FROM order_items WHERE order_id = ? ORDER BY id ASC',
    args: [row.id],
  });
  const items = itemRows.map((item) => ({
    productId: item.product_id,
    title: item.title,
    unitPrice: Number(item.unit_price),
    quantity: Number(item.quantity),
    lineTotal: Number(item.line_total),
  }));

  let pix = null;
  if (row.payment_method === 'pix' && row.pix_code) {
    pix = {
      key: getPixKey(),
      txid: row.pix_txid || row.id.replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
      amount: Number(row.total),
      code: row.pix_code,
      qrSvg: includeQr ? generateQrSvg(row.pix_code) : undefined,
    };
  }

  let rewardCoupon = null;
  if (row.reward_coupon_code) {
    const { rows: rewardRows } = await executor.execute({
      sql: 'SELECT * FROM coupons WHERE code = ?',
      args: [row.reward_coupon_code],
    });
    if (rewardRows[0]) rewardCoupon = mapCouponRow(rewardRows[0]);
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
      checkoutUrl: row.checkout_url ?? null,
      mpPaymentId: row.mp_payment_id ?? null,
    },
    pix,
    couponCode: row.coupon_code ?? null,
    rewardCoupon,
    subtotal: Number(row.subtotal),
    discount: Number(row.discount),
    deliveryFee: Number(row.delivery_fee ?? 0),
    total: Number(row.total),
    donatedAmount: Number(row.donated_amount),
    status: row.status,
    createdAt: row.created_at,
  };
}

export async function buildOrderObject(row, includeQr = false) {
  const db = await getDb();
  return buildOrderObjectWith(db, row, includeQr);
}

export async function createOrderInDb({ items, couponCode, customer, delivery, payment, userId = null }) {
  const db = await getDb();
  const cleanEmail = customer.email.trim().toLowerCase();
  const now = new Date().toISOString();
  const tx = await db.transaction('write');

  try {
    // Resolve linked user account if buyer isn't logged in but email already exists
    let resolvedUserId = userId;
    if (!resolvedUserId) {
      const { rows } = await tx.execute({
        sql: 'SELECT id FROM users WHERE LOWER(email) = ?',
        args: [cleanEmail],
      });
      if (rows[0]) resolvedUserId = rows[0].id;
    }

    // Validate items & stock against the database
    const orderItems = [];
    for (const rawItem of items) {
      const { rows } = await tx.execute({
        sql: 'SELECT * FROM products WHERE id = ? AND active = 1',
        args: [rawItem.productId],
      });
      const productRow = rows[0];
      const quantity = Number(rawItem.quantity);
      if (!productRow || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        await tx.rollback();
        return { error: 'Item inválido na sacola.', status: 400 };
      }
      if (Number(productRow.stock) < quantity) {
        await tx.rollback();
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
      const check = await evaluateCoupon(tx, couponCode, subtotal, {
        userId: resolvedUserId,
        email: cleanEmail,
      });
      if (!check.valid) {
        await tx.rollback();
        return { error: check.message, status: 400 };
      }
      discount = check.discount;
      appliedCoupon = check.coupon;
    }

    const goodsTotal = Number(Math.max(0, subtotal - discount).toFixed(2));
    const deliveryFee =
      delivery.mode === 'entrega'
        ? await getDeliveryFeeFromDb(delivery.neighborhood, tx)
        : 0;
    const total = Number((goodsTotal + deliveryFee).toFixed(2));
    const donatedAmount = Number((goodsTotal * DONATION_RATE).toFixed(2));

    if (
      payment.method === 'dinheiro' &&
      payment.changeFor !== null &&
      payment.changeFor < total
    ) {
      await tx.rollback();
      return {
        error: 'O valor para troco deve ser maior ou igual ao total do pedido.',
        status: 400,
      };
    }

    // Check if this is the buyer's FIRST purchase (no prior orders AND no prior first-purchase reward coupon)
    const priorOrders = Number(
      (
        await tx.execute({
          sql: `SELECT COUNT(*) AS count FROM orders
                WHERE LOWER(customer_email) = ?
                   OR (? IS NOT NULL AND user_id = ?)`,
          args: [cleanEmail, resolvedUserId, resolvedUserId],
        })
      ).rows[0].count,
    );

    const { rows: priorRewardRows } = await tx.execute({
      sql: `SELECT 1 FROM coupons
            WHERE source = 'primeira_compra'
              AND (LOWER(owner_email) = ? OR (? IS NOT NULL AND owner_user_id = ?))`,
      args: [cleanEmail, resolvedUserId, resolvedUserId],
    });
    const priorReward = priorRewardRows[0];

    const isFirstPurchase = priorOrders === 0 && !priorReward;

    if (payment.method === 'pix' && !getPixKey()) {
      await tx.rollback();
      return { error: 'Pagamento Pix indisponível no momento.', status: 503 };
    }

    const orderId = `CC-${randomUUID().slice(0, 8).toUpperCase()}`;
    const txid = orderId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const pixData =
      payment.method === 'pix'
        ? generatePixPayload({ amount: total, txid })
        : null;
    const paymentStatus = 'aguardando_pagamento';

    let rewardCouponCode = null;
    if (isFirstPurchase) {
      rewardCouponCode = await generateUniqueRewardCode(tx);
      await tx.execute({
        sql: `INSERT INTO coupons
                (code, description, type, value, min_subtotal, owner_email, owner_user_id, single_use, source, created_at)
              VALUES (?, ?, 'percent', 20, 0, ?, ?, 1, 'primeira_compra', ?)`,
        args: [
          rewardCouponCode,
          '20% de desconto — recompensa pela sua primeira compra!',
          cleanEmail,
          resolvedUserId,
          now,
        ],
      });
    }

    await tx.execute({
      sql: `INSERT INTO orders (
              id, user_id, customer_name, customer_email, customer_phone,
              delivery_mode, delivery_street, delivery_number, delivery_complement,
              delivery_neighborhood, delivery_city, delivery_zip_code, delivery_reference,
              payment_method, payment_change_for, payment_status, pix_code, pix_txid,
              coupon_code, subtotal, discount, delivery_fee, total, donated_amount, status, reward_coupon_code, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recebido', ?, ?)`,
      args: [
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
        deliveryFee,
        total,
        donatedAmount,
        rewardCouponCode,
        now,
      ],
    });

    for (const item of orderItems) {
      await tx.execute({
        sql: `INSERT INTO order_items (order_id, product_id, title, unit_price, quantity, line_total)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [orderId, item.productId, item.title, item.unitPrice, item.quantity, item.lineTotal],
      });
      await tx.execute({
        sql: 'UPDATE products SET stock = stock - ? WHERE id = ?',
        args: [item.quantity, item.productId],
      });
    }

    if (appliedCoupon?.singleUse) {
      await tx.execute({
        sql: 'UPDATE coupons SET used_at = ?, used_order_id = ? WHERE code = ?',
        args: [now, orderId, appliedCoupon.code],
      });
    }

    // Save address automatically for logged-in users when delivering
    if (resolvedUserId && delivery.mode === 'entrega' && delivery.street && delivery.number) {
      const { rows: addressRows } = await tx.execute({
        sql: `SELECT id FROM addresses
              WHERE user_id = ? AND zip_code = ? AND LOWER(street) = LOWER(?) AND number = ?`,
        args: [resolvedUserId, delivery.zipCode, delivery.street, delivery.number],
      });
      if (!addressRows[0]) {
        await tx.execute({
          sql: `INSERT INTO addresses
                  (id, user_id, label, zip_code, street, number, complement, neighborhood, city, reference, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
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
          ],
        });
      }
      if (customer.phone) {
        await tx.execute({
          sql: 'UPDATE users SET phone = ? WHERE id = ?',
          args: [customer.phone, resolvedUserId],
        });
      }
    }

    const { rows: createdRows } = await tx.execute({
      sql: 'SELECT * FROM orders WHERE id = ?',
      args: [orderId],
    });
    const order = await buildOrderObjectWith(tx, createdRows[0], true);
    await tx.commit();
    return { order, status: 201 };
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // Ignora rollback redundante
    }
    throw err;
  } finally {
    tx.close();
  }
}

export async function updateOrderCheckoutInfo(orderId, { preferenceId, checkoutUrl }) {
  const db = await getDb();
  await db.execute({
    sql: 'UPDATE orders SET mp_preference_id = ?, checkout_url = ? WHERE id = ?',
    args: [preferenceId ?? null, checkoutUrl ?? null, orderId],
  });
  return buildOrderObject(await getOrderRow(orderId), true);
}

export async function getOrderRow(orderId) {
  const db = await getDb();
  const { rows } = await db.execute({
    sql: 'SELECT * FROM orders WHERE id = ?',
    args: [orderId],
  });
  return rows[0] ?? null;
}

export async function markOrderPaidByMercadoPago(orderId, paymentId) {
  const db = await getDb();
  await db.execute({
    sql: `UPDATE orders
          SET payment_status = 'pago', status = 'confirmado', mp_payment_id = ?
          WHERE id = ?`,
    args: [String(paymentId), orderId],
  });
  return getOrderRow(orderId);
}

export async function markOrderPixPaymentInformed(orderId) {
  const db = await getDb();
  await db.execute({
    sql: `UPDATE orders
          SET payment_status = 'pagamento_informado'
          WHERE id = ? AND payment_method = 'pix' AND payment_status = 'aguardando_pagamento'`,
    args: [orderId],
  });
  return getOrderRow(orderId);
}

export async function cancelUnpaidOrderInDb(orderId) {
  const db = await getDb();
  const tx = await db.transaction('write');
  try {
    const { rows: orderRows } = await tx.execute({
      sql: "SELECT * FROM orders WHERE id = ? AND payment_status != 'pago'",
      args: [orderId],
    });
    const order = orderRows[0];
    if (!order) {
      await tx.rollback();
      return false;
    }

    const { rows: items } = await tx.execute({
      sql: 'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
      args: [orderId],
    });
    for (const item of items) {
      await tx.execute({
        sql: 'UPDATE products SET stock = stock + ? WHERE id = ?',
        args: [Number(item.quantity), item.product_id],
      });
    }

    await tx.execute({
      sql: 'UPDATE coupons SET used_at = NULL, used_order_id = NULL WHERE used_order_id = ?',
      args: [orderId],
    });

    if (order.reward_coupon_code) {
      await tx.execute({
        sql: "DELETE FROM coupons WHERE code = ? AND source = 'primeira_compra'",
        args: [order.reward_coupon_code],
      });
    }

    await tx.execute({
      sql: 'DELETE FROM order_items WHERE order_id = ?',
      args: [orderId],
    });
    await tx.execute({
      sql: 'DELETE FROM orders WHERE id = ?',
      args: [orderId],
    });
    await tx.commit();
    return true;
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // Ignora rollback redundante
    }
    throw err;
  } finally {
    tx.close();
  }
}

export async function getDatabaseStats() {
  const db = await getDb();
  const [products, users, orders, coupons] = await Promise.all([
    db.execute('SELECT COUNT(*) AS count FROM products WHERE active = 1'),
    db.execute('SELECT COUNT(*) AS count FROM users'),
    db.execute('SELECT COUNT(*) AS count FROM orders'),
    db.execute('SELECT COUNT(*) AS count FROM coupons'),
  ]);
  return {
    products: Number(products.rows[0].count),
    users: Number(users.rows[0].count),
    orders: Number(orders.rows[0].count),
    coupons: Number(coupons.rows[0].count),
  };
}
