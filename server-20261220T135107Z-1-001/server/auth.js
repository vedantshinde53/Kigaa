import crypto from 'crypto';
import { db, getSetting, setSetting } from './db.js';

// Ensure sessions tables exist (preserved independently from 40-day order logs)
db.exec(`
  CREATE TABLE IF NOT EXISTS staff_sessions (
    token TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS history_sessions (
    token TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );
`);

const DEFAULT_PIN = process.env.STAFF_PIN || '1234';
const SESSION_DAYS = 30;

// In-memory brute-force protection per IP
const attemptsMap = new Map();
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30 * 1000;

export function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPinHash(pin, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(pin), salt, 32);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

// Initialize default PIN on first run if missing
export function ensureDefaultPin() {
  const enabled = getSetting('staff_pin_enabled', '');
  if (!enabled) {
    setSetting('staff_pin_enabled', 'true');
  }
  const existingHash = getSetting('staff_pin_hash', '');
  if (!existingHash) {
    const validInitial = /^\d{4}$/.test(DEFAULT_PIN) ? DEFAULT_PIN : '1234';
    setSetting('staff_pin_hash', hashPin(validInitial));
  }
}

ensureDefaultPin();

export function isPinEnabled() {
  return getSetting('staff_pin_enabled', 'true') !== 'false';
}

export function verifyPin(pin) {
  const stored = getSetting('staff_pin_hash', '');
  return verifyPinHash(pin, stored);
}

export function setStaffPin(newPin) {
  if (!/^\d{4}$/.test(String(newPin))) {
    throw new Error('PIN must be exactly 4 digits (0-9).');
  }
  setSetting('staff_pin_hash', hashPin(newPin));
  setSetting('staff_pin_enabled', 'true');
}

export function createSessionToken() {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare(
    `INSERT INTO staff_sessions (token, expires_at)
     VALUES (?, datetime('now', ?))`
  ).run(token, `+${SESSION_DAYS} days`);
  // Prune expired sessions lazily
  db.prepare(`DELETE FROM staff_sessions WHERE expires_at < datetime('now')`).run();
  return token;
}

export function isValidSessionToken(token) {
  if (!token || typeof token !== 'string') return false;
  const row = db
    .prepare(
      `SELECT token FROM staff_sessions
       WHERE token = ? AND expires_at >= datetime('now')`
    )
    .get(token);
  return Boolean(row);
}

export function revokeSessionToken(token) {
  if (!token) return;
  db.prepare('DELETE FROM staff_sessions WHERE token = ?').run(token);
}

export function revokeAllOtherSessions(keepToken) {
  if (keepToken) {
    db.prepare('DELETE FROM staff_sessions WHERE token != ?').run(keepToken);
  } else {
    db.prepare('DELETE FROM staff_sessions').run();
  }
}

export function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

export function checkRateLimit(key) {
  const now = Date.now();
  const entry = attemptsMap.get(key);
  if (!entry) return { blocked: false, retryAfterSec: 0 };
  if (entry.lockedUntil && entry.lockedUntil > now) {
    return {
      blocked: true,
      retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000),
    };
  }
  if (entry.lockedUntil && entry.lockedUntil <= now) {
    attemptsMap.delete(key);
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordFailedAttempt(key) {
  const now = Date.now();
  const entry = attemptsMap.get(key) || { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_ATTEMPTS) {
    entry.lockedUntil = now + LOCKOUT_MS;
    entry.count = 0;
  }
  attemptsMap.set(key, entry);
  return entry;
}

export function clearFailedAttempts(key) {
  attemptsMap.delete(key);
}

export function requireStaffAuth(req, res, next) {
  if (!isPinEnabled()) return next();
  const token = extractBearerToken(req);
  if (isValidSessionToken(token)) {
    req.staffToken = token;
    return next();
  }
  return res.status(401).json({
    error: 'Staff PIN required. Please unlock the POS.',
    code: 'AUTH_REQUIRED',
  });
}

// =========================================================================
// ORDER HISTORY / SALES RECORDS — Strong Combination Password Protection
// =========================================================================
const HISTORY_SESSION_HOURS = 2;
const HISTORY_LOCKOUT_MS = 60 * 1000;

export function validateStrongPassword(password) {
  const pw = String(password ?? '');
  const checks = {
    minLength: pw.length >= 8,
    hasUpper: /[A-Z]/.test(pw),
    hasLower: /[a-z]/.test(pw),
    hasNumber: /[0-9]/.test(pw),
    hasSymbol: /[^A-Za-z0-9\s]/.test(pw),
  };
  const valid =
    checks.minLength &&
    checks.hasUpper &&
    checks.hasLower &&
    checks.hasNumber &&
    checks.hasSymbol;
  let error = '';
  if (!valid) {
    error =
      'Password must be 8+ characters and include uppercase (A-Z), lowercase (a-z), a number (0-9), and a symbol (e.g. @ # $ ! %).';
  }
  return { valid, checks, error };
}

export function isHistoryPasswordSet() {
  return Boolean(getSetting('history_password_hash', ''));
}

export function setHistoryPassword(newPassword) {
  const result = validateStrongPassword(newPassword);
  if (!result.valid) {
    throw new Error(result.error);
  }
  setSetting('history_password_hash', hashPin(newPassword));
}

export function verifyHistoryPassword(password) {
  const stored = getSetting('history_password_hash', '');
  if (!stored) return false;
  return verifyPinHash(password, stored);
}

export function createHistorySessionToken() {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare(
    `INSERT INTO history_sessions (token, expires_at)
     VALUES (?, datetime('now', ?))`
  ).run(token, `+${HISTORY_SESSION_HOURS} hours`);
  db.prepare(`DELETE FROM history_sessions WHERE expires_at < datetime('now')`).run();
  return token;
}

export function isValidHistorySessionToken(token) {
  if (!token || typeof token !== 'string') return false;
  const row = db
    .prepare(
      `SELECT token FROM history_sessions
       WHERE token = ? AND expires_at >= datetime('now')`
    )
    .get(token);
  return Boolean(row);
}

export function revokeHistorySessionToken(token) {
  if (!token) return;
  db.prepare('DELETE FROM history_sessions WHERE token = ?').run(token);
}

export function revokeAllOtherHistorySessions(keepToken) {
  if (keepToken) {
    db.prepare('DELETE FROM history_sessions WHERE token != ?').run(keepToken);
  } else {
    db.prepare('DELETE FROM history_sessions').run();
  }
}

export function extractHistoryToken(req) {
  const header = req.headers['x-history-token'];
  return typeof header === 'string' ? header.trim() : '';
}

export function recordHistoryFailedAttempt(key) {
  const now = Date.now();
  const entry = attemptsMap.get(key) || { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_ATTEMPTS) {
    entry.lockedUntil = now + HISTORY_LOCKOUT_MS;
    entry.count = 0;
  }
  attemptsMap.set(key, entry);
  return entry;
}

export function requireHistoryAuth(req, res, next) {
  if (!isHistoryPasswordSet()) {
    return res.status(403).json({
      error: 'Set a strong Order History password to view sales records.',
      code: 'HISTORY_SETUP_REQUIRED',
    });
  }
  const token = extractHistoryToken(req);
  if (isValidHistorySessionToken(token)) {
    req.historyToken = token;
    return next();
  }
  return res.status(403).json({
    error: 'Order History is locked. Enter the owner password to view sales records.',
    code: 'HISTORY_LOCKED',
  });
}
