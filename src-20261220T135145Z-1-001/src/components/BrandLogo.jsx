import React from 'react';

export function BrandLogo({ compact = false }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <img
        src="/kiga-logo.png"
        alt="Kiga Ice-cream"
        className={`${compact ? 'h-9' : 'h-11'} w-auto object-contain`}
        draggable={false}
      />
      {!compact && (
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 border-l border-slate-200 pl-2.5 leading-tight">
          Local Café
          <br />
          POS
        </span>
      )}
    </div>
  );
}
