import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  History,
  IndianRupee,
  Loader2,
  Lock,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  Smartphone,
  Banknote,
  X,
} from 'lucide-react';
import { api, setHistoryToken } from '../lib/api.js';
import { formatDateTime, formatINR } from '../lib/format.js';
import { SourceBadge } from '../components/StatusBadge.jsx';
import {
  HistoryPasswordChecklist,
  checkPasswordRules,
} from '../components/HistoryPasswordChecklist.jsx';
import { useToast } from '../components/Toast.jsx';

export function OrderHistoryView() {
  const toast = useToast();
  const [authState, setAuthState] = useState({
    checking: true,
    isSet: false,
    unlocked: false,
  });
  const [pwInput, setPwInput] = useState('');
  const [confirmPwInput, setConfirmPwInput] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [data, setData] = useState(null);
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);

  const load = async (d = dateFilter, s = search) => {
    try {
      const res = await api.getHistory({ date: d, search: s });
      setData(res);
    } catch (err) {
      if (err.status === 403) {
        setHistoryToken('');
        setData(null);
        setAuthState((prev) => ({
          ...prev,
          isSet: err.data?.code !== 'HISTORY_SETUP_REQUIRED',
          unlocked: false,
        }));
        return;
      }
      toast.error('Failed to load order history', err.message);
    }
  };

  useEffect(() => {
    api
      .historyAuthStatus()
      .then((res) => {
        const next = {
          checking: false,
          isSet: Boolean(res.is_set),
          unlocked: Boolean(res.unlocked),
        };
        setAuthState(next);
        if (next.unlocked) load('', '');
      })
      .catch(() => {
        setAuthState({ checking: false, isSet: true, unlocked: false });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSetupPassword = async (e) => {
    e.preventDefault();
    setAuthError('');
    const { valid } = checkPasswordRules(pwInput);
    if (!valid) {
      setAuthError('Please meet all 5 strong password requirements below.');
      return;
    }
    if (pwInput !== confirmPwInput) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await api.setupHistoryPassword(pwInput);
      setHistoryToken(res.token);
      setPwInput('');
      setConfirmPwInput('');
      setAuthState({ checking: false, isSet: true, unlocked: true });
      toast.success('Sales Records Secured', 'Strong Order History password is now active.');
      await load('', '');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUnlock = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (!pwInput) {
      setAuthError('Enter your Order History password.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await api.unlockHistory(pwInput);
      setHistoryToken(res.token);
      setPwInput('');
      setAuthState({ checking: false, isSet: true, unlocked: true });
      await load(dateFilter, search);
    } catch (err) {
      setAuthError(err.message);
      setPwInput('');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLock = async () => {
    try {
      await api.lockHistory();
    } catch {
      // ignore
    }
    setHistoryToken('');
    setData(null);
    setSelectedOrder(null);
    setPwInput('');
    setAuthError('');
    setAuthState((prev) => ({ ...prev, unlocked: false }));
    toast.info('Order History Locked', 'Password required to view sales records again.');
  };

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    load(dateFilter, search);
  };

  if (authState.checking) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center text-sm font-semibold text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin mx-auto text-[#0F9D9A] mb-2" />
        Checking sales records lock...
      </div>
    );
  }

  // First-time setup OR Locked screen
  if (!authState.unlocked) {
    const isSetup = !authState.isSet;
    return (
      <div className="max-w-md mx-auto px-4 py-12 sm:py-16">
        <div className="rounded-3xl bg-white border border-slate-200 shadow-xl shadow-slate-900/5 overflow-hidden">
          <div className="bg-gradient-to-r from-[#0F9D9A] to-[#0B7E7B] px-6 py-7 text-center text-white">
            <div className="h-14 w-14 rounded-2xl bg-white/18 flex items-center justify-center mx-auto mb-3 ring-4 ring-white/20">
              {isSetup ? (
                <ShieldCheck className="h-7 w-7 text-white" />
              ) : (
                <Lock className="h-7 w-7 text-white" />
              )}
            </div>
            <h1 className="text-xl font-extrabold tracking-tight">
              {isSetup ? 'Protect Sales Records' : 'Order History Locked'}
            </h1>
            <p className="text-xs text-teal-100 mt-1.5 leading-relaxed">
              {isSetup
                ? 'Create a strong combination password to keep revenue, bills & daily totals private from staff.'
                : 'Enter the owner combination password to view sales records & revenue totals.'}
            </p>
          </div>

          <form
            onSubmit={isSetup ? handleSetupPassword : handleUnlock}
            className="p-6 space-y-4"
          >
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                {isSetup ? 'Create Strong Password' : 'Order History Password'}
              </label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  autoFocus
                  value={pwInput}
                  onChange={(e) => {
                    setPwInput(e.target.value);
                    setAuthError('');
                  }}
                  placeholder={isSetup ? 'e.g. Kiga@2026#Pos' : 'Enter owner password'}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white pl-4 pr-11 text-sm font-semibold text-slate-900 focus:border-[#0F9D9A] focus:outline-none focus:ring-2 focus:ring-[#0F9D9A]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {isSetup && <div className="mt-2.5"><HistoryPasswordChecklist password={pwInput} /></div>}
            </div>

            {isSetup && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Confirm Password
                </label>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={confirmPwInput}
                  onChange={(e) => {
                    setConfirmPwInput(e.target.value);
                    setAuthError('');
                  }}
                  placeholder="Re-enter strong password"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-4 text-sm font-semibold text-slate-900 focus:border-[#0F9D9A] focus:outline-none focus:ring-2 focus:ring-[#0F9D9A]/15"
                />
              </div>
            )}

            {authError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full min-h-[48px] rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] disabled:bg-slate-300 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              {authBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isSetup ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              {isSetup ? 'Set Password & Unlock History' : 'Unlock Sales Records'}
            </button>

            <p className="text-[11px] text-center text-slate-400 leading-relaxed">
              Separate from the daily 4-digit Staff PIN. Auto-locks after 2 hours or when you close the app.
            </p>
          </form>
        </div>
      </div>
    );
  }

  const totals = data?.totals || {
    orders: 0,
    revenue: 0,
    qr_count: 0,
    staff_count: 0,
    cash: 0,
    upi: 0,
    card: 0,
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
            <History className="h-6 w-6 text-[#0F9D9A]" />
            Order History (Last 40 Days)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            All completed &amp; paid bills saved locally on this PC.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-semibold text-amber-900 flex items-center gap-2 max-w-md">
            <Database className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              Stored locally on this PC &amp; automatically vanishes after 40 days.
            </span>
          </div>

          <button
            onClick={handleLock}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-300 text-slate-700 hover:text-amber-900 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors shadow-xs"
            title="Lock sales records immediately"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock History
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          label="Total Orders"
          value={String(totals.orders)}
          sub={`QR: ${totals.qr_count} · Staff: ${totals.staff_count}`}
          icon={Receipt}
          accent="text-[#0F9D9A] bg-teal-50"
        />
        <KpiCard
          label="Total Revenue"
          value={formatINR(totals.revenue)}
          sub="Paid bills in range"
          icon={IndianRupee}
          accent="text-emerald-700 bg-emerald-50"
        />
        <KpiCard
          label="UPI / Card"
          value={formatINR(totals.upi + totals.card)}
          sub={`UPI: ${formatINR(totals.upi)} · Card: ${formatINR(totals.card)}`}
          icon={Smartphone}
          accent="text-indigo-700 bg-indigo-50"
        />
        <KpiCard
          label="Cash Collected"
          value={formatINR(totals.cash)}
          sub={`QR orders: ${totals.qr_count}`}
          icon={Banknote}
          accent="text-amber-700 bg-amber-50"
        />
      </div>

      {/* Filters */}
      <form
        onSubmit={handleFilterSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by bill #, order #, or table label..."
            className="w-full min-h-[42px] rounded-xl bg-slate-50 border border-slate-200 pl-10 pr-4 text-sm focus:bg-white focus:border-[#0F9D9A] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Calendar className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                load(e.target.value, search);
              }}
              className="min-h-[42px] rounded-xl bg-slate-50 border border-slate-200 pl-9 pr-3 text-sm font-medium focus:bg-white focus:border-[#0F9D9A] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] text-white text-sm font-bold"
          >
            Filter
          </button>
          {(dateFilter || search) && (
            <button
              type="button"
              onClick={() => {
                setDateFilter('');
                setSearch('');
                load('', '');
              }}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50"
            >
              Reset
            </button>
          )}
        </div>
      </form>

      {/* Daily Summary Pills (if multiple days exist) */}
      {(data?.daily || []).length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Daily Summary
          </h3>
          <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
            {data.daily.map((d) => (
              <button
                key={d.date}
                onClick={() => {
                  setDateFilter(d.date);
                  load(d.date, search);
                }}
                className={`shrink-0 text-left rounded-xl border px-3.5 py-2.5 min-w-[180px] transition-colors ${
                  dateFilter === d.date
                    ? 'bg-teal-50 border-[#0F9D9A]'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <p className="text-xs font-bold text-slate-700">{d.date}</p>
                <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatINR(d.revenue)}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {d.orders} orders · QR {d.qr_count} / Staff {d.staff_count}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Paid Bills Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Bill / Order</th>
                <th className="py-3 px-4">Table</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Paid At</th>
                <th className="py-3 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.orders || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-sm text-slate-500">
                    No completed bills found for the selected period.
                  </td>
                </tr>
              ) : (
                data.orders.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => setSelectedOrder(order)}
                    className="hover:bg-teal-50/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4">
                      <p className="text-sm font-bold text-slate-900">
                        {order.bill_number || '—'}
                      </p>
                      <p className="text-xs text-slate-500">{order.order_number}</p>
                    </td>
                    <td className="py-3 px-4 text-sm font-semibold text-slate-800">
                      {order.table_label}
                    </td>
                    <td className="py-3 px-4">
                      <SourceBadge source={order.source} />
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 text-xs font-bold">
                        {order.payment_mode === 'Card' ? (
                          <CreditCard className="h-3 w-3" />
                        ) : order.payment_mode === 'UPI' ? (
                          <QrCode className="h-3 w-3" />
                        ) : (
                          <Banknote className="h-3 w-3" />
                        )}
                        {order.payment_mode || 'Cash'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(order.paid_at || order.created_at)}
                    </td>
                    <td className="py-3 px-4 text-right text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatINR(order.total)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bill Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Bill {selectedOrder.bill_number || selectedOrder.order_number}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedOrder.table_label} · {formatDateTime(selectedOrder.paid_at || selectedOrder.created_at)}
                </p>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-3">
              <div className="flex items-center gap-2">
                <SourceBadge source={selectedOrder.source} />
                <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 px-2.5 py-0.5 text-[11px] font-bold">
                  Paid via {selectedOrder.payment_mode || 'Cash'}
                </span>
              </div>

              <div className="divide-y divide-slate-100 border-t border-b border-slate-200 py-1">
                {(selectedOrder.items || []).map((item, idx) => (
                  <div key={idx} className="py-2 flex items-start justify-between gap-3 text-sm">
                    <div>
                      <span className="font-bold text-slate-800">
                        {item.quantity}x {item.item_name}
                      </span>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatINR(item.unit_price)} each
                      </p>
                    </div>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatINR(item.unit_price * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-sm font-bold text-slate-600">Grand Total</span>
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {formatINR(selectedOrder.total)}
                </span>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 text-right">
              <button
                onClick={() => setSelectedOrder(null)}
                className="min-h-[40px] px-4 rounded-xl bg-[#1E293B] text-white text-sm font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, sub, icon: Icon, accent }) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs flex items-start justify-between gap-3">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </p>
        <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1 leading-tight">
          {value}
        </p>
        <p className="text-[11px] text-slate-500 mt-1">{sub}</p>
      </div>
      <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${accent}`}>
        <Icon className="h-5 w-5" />
      </div>
    </div>
  );
}
