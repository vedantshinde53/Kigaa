import React from 'react';

export function VegDot({ size = 'sm' }) {
  const outer = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const inner = size === 'sm' ? 'h-1.5 w-1.5' : 'h-2 w-2';
  return (
    <span
      className={`${outer} inline-flex items-center justify-center rounded-[3px] border border-emerald-600 bg-white shrink-0`}
      title="100% Vegetarian"
    >
      <span className={`${inner} rounded-full bg-emerald-600`} />
    </span>
  );
}

export function SourceBadge({ source }) {
  if (source === 'qr') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase">
        QR
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 text-[#0B7E7B] border border-teal-200 px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase">
      Staff
    </span>
  );
}

export function TableStatusBadge({ status }) {
  const config = {
    available: {
      label: 'Available',
      cls: 'bg-slate-100 text-slate-600 border-slate-200',
    },
    occupied: {
      label: 'Running',
      cls: 'bg-teal-100 text-teal-900 border-teal-200',
    },
    pending_qr: {
      label: 'New QR Order',
      cls: 'bg-amber-400 text-amber-950 border-amber-500 animate-pulse',
    },
    bill_printed: {
      label: 'Bill Printed',
      cls: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    },
  }[status] || {
    label: status,
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${config.cls}`}
    >
      {config.label}
    </span>
  );
}
