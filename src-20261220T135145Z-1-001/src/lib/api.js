const TOKEN_KEY = 'kiga_pos_staff_token';
const HISTORY_TOKEN_KEY = 'kiga_pos_history_token';
let unauthorizedHandler = null;

export function getStaffToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStaffToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(HISTORY_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getHistoryToken() {
  try {
    return sessionStorage.getItem(HISTORY_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setHistoryToken(token) {
  try {
    if (token) sessionStorage.setItem(HISTORY_TOKEN_KEY, token);
    else sessionStorage.removeItem(HISTORY_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

async function request(path, options = {}) {
  const token = getStaffToken();
  const historyToken = getHistoryToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(historyToken ? { 'X-History-Token': historyToken } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(path, {
    ...options,
    headers,
    body:
      options.body && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body,
  });

  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  if (!res.ok) {
    if (res.status === 401 && data?.code === 'AUTH_REQUIRED' && unauthorizedHandler) {
      unauthorizedHandler();
    }
    const message =
      (data && typeof data === 'object' && data.error) ||
      `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  // Auth (4-Digit Staff PIN)
  authStatus: () => request('/api/auth/status'),
  loginPin: (pin) => request('/api/auth/login', { method: 'POST', body: { pin } }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  changePin: (current_pin, new_pin) =>
    request('/api/auth/pin', { method: 'PATCH', body: { current_pin, new_pin } }),

  health: () => request('/api/health'),
  getFloor: () => request('/api/floor'),
  openOrder: (payload) => request('/api/orders/open', { method: 'POST', body: payload }),
  getOrder: (id) => request(`/api/orders/${id}`),
  addOrderItem: (orderId, payload) =>
    request(`/api/orders/${orderId}/items`, { method: 'POST', body: payload }),
  updateOrderItem: (orderId, itemId, payload) =>
    request(`/api/orders/${orderId}/items/${itemId}`, { method: 'PATCH', body: payload }),
  deleteOrderItem: (orderId, itemId) =>
    request(`/api/orders/${orderId}/items/${itemId}`, { method: 'DELETE' }),
  acceptQrOrder: (orderId) =>
    request(`/api/orders/${orderId}/accept-qr`, { method: 'POST' }),
  deleteOrder: (orderId) => request(`/api/orders/${orderId}`, { method: 'DELETE' }),

  // 4 Required Billing Actions
  printKot: (orderId) => request(`/api/orders/${orderId}/print-kot`, { method: 'POST' }),
  printBill: (orderId) => request(`/api/orders/${orderId}/print-bill`, { method: 'POST' }),
  printKotBill: (orderId) =>
    request(`/api/orders/${orderId}/print-kot-bill`, { method: 'POST' }),
  payOrder: (orderId, paymentMode = 'Cash') =>
    request(`/api/orders/${orderId}/pay`, {
      method: 'POST',
      body: { payment_mode: paymentMode },
    }),

  // Customer QR Ordering
  placeQrOrder: (payload) => request('/api/qr/orders', { method: 'POST', body: payload }),
  getLiveQrOrders: () => request('/api/live-qr'),

  // Menu Management
  getMenu: (inStockOnly = false) =>
    request(`/api/menu${inStockOnly ? '?inStockOnly=true' : ''}`),
  createCategory: (payload) =>
    request('/api/menu/categories', { method: 'POST', body: payload }),
  createMenuItem: (payload) =>
    request('/api/menu/items', { method: 'POST', body: payload }),
  updateMenuItem: (id, payload) =>
    request(`/api/menu/items/${id}`, { method: 'PATCH', body: payload }),
  deleteMenuItem: (id) => request(`/api/menu/items/${id}`, { method: 'DELETE' }),

  // QR Codes
  getQrCodes: () => request('/api/qr/codes'),

  // Order History Strong Password Auth & Data (40 days)
  historyAuthStatus: () => request('/api/history/auth/status'),
  setupHistoryPassword: (password) =>
    request('/api/history/auth/setup', { method: 'POST', body: { password } }),
  unlockHistory: (password) =>
    request('/api/history/auth/unlock', { method: 'POST', body: { password } }),
  lockHistory: () => request('/api/history/auth/lock', { method: 'POST' }),
  changeHistoryPassword: (current_password, new_password) =>
    request('/api/history/auth/password', {
      method: 'PATCH',
      body: { current_password, new_password },
    }),
  getHistory: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.date) qs.set('date', params.date);
    if (params.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/history${suffix}`);
  },

  // Settings & Printer
  getSettings: () => request('/api/settings'),
  updateSettings: (payload) =>
    request('/api/settings', { method: 'PATCH', body: payload }),
  testPrint: (overrides = {}) =>
    request('/api/printer/test', { method: 'POST', body: overrides }),
  getPrintJobs: () => request('/api/printer/jobs'),
  runCleanup: () => request('/api/db/cleanup', { method: 'POST' }),
};
