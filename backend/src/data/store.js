import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, '../../data/db.json');

const EMPTY_DB = { users: [], orders: [] };

function ensureDb() {
  const dir = dirname(DB_PATH);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  if (!existsSync(DB_PATH)) {
    writeFileSync(DB_PATH, JSON.stringify(EMPTY_DB, null, 2), 'utf8');
  }
}

export function readDb() {
  ensureDb();
  try {
    const parsed = JSON.parse(readFileSync(DB_PATH, 'utf8'));
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    };
  } catch {
    return { users: [], orders: [] };
  }
}

export function writeDb(data) {
  ensureDb();
  writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
}
