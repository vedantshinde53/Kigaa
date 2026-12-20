import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { openSqliteDatabase } from './sqlite-adapter.js';
import { seedMenu, GLOBAL_ICECREAM_NOTE } from './seed.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const configuredDbPath = process.env.DB_PATH || './data/kiga_pos.db';
export const DB_PATH = path.isAbsolute(configuredDbPath)
  ? configuredDbPath
  : path.resolve(ROOT_DIR, configuredDbPath);

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = openSqliteDatabase(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS menu_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      note TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      price REAL NOT NULL,
      is_veg INTEGER DEFAULT 1,
      is_addon INTEGER DEFAULT 0,
      in_stock INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES menu_categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      section TEXT NOT NULL CHECK (section IN ('indoor', 'outdoor')),
      table_number INTEGER,
      table_label TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('staff', 'qr')),
      status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('pending_qr', 'open', 'bill_printed', 'paid', 'cancelled')),
      subtotal REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      payment_mode TEXT CHECK (payment_mode IN ('Cash', 'UPI', 'Card') OR payment_mode IS NULL),
      customer_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      menu_item_id INTEGER,
      item_name TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      note TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'staff' CHECK (source IN ('staff', 'qr')),
      kot_printed INTEGER NOT NULL DEFAULT 0,
      kot_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS kot_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kot_number INTEGER NOT NULL,
      order_id INTEGER NOT NULL,
      table_label TEXT NOT NULL,
      items_json TEXT NOT NULL,
      printed_via TEXT DEFAULT 'preview',
      print_status TEXT DEFAULT 'ok',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_number TEXT NOT NULL UNIQUE,
      order_id INTEGER NOT NULL,
      table_label TEXT NOT NULL,
      section TEXT NOT NULL,
      source TEXT NOT NULL,
      subtotal REAL NOT NULL,
      total REAL NOT NULL,
      payment_mode TEXT,
      items_json TEXT NOT NULL,
      printed_via TEXT DEFAULT 'preview',
      print_status TEXT DEFAULT 'ok',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_table ON orders(section, table_number, status);
    CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_bills_created ON bills(created_at);
  `);

  const defaultSettings = {
    cafe_name: 'Kiga Ice-cream',
    cafe_tagline: 'Fresh Scoops, Thick Shakes & Café Bites',
    cafe_address: '',
    cafe_phone: '',
    cafe_gstin: '',
    cafe_footer: 'Thank you for visiting Kiga Ice-cream!',
    global_icecream_note: GLOBAL_ICECREAM_NOTE,
    public_base_url: process.env.PUBLIC_BASE_URL || 'http://localhost:3001',
    printer_mode: process.env.PRINTER_MODE || 'usb',
    printer_windows_name: process.env.PRINTER_WINDOWS_NAME || 'Retsol RTP-82UE',
    printer_lan_ip: process.env.PRINTER_LAN_IP || '192.168.1.100',
    printer_lan_port: process.env.PRINTER_LAN_PORT || '9100',
    printer_width: process.env.PRINTER_WIDTH || '48',
    printer_auto_cut: 'true',
    sound_enabled: 'true',
    retention_days: '40',
    last_cleanup_at: '',
    last_cleanup_summary: 'Pending initial check',
    next_kot_number: '1',
    next_bill_seq: '1',
    next_order_seq: '1',
  };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(defaultSettings)) {
      insertSetting.run(key, String(value));
    }
  });
  tx();

  // Seed categories & menu items on first run
  const seedResult = seedMenu(db);
  if (!seedResult.skipped) {
    console.log(
      `[DB] Seeded ${seedResult.categories} menu categories and ${seedResult.items} items.`
    );
  }

  // Idempotent migration: merge Nuts Added, Divine Chocolate, and Classic & Natural into "ALL ICE CREAM"
  const legacyIceCreamNames = [
    'NUTS ADDED ICE CREAM (100 ML)',
    'DIVINE CHOCOLATE ICE CREAM (100 ML)',
    'CLASSIC & NATURAL ICE CREAM (100 ML)',
  ];
  const existingLegacy = db
    .prepare(
      `SELECT id, name, sort_order FROM menu_categories WHERE name IN (?, ?, ?) ORDER BY sort_order ASC, id ASC`
    )
    .all(...legacyIceCreamNames);

  if (existingLegacy.length > 0) {
    const mergeTx = db.transaction(() => {
      let target = db
        .prepare(`SELECT id, sort_order FROM menu_categories WHERE name = 'ALL ICE CREAM'`)
        .get();

      if (!target) {
        const minSort = Math.min(...existingLegacy.map((c) => c.sort_order));
        const info = db
          .prepare(`INSERT INTO menu_categories (name, note, sort_order) VALUES ('ALL ICE CREAM', ?, ?)`)
          .run(GLOBAL_ICECREAM_NOTE, minSort);
        target = { id: Number(info.lastInsertRowid), sort_order: minSort };
      }

      let sortIdx = db
        .prepare(`SELECT COALESCE(MAX(sort_order), 0) AS m FROM menu_items WHERE category_id = ?`)
        .get(target.id).m;

      for (const leg of existingLegacy) {
        const items = db
          .prepare(`SELECT id FROM menu_items WHERE category_id = ? ORDER BY sort_order ASC, id ASC`)
          .all(leg.id);
        const moveStmt = db.prepare(`UPDATE menu_items SET category_id = ?, sort_order = ? WHERE id = ?`);
        for (const it of items) {
          sortIdx += 1;
          moveStmt.run(target.id, sortIdx, it.id);
        }
        db.prepare(`DELETE FROM menu_categories WHERE id = ?`).run(leg.id);
      }

      // Renumber category sort_order cleanly
      const allCats = db
        .prepare(`SELECT id FROM menu_categories ORDER BY sort_order ASC, id ASC`)
        .all();
      const updSort = db.prepare(`UPDATE menu_categories SET sort_order = ? WHERE id = ?`);
      allCats.forEach((c, idx) => updSort.run(idx + 1, c.id));
    });
    mergeTx();
    console.log('[DB] Merged 3 ice-cream sections into single "ALL ICE CREAM" category.');
  }
}

export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const obj = {};
  for (const r of rows) {
    obj[r.key] = r.value;
  }
  return obj;
}

export function setSetting(key, value) {
  db.prepare(
    `INSERT INTO settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, String(value ?? ''));
}

export function setSettingsBulk(updates) {
  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(updates)) {
      if (v !== undefined && v !== null) {
        setSetting(k, String(v));
      }
    }
  });
  tx();
}

export function nextSequence(key) {
  const tx = db.transaction(() => {
    const current = parseInt(getSetting(key, '1'), 10) || 1;
    setSetting(key, String(current + 1));
    return current;
  });
  return tx();
}

export function recalculateOrderTotals(orderId) {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(unit_price * quantity), 0) AS subtotal
       FROM order_items WHERE order_id = ?`
    )
    .get(orderId);
  const subtotal = Math.round((row?.subtotal || 0) * 100) / 100;
  const total = subtotal;
  db.prepare(
    `UPDATE orders
     SET subtotal = ?, total = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(subtotal, total, orderId);
  return { subtotal, total };
}

export function getOrderWithItems(orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return null;
  const items = db
    .prepare(
      `SELECT * FROM order_items
       WHERE order_id = ?
       ORDER BY kot_printed ASC, id ASC`
    )
    .all(orderId);
  const kots = db
    .prepare('SELECT * FROM kot_logs WHERE order_id = ? ORDER BY id DESC')
    .all(orderId)
    .map((k) => ({ ...k, items: JSON.parse(k.items_json || '[]') }));
  const bill = db
    .prepare('SELECT * FROM bills WHERE order_id = ? ORDER BY id DESC LIMIT 1')
    .get(orderId);
  return {
    ...order,
    items,
    unsent_count: items.reduce((s, i) => (i.kot_printed === 0 ? s + i.quantity : s), 0),
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    kots,
    bill: bill ? { ...bill, items: JSON.parse(bill.items_json || '[]') } : null,
  };
}

/**
 * Automatic 40-day transactional cleanup + VACUUM.
 * Preserves menu_categories, menu_items, and settings permanently.
 */
export function runCleanup({ retentionDays = 40 } = {}) {
  const cutoff = `-${Math.max(1, parseInt(retentionDays, 10) || 40)} days`;
  let deleted = {
    order_items: 0,
    kot_logs: 0,
    bills: 0,
    orders: 0,
  };

  const tx = db.transaction(() => {
    // Delete child rows whose parent order is older than retention OR whose own timestamp is older
    deleted.order_items = db
      .prepare(
        `DELETE FROM order_items
         WHERE created_at < datetime('now', ?)
            OR order_id IN (SELECT id FROM orders WHERE created_at < datetime('now', ?))`
      )
      .run(cutoff, cutoff).changes;

    deleted.kot_logs = db
      .prepare(
        `DELETE FROM kot_logs
         WHERE created_at < datetime('now', ?)
            OR order_id IN (SELECT id FROM orders WHERE created_at < datetime('now', ?))`
      )
      .run(cutoff, cutoff).changes;

    deleted.bills = db
      .prepare(
        `DELETE FROM bills
         WHERE created_at < datetime('now', ?)
            OR order_id IN (SELECT id FROM orders WHERE created_at < datetime('now', ?))`
      )
      .run(cutoff, cutoff).changes;

    deleted.orders = db
      .prepare(`DELETE FROM orders WHERE created_at < datetime('now', ?)`)
      .run(cutoff).changes;
  });

  tx();

  // Reclaim disk space permanently so expired data vanishes
  try {
    db.exec('VACUUM');
  } catch (err) {
    console.warn('[DB] VACUUM warning:', err.message);
  }

  const nowIso = new Date().toISOString();
  const totalDeleted =
    deleted.orders + deleted.order_items + deleted.kot_logs + deleted.bills;
  const summary = `Cleaned ${totalDeleted} expired row${totalDeleted === 1 ? '' : 's'} (${deleted.orders} orders, ${deleted.order_items} items, ${deleted.kot_logs} KOTs, ${deleted.bills} bills)`;

  setSetting('last_cleanup_at', nowIso);
  setSetting('last_cleanup_summary', summary);

  return {
    cleaned_at: nowIso,
    retention_days: retentionDays,
    deleted,
    total_deleted: totalDeleted,
    summary,
  };
}

export function getDbStats() {
  let fileSizeBytes = 0;
  try {
    if (fs.existsSync(DB_PATH)) {
      fileSizeBytes = fs.statSync(DB_PATH).size;
    }
  } catch {
    fileSizeBytes = 0;
  }
  return {
    path: DB_PATH,
    size_bytes: fileSizeBytes,
    categories_count: db.prepare('SELECT COUNT(*) AS c FROM menu_categories').get().c,
    menu_items_count: db.prepare('SELECT COUNT(*) AS c FROM menu_items').get().c,
    orders_count: db.prepare('SELECT COUNT(*) AS c FROM orders').get().c,
    order_items_count: db.prepare('SELECT COUNT(*) AS c FROM order_items').get().c,
    kot_logs_count: db.prepare('SELECT COUNT(*) AS c FROM kot_logs').get().c,
    bills_count: db.prepare('SELECT COUNT(*) AS c FROM bills').get().c,
    last_cleanup_at: getSetting('last_cleanup_at', ''),
    last_cleanup_summary: getSetting('last_cleanup_summary', ''),
    retention_days: parseInt(getSetting('retention_days', '40'), 10) || 40,
  };
}

initSchema();
