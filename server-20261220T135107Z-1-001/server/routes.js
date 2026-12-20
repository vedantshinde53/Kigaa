import express from 'express';
import QRCode from 'qrcode';
import {
  db,
  getAllSettings,
  getDbStats,
  getOrderWithItems,
  getSetting,
  nextSequence,
  recalculateOrderTotals,
  runCleanup,
  setSettingsBulk,
} from './db.js';
import {
  getRecentPrintJobs,
  printBill,
  printKot,
  printKotAndBill,
  printTestPage,
} from './printer.js';
import {
  checkRateLimit,
  clearFailedAttempts,
  createHistorySessionToken,
  createSessionToken,
  extractBearerToken,
  extractHistoryToken,
  isHistoryPasswordSet,
  isPinEnabled,
  isValidHistorySessionToken,
  isValidSessionToken,
  recordFailedAttempt,
  recordHistoryFailedAttempt,
  requireHistoryAuth,
  requireStaffAuth,
  revokeAllOtherHistorySessions,
  revokeAllOtherSessions,
  revokeHistorySessionToken,
  revokeSessionToken,
  setHistoryPassword,
  setStaffPin,
  validateStrongPassword,
  verifyHistoryPassword,
  verifyPin,
} from './auth.js';

function isLocalOrPrivateUrl(urlStr) {
  if (!urlStr) return true;
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local')
    ) {
      return true;
    }
    // Check IPv4 private ranges
    if (/^10\./.test(host)) return true;
    if (/^192\.168\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
    return false;
  } catch {
    return true;
  }
}

function buildFloorState() {
  const activeOrders = db
    .prepare(
      `SELECT * FROM orders
       WHERE status IN ('pending_qr', 'open', 'bill_printed')
       ORDER BY id ASC`
    )
    .all();

  const itemCountsStmt = db.prepare(
    `SELECT COALESCE(SUM(quantity), 0) AS total_qty,
            COALESCE(SUM(CASE WHEN kot_printed = 0 THEN quantity ELSE 0 END), 0) AS unsent_qty,
            COALESCE(SUM(CASE WHEN source = 'qr' AND kot_printed = 0 THEN quantity ELSE 0 END), 0) AS unsent_qr_qty
     FROM order_items WHERE order_id = ?`
  );

  const enrichedOrders = activeOrders.map((order) => {
    const counts = itemCountsStmt.get(order.id);
    return {
      ...order,
      item_count: counts.total_qty,
      unsent_count: counts.unsent_qty,
      unsent_qr_count: counts.unsent_qr_qty,
    };
  });

  const indoorTables = [];
  for (let t = 1; t <= 7; t += 1) {
    const matching = enrichedOrders.find(
      (o) => o.section === 'indoor' && o.table_number === t
    );
    let tableStatus = 'available';
    if (matching) {
      if (matching.status === 'pending_qr') tableStatus = 'pending_qr';
      else if (matching.status === 'bill_printed') tableStatus = 'bill_printed';
      else tableStatus = 'occupied';
    }
    indoorTables.push({
      table_number: t,
      table_label: `Table ${t}`,
      status: tableStatus,
      order: matching || null,
    });
  }

  const outdoorOrders = enrichedOrders.filter((o) => o.section === 'outdoor');
  const pendingQrCount = enrichedOrders.filter(
    (o) => o.status === 'pending_qr'
  ).length;

  return {
    indoor: indoorTables,
    outdoor: outdoorOrders,
    pending_qr_count: pendingQrCount,
  };
}

function getMenuTree({ inStockOnly = false } = {}) {
  const categories = db
    .prepare('SELECT * FROM menu_categories ORDER BY sort_order ASC, id ASC')
    .all();
  const items = db
    .prepare(
      inStockOnly
        ? 'SELECT * FROM menu_items WHERE in_stock = 1 ORDER BY sort_order ASC, id ASC'
        : 'SELECT * FROM menu_items ORDER BY sort_order ASC, id ASC'
    )
    .all();

  const itemsByCat = new Map();
  for (const item of items) {
    if (!itemsByCat.has(item.category_id)) itemsByCat.set(item.category_id, []);
    itemsByCat.get(item.category_id).push(item);
  }

  return categories.map((cat) => ({
    ...cat,
    items: itemsByCat.get(cat.id) || [],
  }));
}

function generateOrderNumber() {
  const seq = nextSequence('next_order_seq');
  return `ORD-${String(seq).padStart(4, '0')}`;
}

function generateBillNumber() {
  const seq = nextSequence('next_bill_seq');
  const d = new Date();
  const yymm = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}`;
  return `KG${yymm}-${String(seq).padStart(4, '0')}`;
}

function getNextOutdoorNumber() {
  const active = db
    .prepare(
      `SELECT table_number FROM orders
       WHERE section = 'outdoor' AND status IN ('pending_qr', 'open', 'bill_printed')`
    )
    .all();
  const used = new Set(active.map((r) => r.table_number).filter(Boolean));
  let n = 1;
  while (used.has(n)) n += 1;
  return n;
}

export function createApiRouter(io) {
  const router = express.Router();

  const emitFloorUpdate = () => {
    io.to('staff').emit('floor_updated', buildFloorState());
  };

  const emitOrderUpdate = (orderId) => {
    const order = getOrderWithItems(orderId);
    if (order) io.to('staff').emit('order_updated', order);
    emitFloorUpdate();
  };

  const emitMenuUpdate = () => {
    io.emit('menu_updated', { updatedAt: new Date().toISOString() });
  };

  // --- Auth Endpoints (4-Digit Staff PIN Lock) ---
  router.get('/auth/status', (req, res) => {
    const enabled = isPinEnabled();
    const token = extractBearerToken(req);
    const authenticated = !enabled || isValidSessionToken(token);
    res.json({ enabled, authenticated });
  });

  router.post('/auth/login', (req, res) => {
    if (!isPinEnabled()) {
      return res.json({ ok: true, enabled: false, token: '' });
    }
    const clientKey = req.ip || 'unknown';
    const rl = checkRateLimit(clientKey);
    if (rl.blocked) {
      return res.status(429).json({
        error: `Too many wrong attempts. Try again in ${rl.retryAfterSec}s.`,
        retry_after_sec: rl.retryAfterSec,
      });
    }

    const pin = String(req.body?.pin ?? '').trim();
    if (!/^\d{4}$/.test(pin)) {
      return res.status(400).json({ error: 'Enter a valid 4-digit PIN.' });
    }

    if (!verifyPin(pin)) {
      const entry = recordFailedAttempt(clientKey);
      if (entry.lockedUntil && entry.lockedUntil > Date.now()) {
        return res.status(429).json({
          error: 'Too many wrong attempts. Locked for 30 seconds.',
          retry_after_sec: 30,
        });
      }
      const left = Math.max(0, 5 - entry.count);
      return res.status(401).json({
        error: `Incorrect PIN. ${left} attempt${left === 1 ? '' : 's'} remaining.`,
      });
    }

    clearFailedAttempts(clientKey);
    const token = createSessionToken();
    res.json({ ok: true, token });
  });

  router.post('/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    revokeSessionToken(token);
    res.json({ ok: true });
  });

  // Protect all Staff POS & Admin API routes while keeping Customer QR routes public
  router.use((req, res, next) => {
    const p = req.path;
    const m = req.method;
    if (m === 'GET' && p === '/health') return next();
    if (m === 'GET' && p === '/menu') return next();
    if (m === 'POST' && p === '/qr/orders') return next();
    return requireStaffAuth(req, res, next);
  });

  router.patch('/auth/pin', (req, res) => {
    try {
      const { current_pin, new_pin } = req.body || {};
      if (!verifyPin(String(current_pin ?? '').trim())) {
        return res.status(401).json({ error: 'Current PIN is incorrect.' });
      }
      const cleanNew = String(new_pin ?? '').trim();
      if (!/^\d{4}$/.test(cleanNew)) {
        return res.status(400).json({ error: 'New PIN must be exactly 4 digits.' });
      }
      setStaffPin(cleanNew);
      // Keep current session valid, revoke other devices
      revokeAllOtherSessions(req.staffToken);
      res.json({ ok: true, message: '4-digit Staff PIN updated successfully.' });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // --- Health & Stats ---
  router.get('/health', (req, res) => {
    const authed = !isPinEnabled() || isValidSessionToken(extractBearerToken(req));
    res.json({
      ok: true,
      db: authed ? getDbStats() : undefined,
      server_time: new Date().toISOString(),
    });
  });

  // --- Floor & Tables ---
  router.get('/floor', (_req, res) => {
    res.json(buildFloorState());
  });

  // --- Open/Create Indoor or Outdoor Order ---
  router.post('/orders/open', (req, res) => {
    try {
      const { section = 'indoor', table_number, table_label } = req.body || {};

      if (section === 'indoor') {
        const tbl = parseInt(table_number, 10);
        if (!tbl || tbl < 1 || tbl > 7) {
          return res.status(400).json({ error: 'Table number must be between 1 and 7.' });
        }
        const existing = db
          .prepare(
            `SELECT id FROM orders
             WHERE section = 'indoor' AND table_number = ?
               AND status IN ('pending_qr', 'open', 'bill_printed')
             LIMIT 1`
          )
          .get(tbl);
        if (existing) {
          const order = getOrderWithItems(existing.id);
          return res.json(order);
        }

        const orderNumber = generateOrderNumber();
        const info = db
          .prepare(
            `INSERT INTO orders (order_number, section, table_number, table_label, source, status)
             VALUES (?, 'indoor', ?, ?, 'staff', 'open')`
          )
          .run(orderNumber, tbl, `Table ${tbl}`);

        const order = getOrderWithItems(Number(info.lastInsertRowid));
        emitFloorUpdate();
        return res.status(201).json(order);
      }

      // Outdoor manual order (multiple allowed, no QR)
      const num = getNextOutdoorNumber();
      const label = (table_label && String(table_label).trim()) || `Outdoor ${num}`;
      const orderNumber = generateOrderNumber();
      const info = db
        .prepare(
          `INSERT INTO orders (order_number, section, table_number, table_label, source, status)
           VALUES (?, 'outdoor', ?, ?, 'staff', 'open')`
        )
        .run(orderNumber, num, label);

      const order = getOrderWithItems(Number(info.lastInsertRowid));
      emitFloorUpdate();
      return res.status(201).json(order);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Single Order Detail ---
  router.get('/orders/:id', (req, res) => {
    const order = getOrderWithItems(Number(req.params.id));
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    res.json(order);
  });

  // --- Add Item to Active Order (Staff) ---
  router.post('/orders/:id/items', (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      if (!order) return res.status(404).json({ error: 'Order not found.' });
      if (order.status === 'paid' || order.status === 'cancelled') {
        return res.status(400).json({ error: 'Cannot modify a closed order.' });
      }

      const { menu_item_id, item_name, unit_price, quantity = 1, note = '' } = req.body || {};
      const qty = Math.max(1, parseInt(quantity, 10) || 1);
      const cleanNote = String(note || '').trim().slice(0, 120);

      let resolvedName = item_name;
      let resolvedPrice = Number(unit_price);
      let resolvedMenuId = menu_item_id ? Number(menu_item_id) : null;

      if (resolvedMenuId) {
        const mi = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(resolvedMenuId);
        if (!mi) return res.status(404).json({ error: 'Menu item not found.' });
        resolvedName = mi.name;
        resolvedPrice = Number(mi.price);
      }

      if (!resolvedName || Number.isNaN(resolvedPrice)) {
        return res.status(400).json({ error: 'Invalid menu item payload.' });
      }

      // If an identical unsent staff item with the same note exists, merge qty
      const existing = db
        .prepare(
          `SELECT * FROM order_items
           WHERE order_id = ? AND menu_item_id IS ? AND item_name = ? AND note = ? AND kot_printed = 0 AND source = 'staff'
           LIMIT 1`
        )
        .get(orderId, resolvedMenuId, resolvedName, cleanNote);

      if (existing) {
        db.prepare('UPDATE order_items SET quantity = quantity + ? WHERE id = ?').run(
          qty,
          existing.id
        );
      } else {
        db.prepare(
          `INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, note, source, kot_printed)
           VALUES (?, ?, ?, ?, ?, ?, 'staff', 0)`
        ).run(orderId, resolvedMenuId, resolvedName, resolvedPrice, qty, cleanNote);
      }

      // If order was bill_printed and staff adds new items, return status to open until reprinted
      if (order.status === 'bill_printed') {
        db.prepare(`UPDATE orders SET status = 'open', updated_at = datetime('now') WHERE id = ?`).run(
          orderId
        );
      }

      recalculateOrderTotals(orderId);
      emitOrderUpdate(orderId);
      res.json(getOrderWithItems(orderId));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Update Order Item Qty / Note ---
  router.patch('/orders/:id/items/:itemId', (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const itemId = Number(req.params.itemId);
      const item = db
        .prepare('SELECT * FROM order_items WHERE id = ? AND order_id = ?')
        .get(itemId, orderId);
      if (!item) return res.status(404).json({ error: 'Order item not found.' });

      const { quantity, note } = req.body || {};

      if (quantity !== undefined) {
        const q = parseInt(quantity, 10);
        if (Number.isNaN(q) || q <= 0) {
          db.prepare('DELETE FROM order_items WHERE id = ?').run(itemId);
        } else {
          db.prepare('UPDATE order_items SET quantity = ? WHERE id = ?').run(q, itemId);
        }
      }
      if (note !== undefined) {
        db.prepare('UPDATE order_items SET note = ? WHERE id = ?').run(
          String(note || '').trim().slice(0, 120),
          itemId
        );
      }

      recalculateOrderTotals(orderId);
      emitOrderUpdate(orderId);
      res.json(getOrderWithItems(orderId));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Remove Order Item ---
  router.delete('/orders/:id/items/:itemId', (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const itemId = Number(req.params.itemId);
      db.prepare('DELETE FROM order_items WHERE id = ? AND order_id = ?').run(
        itemId,
        orderId
      );
      recalculateOrderTotals(orderId);
      emitOrderUpdate(orderId);
      res.json(getOrderWithItems(orderId));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Accept Pending QR Order ---
  router.post('/orders/:id/accept-qr', (req, res) => {
    const orderId = Number(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.status === 'pending_qr') {
      db.prepare(`UPDATE orders SET status = 'open', updated_at = datetime('now') WHERE id = ?`).run(
        orderId
      );
    }
    emitOrderUpdate(orderId);
    res.json(getOrderWithItems(orderId));
  });

  // --- Cancel / Discard Empty or Unwanted Order ---
  router.delete('/orders/:id', (req, res) => {
    const orderId = Number(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.status === 'paid') {
      return res.status(400).json({ error: 'Cannot delete a paid order.' });
    }
    db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
    emitFloorUpdate();
    res.json({ ok: true });
  });

  // --- Action 1: Print KOT (Silent ESC/POS, NO prices, keeps table open) ---
  router.post('/orders/:id/print-kot', async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const order = getOrderWithItems(orderId);
      if (!order) return res.status(404).json({ error: 'Order not found.' });

      const unsent = order.items.filter((i) => i.kot_printed === 0);
      if (unsent.length === 0) {
        return res.status(400).json({
          error: 'No new unsent items to send to kitchen.',
        });
      }

      const kotNumber = nextSequence('next_kot_number');
      const itemsJson = JSON.stringify(
        unsent.map((i) => ({
          item_name: i.item_name,
          quantity: i.quantity,
          note: i.note || '',
          source: i.source,
        }))
      );

      // Print silently via ESC/POS
      const printResult = await printKot({
        kotNumber,
        tableLabel: order.table_label,
        source: order.source,
        orderNumber: order.order_number,
        items: unsent,
        createdAt: new Date(),
      });

      // Persist KOT log and mark items as sent to kitchen
      const tx = db.transaction(() => {
        const info = db
          .prepare(
            `INSERT INTO kot_logs (kot_number, order_id, table_label, items_json, printed_via, print_status)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(
            kotNumber,
            orderId,
            order.table_label,
            itemsJson,
            printResult.via,
            printResult.status
          );
        const kotId = Number(info.lastInsertRowid);
        const markSent = db.prepare(
          'UPDATE order_items SET kot_printed = 1, kot_id = ? WHERE id = ?'
        );
        for (const item of unsent) {
          markSent.run(kotId, item.id);
        }
        // Moving out of pending_qr to open keeps the table open & running
        if (order.status === 'pending_qr') {
          db.prepare(
            `UPDATE orders SET status = 'open', updated_at = datetime('now') WHERE id = ?`
          ).run(orderId);
        } else {
          db.prepare(`UPDATE orders SET updated_at = datetime('now') WHERE id = ?`).run(
            orderId
          );
        }
      });
      tx();

      emitOrderUpdate(orderId);
      res.json({
        order: getOrderWithItems(orderId),
        kot_number: kotNumber,
        print: printResult,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Action 2: Print Bill (Silent ESC/POS, sets table to bill_printed) ---
  router.post('/orders/:id/print-bill', async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const order = getOrderWithItems(orderId);
      if (!order) return res.status(404).json({ error: 'Order not found.' });
      if (!order.items.length) {
        return res.status(400).json({ error: 'Cannot print a bill for an empty order.' });
      }

      recalculateOrderTotals(orderId);
      const refreshed = getOrderWithItems(orderId);

      // Reuse bill number if already generated for this order, else create new
      const existingBill = db
        .prepare('SELECT * FROM bills WHERE order_id = ? ORDER BY id DESC LIMIT 1')
        .get(orderId);
      const billNumber = existingBill ? existingBill.bill_number : generateBillNumber();

      const printResult = await printBill({
        billNumber,
        tableLabel: refreshed.table_label,
        source: refreshed.source,
        items: refreshed.items,
        subtotal: refreshed.subtotal,
        total: refreshed.total,
        paymentMode: refreshed.payment_mode,
        createdAt: new Date(),
      });

      const itemsJson = JSON.stringify(
        refreshed.items.map((i) => ({
          item_name: i.item_name,
          unit_price: i.unit_price,
          quantity: i.quantity,
          note: i.note || '',
          source: i.source,
        }))
      );

      const tx = db.transaction(() => {
        if (existingBill) {
          db.prepare(
            `UPDATE bills
             SET subtotal = ?, total = ?, items_json = ?, printed_via = ?, print_status = ?, created_at = datetime('now')
             WHERE id = ?`
          ).run(
            refreshed.subtotal,
            refreshed.total,
            itemsJson,
            printResult.via,
            printResult.status,
            existingBill.id
          );
        } else {
          db.prepare(
            `INSERT INTO bills (bill_number, order_id, table_label, section, source, subtotal, total, payment_mode, items_json, printed_via, print_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            billNumber,
            orderId,
            refreshed.table_label,
            refreshed.section,
            refreshed.source,
            refreshed.subtotal,
            refreshed.total,
            refreshed.payment_mode,
            itemsJson,
            printResult.via,
            printResult.status
          );
        }
        db.prepare(
          `UPDATE orders SET status = 'bill_printed', updated_at = datetime('now') WHERE id = ?`
        ).run(orderId);
      });
      tx();

      emitOrderUpdate(orderId);
      res.json({
        order: getOrderWithItems(orderId),
        bill_number: billNumber,
        print: printResult,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Action 3: Print KOT & Bill (1-click: KOT -> cut -> Bill -> cut) ---
  router.post('/orders/:id/print-kot-bill', async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const order = getOrderWithItems(orderId);
      if (!order) return res.status(404).json({ error: 'Order not found.' });
      if (!order.items.length) {
        return res.status(400).json({ error: 'Order has no items to print.' });
      }

      recalculateOrderTotals(orderId);
      const refreshed = getOrderWithItems(orderId);
      const unsent = refreshed.items.filter((i) => i.kot_printed === 0);

      const kotNumber = nextSequence('next_kot_number');
      const existingBill = db
        .prepare('SELECT * FROM bills WHERE order_id = ? ORDER BY id DESC LIMIT 1')
        .get(orderId);
      const billNumber = existingBill ? existingBill.bill_number : generateBillNumber();

      // If all items were already sent, still print a full-order KOT? Better: send unsent items if any, otherwise reprint all items as KOT summary
      const kotItems = unsent.length > 0 ? unsent : refreshed.items;

      const printResult = await printKotAndBill(
        {
          kotNumber,
          tableLabel: refreshed.table_label,
          source: refreshed.source,
          orderNumber: refreshed.order_number,
          items: kotItems,
          createdAt: new Date(),
        },
        {
          billNumber,
          tableLabel: refreshed.table_label,
          source: refreshed.source,
          items: refreshed.items,
          subtotal: refreshed.subtotal,
          total: refreshed.total,
          paymentMode: refreshed.payment_mode,
          createdAt: new Date(),
        }
      );

      const kotItemsJson = JSON.stringify(
        kotItems.map((i) => ({
          item_name: i.item_name,
          quantity: i.quantity,
          note: i.note || '',
          source: i.source,
        }))
      );
      const billItemsJson = JSON.stringify(
        refreshed.items.map((i) => ({
          item_name: i.item_name,
          unit_price: i.unit_price,
          quantity: i.quantity,
          note: i.note || '',
          source: i.source,
        }))
      );

      const tx = db.transaction(() => {
        const kotInfo = db
          .prepare(
            `INSERT INTO kot_logs (kot_number, order_id, table_label, items_json, printed_via, print_status)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(
            kotNumber,
            orderId,
            refreshed.table_label,
            kotItemsJson,
            printResult.via,
            printResult.status
          );
        const kotId = Number(kotInfo.lastInsertRowid);
        const markSent = db.prepare(
          'UPDATE order_items SET kot_printed = 1, kot_id = ? WHERE id = ?'
        );
        for (const item of unsent) {
          markSent.run(kotId, item.id);
        }

        if (existingBill) {
          db.prepare(
            `UPDATE bills
             SET subtotal = ?, total = ?, items_json = ?, printed_via = ?, print_status = ?, created_at = datetime('now')
             WHERE id = ?`
          ).run(
            refreshed.subtotal,
            refreshed.total,
            billItemsJson,
            printResult.via,
            printResult.status,
            existingBill.id
          );
        } else {
          db.prepare(
            `INSERT INTO bills (bill_number, order_id, table_label, section, source, subtotal, total, payment_mode, items_json, printed_via, print_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            billNumber,
            orderId,
            refreshed.table_label,
            refreshed.section,
            refreshed.source,
            refreshed.subtotal,
            refreshed.total,
            refreshed.payment_mode,
            billItemsJson,
            printResult.via,
            printResult.status
          );
        }

        db.prepare(
          `UPDATE orders SET status = 'bill_printed', updated_at = datetime('now') WHERE id = ?`
        ).run(orderId);
      });
      tx();

      emitOrderUpdate(orderId);
      res.json({
        order: getOrderWithItems(orderId),
        kot_number: kotNumber,
        bill_number: billNumber,
        print: printResult,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Action 4: Mark Paid & Immediately Reset Table to Available ---
  router.post('/orders/:id/pay', (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const { payment_mode = 'Cash' } = req.body || {};
      const validModes = ['Cash', 'UPI', 'Card'];
      const mode = validModes.includes(payment_mode) ? payment_mode : 'Cash';

      const order = getOrderWithItems(orderId);
      if (!order) return res.status(404).json({ error: 'Order not found.' });
      if (!order.items.length) {
        return res.status(400).json({ error: 'Cannot settle an empty order.' });
      }

      recalculateOrderTotals(orderId);
      const refreshed = getOrderWithItems(orderId);

      const existingBill = db
        .prepare('SELECT * FROM bills WHERE order_id = ? ORDER BY id DESC LIMIT 1')
        .get(orderId);
      const billNumber = existingBill ? existingBill.bill_number : generateBillNumber();
      const itemsJson = JSON.stringify(
        refreshed.items.map((i) => ({
          item_name: i.item_name,
          unit_price: i.unit_price,
          quantity: i.quantity,
          note: i.note || '',
          source: i.source,
        }))
      );

      const tx = db.transaction(() => {
        if (existingBill) {
          db.prepare(
            `UPDATE bills
             SET subtotal = ?, total = ?, payment_mode = ?, items_json = ?
             WHERE id = ?`
          ).run(refreshed.subtotal, refreshed.total, mode, itemsJson, existingBill.id);
        } else {
          db.prepare(
            `INSERT INTO bills (bill_number, order_id, table_label, section, source, subtotal, total, payment_mode, items_json, printed_via, print_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'settled', 'ok')`
          ).run(
            billNumber,
            orderId,
            refreshed.table_label,
            refreshed.section,
            refreshed.source,
            refreshed.subtotal,
            refreshed.total,
            mode,
            itemsJson
          );
        }
        db.prepare(
          `UPDATE orders
           SET status = 'paid', payment_mode = ?, paid_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ?`
        ).run(mode, orderId);
      });
      tx();

      const closed = getOrderWithItems(orderId);
      io.to('staff').emit('order_paid', { order_id: orderId, table_label: closed.table_label, bill_number: billNumber });
      emitFloorUpdate();

      res.json({
        ok: true,
        order: closed,
        bill_number: billNumber,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Customer QR Self-Ordering (Tables 1-7 only) ---
  router.post('/qr/orders', (req, res) => {
    try {
      const { table_number, items, customer_note = '' } = req.body || {};
      const tbl = parseInt(table_number, 10);
      if (!tbl || tbl < 1 || tbl > 7) {
        return res.status(400).json({
          error: 'Invalid table number. QR ordering is available for Table 1 to Table 7.',
        });
      }
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Please add at least one item to your order.' });
      }

      const menuLookup = db.prepare(
        'SELECT * FROM menu_items WHERE id = ? AND in_stock = 1'
      );

      const validatedItems = [];
      for (const reqItem of items) {
        const mi = menuLookup.get(Number(reqItem.menu_item_id));
        if (!mi) {
          return res.status(400).json({
            error: `Item "${reqItem.name || reqItem.menu_item_id}" is currently out of stock or unavailable.`,
          });
        }
        const qty = Math.max(1, Math.min(50, parseInt(reqItem.quantity, 10) || 1));
        validatedItems.push({
          menu_item_id: mi.id,
          item_name: mi.name,
          unit_price: Number(mi.price),
          quantity: qty,
          note: String(reqItem.note || '').trim().slice(0, 120),
        });
      }

      let orderId;
      let isAppend = false;

      const tx = db.transaction(() => {
        const existing = db
          .prepare(
            `SELECT * FROM orders
             WHERE section = 'indoor' AND table_number = ?
               AND status IN ('pending_qr', 'open', 'bill_printed')
             LIMIT 1`
          )
          .get(tbl);

        if (existing) {
          orderId = existing.id;
          isAppend = true;
          db.prepare(
            `UPDATE orders
             SET status = 'pending_qr',
                 customer_note = CASE WHEN ? != '' THEN ? ELSE customer_note END,
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(String(customer_note).trim(), String(customer_note).trim(), orderId);
        } else {
          const orderNumber = generateOrderNumber();
          const info = db
            .prepare(
              `INSERT INTO orders (order_number, section, table_number, table_label, source, status, customer_note)
               VALUES (?, 'indoor', ?, ?, 'qr', 'pending_qr', ?)`
            )
            .run(orderNumber, tbl, `Table ${tbl}`, String(customer_note).trim());
          orderId = Number(info.lastInsertRowid);
        }

        const insertItem = db.prepare(
          `INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, note, source, kot_printed)
           VALUES (?, ?, ?, ?, ?, ?, 'qr', 0)`
        );
        for (const vi of validatedItems) {
          insertItem.run(
            orderId,
            vi.menu_item_id,
            vi.item_name,
            vi.unit_price,
            vi.quantity,
            vi.note
          );
        }
      });

      tx();
      recalculateOrderTotals(orderId);
      const order = getOrderWithItems(orderId);

      // Push instant real-time alert to Staff POS
      io.to('staff').emit('qr_order_received', {
        order,
        is_append: isAppend,
        new_items: validatedItems,
        new_item_count: validatedItems.reduce((s, i) => s + i.quantity, 0),
        timestamp: new Date().toISOString(),
      });
      emitOrderUpdate(orderId);

      res.status(201).json({
        ok: true,
        order_number: order.order_number,
        table_number: tbl,
        table_label: order.table_label,
        total: order.total,
        added_total: validatedItems.reduce((s, i) => s + i.unit_price * i.quantity, 0),
        added_items: validatedItems,
        is_append: isAppend,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Live QR Orders Feed ---
  router.get('/live-qr', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT DISTINCT o.id FROM orders o
         LEFT JOIN order_items oi ON oi.order_id = o.id
         WHERE o.status IN ('pending_qr', 'open', 'bill_printed')
           AND (o.source = 'qr' OR oi.source = 'qr')
         ORDER BY CASE WHEN o.status = 'pending_qr' THEN 0 ELSE 1 END, o.updated_at DESC`
      )
      .all();
    const orders = rows.map((r) => getOrderWithItems(r.id)).filter(Boolean);
    res.json(orders);
  });

  // --- Menu Routes ---
  router.get('/menu', (req, res) => {
    const inStockOnly = req.query.inStockOnly === 'true';
    res.json({
      categories: getMenuTree({ inStockOnly }),
      global_icecream_note: getSetting(
        'global_icecream_note',
        'Any Single or Double Scoop Contains 100 ml of Ice Cream. We proudly serve ice cream, not frozen desserts.'
      ),
      cafe_name: getSetting('cafe_name', 'Kiga Ice-cream'),
    });
  });

  router.post('/menu/categories', (req, res) => {
    try {
      const { name, note = '' } = req.body || {};
      const cleanName = String(name || '').trim().toUpperCase();
      if (!cleanName) {
        return res.status(400).json({ error: 'Category name is required.' });
      }
      const maxOrder = db
        .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM menu_categories')
        .get().m;
      const info = db
        .prepare('INSERT INTO menu_categories (name, note, sort_order) VALUES (?, ?, ?)')
        .run(cleanName, String(note || '').trim(), maxOrder + 1);
      const created = db
        .prepare('SELECT * FROM menu_categories WHERE id = ?')
        .get(Number(info.lastInsertRowid));
      emitMenuUpdate();
      res.status(201).json(created);
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        return res.status(409).json({ error: 'A category with that name already exists.' });
      }
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/menu/items', (req, res) => {
    try {
      const {
        category_id,
        new_category_name,
        name,
        price,
        description = '',
        is_veg = 1,
        is_addon = 0,
        in_stock = 1,
      } = req.body || {};

      const cleanName = String(name || '').trim();
      const numPrice = Number(price);
      if (!cleanName) return res.status(400).json({ error: 'Item name is required.' });
      if (Number.isNaN(numPrice) || numPrice < 0) {
        return res.status(400).json({ error: 'Enter a valid price in ₹.' });
      }

      let catId = Number(category_id);
      if (!catId && new_category_name) {
        const cleanCat = String(new_category_name).trim().toUpperCase();
        const existingCat = db
          .prepare('SELECT id FROM menu_categories WHERE UPPER(name) = ?')
          .get(cleanCat);
        if (existingCat) {
          catId = existingCat.id;
        } else {
          const maxOrder = db
            .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM menu_categories')
            .get().m;
          const catInfo = db
            .prepare('INSERT INTO menu_categories (name, note, sort_order) VALUES (?, ?, ?)')
            .run(cleanCat, '', maxOrder + 1);
          catId = Number(catInfo.lastInsertRowid);
        }
      }

      if (!catId) {
        return res.status(400).json({ error: 'Please select or create a category.' });
      }

      const maxSort = db
        .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM menu_items WHERE category_id = ?')
        .get(catId).m;

      const info = db
        .prepare(
          `INSERT INTO menu_items (category_id, name, description, price, is_veg, is_addon, in_stock, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          catId,
          cleanName,
          String(description || '').trim(),
          numPrice,
          is_veg ? 1 : 0,
          is_addon ? 1 : 0,
          in_stock ? 1 : 0,
          maxSort + 1
        );

      const created = db
        .prepare('SELECT * FROM menu_items WHERE id = ?')
        .get(Number(info.lastInsertRowid));
      emitMenuUpdate();
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/menu/items/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
      if (!existing) return res.status(404).json({ error: 'Menu item not found.' });

      const { name, category_id, price, description, is_veg, is_addon, in_stock } = req.body || {};
      const nextName = name !== undefined ? String(name).trim() : existing.name;
      const nextCat = category_id !== undefined ? Number(category_id) : existing.category_id;
      const nextPrice = price !== undefined ? Number(price) : existing.price;
      const nextDesc =
        description !== undefined ? String(description).trim() : existing.description;
      const nextVeg = is_veg !== undefined ? (is_veg ? 1 : 0) : existing.is_veg;
      const nextAddon = is_addon !== undefined ? (is_addon ? 1 : 0) : existing.is_addon;
      const nextStock = in_stock !== undefined ? (in_stock ? 1 : 0) : existing.in_stock;

      if (!nextName) return res.status(400).json({ error: 'Item name cannot be empty.' });
      if (Number.isNaN(nextPrice) || nextPrice < 0) {
        return res.status(400).json({ error: 'Price must be a valid non-negative number.' });
      }

      db.prepare(
        `UPDATE menu_items
         SET category_id = ?, name = ?, description = ?, price = ?, is_veg = ?, is_addon = ?, in_stock = ?
         WHERE id = ?`
      ).run(nextCat, nextName, nextDesc, nextPrice, nextVeg, nextAddon, nextStock, id);

      const updated = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
      emitMenuUpdate();
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/menu/items/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Menu item not found.' });
    db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
    emitMenuUpdate();
    res.json({ ok: true, id });
  });

  // --- QR Code Generation for Tables 1-7 ---
  router.get('/qr/codes', async (_req, res) => {
    try {
      const baseUrl = String(getSetting('public_base_url', 'http://localhost:3001')).replace(
        /\/+$/,
        ''
      );
      const isLocalWarning = isLocalOrPrivateUrl(baseUrl);
      const cards = [];
      for (let t = 1; t <= 7; t += 1) {
        const url = `${baseUrl}/order/${t}`;
        const dataUrl = await QRCode.toDataURL(url, {
          width: 480,
          margin: 2,
          color: { dark: '#1E293B', light: '#FFFFFF' },
          errorCorrectionLevel: 'M',
        });
        cards.push({
          table_number: t,
          table_label: `Table ${t}`,
          url,
          qr_data_url: dataUrl,
        });
      }
      res.json({
        public_base_url: baseUrl,
        is_local_warning: isLocalWarning,
        cafe_name: getSetting('cafe_name', 'Kiga Ice-cream'),
        cards,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- Order History Strong Password Auth ---
  router.get('/history/auth/status', (req, res) => {
    const isSet = isHistoryPasswordSet();
    const token = extractHistoryToken(req);
    const unlocked = isSet && isValidHistorySessionToken(token);
    res.json({ is_set: isSet, unlocked });
  });

  router.post('/history/auth/setup', (req, res) => {
    try {
      if (isHistoryPasswordSet()) {
        return res.status(409).json({
          error: 'Order History password is already set. Use Change Password in Settings.',
        });
      }
      const password = String(req.body?.password ?? '');
      const check = validateStrongPassword(password);
      if (!check.valid) {
        return res.status(400).json({ error: check.error });
      }
      setHistoryPassword(password);
      const token = createHistorySessionToken();
      res.status(201).json({
        ok: true,
        token,
        message: 'Strong Order History password created and sales records unlocked.',
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/history/auth/unlock', (req, res) => {
    if (!isHistoryPasswordSet()) {
      return res.status(403).json({
        error: 'No Order History password set yet.',
        code: 'HISTORY_SETUP_REQUIRED',
      });
    }
    const clientKey = `history:${req.ip || 'unknown'}`;
    const rl = checkRateLimit(clientKey);
    if (rl.blocked) {
      return res.status(429).json({
        error: `Too many wrong attempts. Sales records locked for ${rl.retryAfterSec}s.`,
        retry_after_sec: rl.retryAfterSec,
      });
    }

    const password = String(req.body?.password ?? '');
    if (!password) {
      return res.status(400).json({ error: 'Enter the Order History password.' });
    }
    if (!verifyHistoryPassword(password)) {
      const entry = recordHistoryFailedAttempt(clientKey);
      if (entry.lockedUntil && entry.lockedUntil > Date.now()) {
        return res.status(429).json({
          error: 'Too many wrong attempts. Locked for 60 seconds.',
          retry_after_sec: 60,
        });
      }
      const left = Math.max(0, 5 - entry.count);
      return res.status(401).json({
        error: `Incorrect password. ${left} attempt${left === 1 ? '' : 's'} remaining.`,
      });
    }

    clearFailedAttempts(clientKey);
    const token = createHistorySessionToken();
    res.json({ ok: true, token });
  });

  router.post('/history/auth/lock', (req, res) => {
    const token = extractHistoryToken(req);
    revokeHistorySessionToken(token);
    res.json({ ok: true });
  });

  router.patch('/history/auth/password', (req, res) => {
    try {
      const { current_password, new_password } = req.body || {};
      if (!isHistoryPasswordSet()) {
        return res.status(400).json({
          error: 'Set your initial Order History password from the Order History tab first.',
        });
      }
      if (!verifyHistoryPassword(String(current_password ?? ''))) {
        return res.status(401).json({ error: 'Current Order History password is incorrect.' });
      }
      const check = validateStrongPassword(new_password);
      if (!check.valid) {
        return res.status(400).json({ error: check.error });
      }
      setHistoryPassword(new_password);
      revokeAllOtherHistorySessions(extractHistoryToken(req));
      res.json({
        ok: true,
        message: 'Order History password updated. Other unlocked sessions have been locked.',
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // --- Order History (Last 40 Days — Protected by Strong Password) ---
  router.get('/history', requireHistoryAuth, (req, res) => {
    const { date, search } = req.query;
    const params = [];
    let where = `WHERE o.status = 'paid' AND o.created_at >= datetime('now', '-40 days')`;

    if (date) {
      // Compare in IST (+05:30)
      where += ` AND date(o.paid_at, '+5 hours', '+30 minutes') = ?`;
      params.push(String(date));
    }
    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      where += ` AND (o.order_number LIKE ? OR o.table_label LIKE ? OR COALESCE(b.bill_number, '') LIKE ?)`;
      params.push(q, q, q);
    }

    const rows = db
      .prepare(
        `SELECT o.*, b.bill_number, b.items_json AS bill_items_json
         FROM orders o
         LEFT JOIN bills b ON b.order_id = o.id
         ${where}
         ORDER BY o.paid_at DESC, o.id DESC
         LIMIT 500`
      )
      .all(...params)
      .map((r) => ({
        ...r,
        items: r.bill_items_json
          ? JSON.parse(r.bill_items_json)
          : db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(r.id),
      }));

    // Daily summary totals (in IST)
    const dailyMap = new Map();
    for (const row of rows) {
      const dt = row.paid_at || row.created_at;
      const dayKey = new Date(dt.includes('Z') ? dt : dt.replace(' ', 'T') + 'Z').toLocaleDateString(
        'en-CA',
        { timeZone: 'Asia/Kolkata' }
      );
      if (!dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, {
          date: dayKey,
          orders: 0,
          revenue: 0,
          qr_count: 0,
          staff_count: 0,
          cash: 0,
          upi: 0,
          card: 0,
        });
      }
      const d = dailyMap.get(dayKey);
      d.orders += 1;
      d.revenue += Number(row.total || 0);
      if (row.source === 'qr') d.qr_count += 1;
      else d.staff_count += 1;
      if (row.payment_mode === 'UPI') d.upi += Number(row.total || 0);
      else if (row.payment_mode === 'Card') d.card += Number(row.total || 0);
      else d.cash += Number(row.total || 0);
    }

    const totals = {
      orders: rows.length,
      revenue: rows.reduce((s, r) => s + Number(r.total || 0), 0),
      qr_count: rows.filter((r) => r.source === 'qr').length,
      staff_count: rows.filter((r) => r.source !== 'qr').length,
      cash: rows
        .filter((r) => !r.payment_mode || r.payment_mode === 'Cash')
        .reduce((s, r) => s + Number(r.total || 0), 0),
      upi: rows
        .filter((r) => r.payment_mode === 'UPI')
        .reduce((s, r) => s + Number(r.total || 0), 0),
      card: rows
        .filter((r) => r.payment_mode === 'Card')
        .reduce((s, r) => s + Number(r.total || 0), 0),
    };

    res.json({
      orders: rows,
      totals,
      daily: Array.from(dailyMap.values()).sort((a, b) => (a.date < b.date ? 1 : -1)),
      stats: getDbStats(),
    });
  });

  // --- Settings ---
  const sanitizeSettings = (s) => {
    const copy = { ...s };
    delete copy.staff_pin_hash;
    delete copy.history_password_hash;
    return copy;
  };

  router.get('/settings', (_req, res) => {
    res.json({
      settings: sanitizeSettings(getAllSettings()),
      db_stats: getDbStats(),
      recent_print_jobs: getRecentPrintJobs(),
    });
  });

  router.patch('/settings', (req, res) => {
    const allowedKeys = [
      'cafe_name',
      'cafe_tagline',
      'cafe_address',
      'cafe_phone',
      'cafe_gstin',
      'cafe_footer',
      'global_icecream_note',
      'public_base_url',
      'printer_mode',
      'printer_windows_name',
      'printer_lan_ip',
      'printer_lan_port',
      'printer_width',
      'printer_auto_cut',
      'sound_enabled',
    ];
    const updates = {};
    for (const k of allowedKeys) {
      if (req.body && Object.prototype.hasOwnProperty.call(req.body, k)) {
        updates[k] = req.body[k];
      }
    }
    if (updates.public_base_url !== undefined) {
      updates.public_base_url = String(updates.public_base_url).trim().replace(/\/+$/, '');
    }
    setSettingsBulk(updates);
    io.to('staff').emit('settings_updated', { updatedAt: new Date().toISOString() });
    res.json({
      ok: true,
      settings: sanitizeSettings(getAllSettings()),
    });
  });

  // --- Printer Test & Job Preview Log ---
  router.post('/printer/test', async (req, res) => {
    const overrides = req.body || {};
    const result = await printTestPage(overrides);
    res.json(result);
  });

  router.get('/printer/jobs', (_req, res) => {
    res.json(getRecentPrintJobs());
  });

  // --- Manual 40-Day Cleanup Trigger ---
  router.post('/db/cleanup', (_req, res) => {
    const result = runCleanup({ retentionDays: 40 });
    io.to('staff').emit('cleanup_completed', result);
    res.json({ ...result, db_stats: getDbStats() });
  });

  return router;
}
