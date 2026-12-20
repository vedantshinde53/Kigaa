import React, { useEffect, useState } from 'react';
import {
  Clock,
  Plus,
  ShoppingBag,
  Sparkles,
  Sun,
  UtensilsCrossed,
  QrCode,
  Receipt,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { formatElapsed, formatINR } from '../lib/format.js';
import { SourceBadge, TableStatusBadge } from '../components/StatusBadge.jsx';

export function TablesView({ floor, onOpenIndoor, onOpenOutdoor, onNewOutdoor, loading }) {
  // Force elapsed-time ticker every 30s
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const indoor = floor?.indoor || [];
  const outdoor = floor?.outdoor || [];

  const stats = {
    available: indoor.filter((t) => t.status === 'available').length,
    occupied: indoor.filter((t) => t.status === 'occupied').length,
    pendingQr: indoor.filter((t) => t.status === 'pending_qr').length,
    billPrinted: indoor.filter((t) => t.status === 'bill_printed').length,
    outdoorActive: outdoor.length,
    runningTotal: [
      ...indoor.map((t) => t.order?.total || 0),
      ...outdoor.map((o) => o.total || 0),
    ].reduce((a, b) => a + b, 0),
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-6">
      {/* Live Floor Summary Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Floor &amp; Table Billing
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Tap any table to take orders, print silent KOT/Bills, or settle payment.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LegendPill dot="bg-slate-300" label={`Available (${stats.available})`} />
          <LegendPill dot="bg-[#0F9D9A]" label={`Running (${stats.occupied})`} />
          <LegendPill
            dot="bg-amber-400 animate-pulse"
            label={`QR Pending (${stats.pendingQr})`}
            highlight={stats.pendingQr > 0}
          />
          <LegendPill dot="bg-indigo-500" label={`Bill Printed (${stats.billPrinted})`} />
          <div className="ml-auto sm:ml-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Live Open
            </span>
            <span className="text-sm font-extrabold text-slate-900 tabular-nums">
              {formatINR(stats.runningTotal)}
            </span>
          </div>
        </div>
      </div>

      {/* INDOOR SECTION: 7 Tables */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-teal-50 text-[#0F9D9A] flex items-center justify-center">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 leading-tight">
                Indoor Section — Tables 1 to 7
              </h2>
              <p className="text-xs text-slate-500">
                QR self-ordering enabled on all 7 indoor tables
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {indoor.map((tbl) => {
            const o = tbl.order;
            const status = tbl.status;

            const cardTheme = {
              available:
                'bg-white border-slate-200 hover:border-[#0F9D9A]/60 hover:shadow-md',
              occupied:
                'bg-gradient-to-br from-teal-50/90 to-white border-teal-300 hover:border-[#0F9D9A] shadow-sm shadow-teal-900/5',
              pending_qr:
                'bg-gradient-to-br from-amber-50 to-white border-amber-400 ring-2 ring-amber-300/70 animate-qr-pulse shadow-md shadow-amber-900/10',
              bill_printed:
                'bg-gradient-to-br from-indigo-50/90 to-white border-indigo-300 hover:border-indigo-500 shadow-sm shadow-indigo-900/5',
            }[status];

            const topStripe = {
              available: 'bg-slate-200',
              occupied: 'bg-[#0F9D9A]',
              pending_qr: 'bg-amber-400',
              bill_printed: 'bg-indigo-500',
            }[status];

            return (
              <button
                key={tbl.table_number}
                onClick={() => onOpenIndoor(tbl.table_number)}
                disabled={loading}
                className={`group relative text-left rounded-2xl border overflow-hidden transition-all duration-150 active:scale-[0.98] min-h-[168px] flex flex-col justify-between p-5 ${cardTheme}`}
              >
                <span className={`absolute top-0 left-0 right-0 h-1.5 ${topStripe}`} />

                <div className="flex items-start justify-between gap-2 pt-0.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xl font-extrabold text-slate-900 tracking-tight">
                        {tbl.table_label}
                      </span>
                      {o?.source === 'qr' && <SourceBadge source="qr" />}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 mt-0.5">
                      <QrCode className="h-3 w-3" /> QR #{tbl.table_number}
                    </span>
                  </div>
                  <TableStatusBadge status={status} />
                </div>

                {o ? (
                  <div className="mt-5 pt-3.5 border-t border-slate-200/70 space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <ShoppingBag className="h-3.5 w-3.5 text-slate-400" />
                        {o.item_count} item{o.item_count === 1 ? '' : 's'}
                        {o.unsent_count > 0 && (
                          <span className="rounded-full bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[10px] font-bold">
                            {o.unsent_count} new
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Clock className="h-3.5 w-3.5" />
                        {formatElapsed(o.created_at)}
                      </span>
                    </div>

                    <div className="flex items-end justify-between">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {status === 'bill_printed' ? 'Awaiting Payment' : 'Running Total'}
                        </p>
                        <p className="text-2xl font-extrabold text-slate-900 tabular-nums leading-none mt-1">
                          {formatINR(o.total)}
                        </p>
                      </div>
                      <span className="h-8 w-8 rounded-full bg-white/90 border border-slate-200 flex items-center justify-center text-slate-500 group-hover:text-[#0F9D9A] group-hover:border-[#0F9D9A]/40 transition-colors">
                        {status === 'bill_printed' ? (
                          <Receipt className="h-4 w-4 text-indigo-600" />
                        ) : status === 'pending_qr' ? (
                          <Sparkles className="h-4 w-4 text-amber-500" />
                        ) : (
                          <ArrowRight className="h-4 w-4" />
                        )}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="mt-5 pt-3.5 border-t border-dashed border-slate-200 flex items-center justify-between text-slate-400 group-hover:text-[#0F9D9A] transition-colors">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-slate-300 group-hover:text-[#0F9D9A]" />
                      Ready for guests
                    </span>
                    <span className="text-xs font-bold">+ Start Order</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* OUTDOOR SECTION: Manual orders only (No QR) */}
      <section className="space-y-3.5 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Sun className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 leading-tight">
                Outdoor Section
              </h2>
              <p className="text-xs text-slate-500">
                Staff-managed orders (e.g. Outdoor 1, Outdoor 2) — No QR codes
              </p>
            </div>
          </div>

          <button
            onClick={onNewOutdoor}
            disabled={loading}
            className="min-h-[44px] px-4 rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] text-white text-sm font-bold shadow-sm shadow-teal-900/15 inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            New Outdoor Order
          </button>
        </div>

        {outdoor.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-center sm:text-left">
              <p className="text-sm font-bold text-slate-700">No active outdoor orders</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Tap &ldquo;+ New Outdoor Order&rdquo; to start billing a walk-in or outdoor table.
              </p>
            </div>
            <button
              onClick={onNewOutdoor}
              className="min-h-[42px] px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="h-4 w-4" /> Create Outdoor 1
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {outdoor.map((o) => {
              const isBillPrinted = o.status === 'bill_printed';
              return (
                <button
                  key={o.id}
                  onClick={() => onOpenOutdoor(o.id)}
                  className={`group relative text-left rounded-2xl border overflow-hidden transition-all active:scale-[0.98] min-h-[150px] flex flex-col justify-between p-5 ${
                    isBillPrinted
                      ? 'bg-gradient-to-br from-indigo-50/90 to-white border-indigo-300'
                      : 'bg-gradient-to-br from-amber-50/60 to-white border-amber-200 hover:border-amber-400'
                  }`}
                >
                  <span
                    className={`absolute top-0 left-0 right-0 h-1.5 ${
                      isBillPrinted ? 'bg-indigo-500' : 'bg-amber-400'
                    }`}
                  />
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-lg font-extrabold text-slate-900">{o.table_label}</span>
                      <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                        {o.order_number} · Staff Only
                      </p>
                    </div>
                    <TableStatusBadge status={isBillPrinted ? 'bill_printed' : 'occupied'} />
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200/70 flex items-end justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                        <span>{o.item_count} item{o.item_count === 1 ? '' : 's'}</span>
                        <span>•</span>
                        <span>{formatElapsed(o.created_at)}</span>
                      </div>
                      <p className="text-2xl font-extrabold text-slate-900 tabular-nums leading-none">
                        {formatINR(o.total)}
                      </p>
                    </div>
                    <span className="h-8 w-8 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 group-hover:text-[#0F9D9A]">
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function LegendPill({ dot, label, highlight }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
        highlight
          ? 'bg-amber-50 border-amber-300 text-amber-900'
          : 'bg-white border-slate-200 text-slate-600'
      }`}
    >
      <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
