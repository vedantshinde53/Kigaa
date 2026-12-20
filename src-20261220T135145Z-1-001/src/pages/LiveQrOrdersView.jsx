import React, { useEffect, useState } from 'react';
import {
  BellRing,
  ChefHat,
  Clock,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { formatElapsed, formatINR, formatShortTime } from '../lib/format.js';
import { SourceBadge, TableStatusBadge } from '../components/StatusBadge.jsx';
import { useToast } from '../components/Toast.jsx';

export function LiveQrOrdersView({ orders, onRefresh, onOpenOrder }) {
  const toast = useToast();
  const [busyId, setBusyId] = useState(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const handlePrintKot = async (order) => {
    setBusyId(order.id);
    try {
      const res = await api.printKot(order.id);
      if (res.print?.printed) {
        toast.success(`KOT #${res.kot_number} Printed`, `${order.table_label} sent to kitchen.`);
      } else {
        toast.warning(
          `KOT #${res.kot_number} Saved (Printer Offline)`,
          res.print?.message || 'Check printer connection in Settings.'
        );
      }
      onRefresh();
    } catch (err) {
      toast.error('Cannot print KOT', err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
            <BellRing className="h-6 w-6 text-amber-500" />
            Live QR Orders
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Instant real-time orders placed by customers scanning Table 1–7 QR codes on mobile data.
          </p>
        </div>

        <button
          onClick={onRefresh}
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-bold text-slate-700 inline-flex items-center justify-center gap-2"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <div className="h-14 w-14 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center mx-auto mb-4">
            <QrCode className="h-7 w-7" />
          </div>
          <h3 className="text-lg font-bold text-slate-800">No active QR orders right now</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            When a guest scans a QR stand card (Table 1–7) and taps &ldquo;Place Order&rdquo;, it appears here instantly with an audio chime.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isPending = order.status === 'pending_qr';
            const unsentItems = (order.items || []).filter((i) => i.kot_printed === 0);
            return (
              <div
                key={order.id}
                className={`rounded-2xl border bg-white p-5 transition-all ${
                  isPending
                    ? 'border-amber-400 ring-2 ring-amber-200/80 shadow-md'
                    : 'border-slate-200 shadow-xs'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xl font-extrabold text-slate-900">
                        {order.table_label}
                      </span>
                      <SourceBadge source="qr" />
                      <TableStatusBadge status={isPending ? 'pending_qr' : order.status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1 inline-flex items-center gap-2">
                      <span>{order.order_number}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {formatShortTime(order.updated_at)} ({formatElapsed(order.updated_at)})
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Order Total
                    </p>
                    <p className="text-2xl font-extrabold text-slate-900 tabular-nums">
                      {formatINR(order.total)}
                    </p>
                  </div>
                </div>

                <div className="py-3.5 divide-y divide-slate-100">
                  {(order.items || []).map((item) => (
                    <div key={item.id} className="py-2 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="h-6 min-w-[26px] px-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-extrabold flex items-center justify-center tabular-nums">
                          {item.quantity}x
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-900">
                              {item.item_name}
                            </span>
                            {item.kot_printed === 0 ? (
                              <span className="text-[10px] font-bold uppercase rounded bg-amber-100 text-amber-800 px-1.5 py-0.5">
                                New
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold uppercase rounded bg-emerald-50 text-emerald-700 px-1.5 py-0.5">
                                KOT Sent
                              </span>
                            )}
                          </div>
                          {item.note && (
                            <p className="text-xs text-amber-800 mt-0.5">Note: {item.note}</p>
                          )}
                        </div>
                      </div>
                      <span className="text-sm font-bold text-slate-700 tabular-nums shrink-0">
                        {formatINR(item.unit_price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                {order.customer_note && (
                  <div className="mb-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                    <span className="font-bold">Table Note:</span> {order.customer_note}
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
                  {unsentItems.length > 0 && (
                    <button
                      onClick={() => handlePrintKot(order)}
                      disabled={busyId === order.id}
                      className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs"
                    >
                      {busyId === order.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ChefHat className="h-4 w-4" />
                      )}
                      Accept &amp; Print KOT ({unsentItems.reduce((s, i) => s + i.quantity, 0)})
                    </button>
                  )}
                  <button
                    onClick={() => onOpenOrder(order.id)}
                    className="min-h-[42px] px-4 rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Open in Billing
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
