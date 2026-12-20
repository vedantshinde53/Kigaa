import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';

export function checkPasswordRules(password = '') {
  const pw = String(password);
  const rules = [
    { key: 'minLength', label: '8+ characters', ok: pw.length >= 8 },
    { key: 'hasUpper', label: 'Uppercase (A–Z)', ok: /[A-Z]/.test(pw) },
    { key: 'hasLower', label: 'Lowercase (a–z)', ok: /[a-z]/.test(pw) },
    { key: 'hasNumber', label: 'Number (0–9)', ok: /[0-9]/.test(pw) },
    { key: 'hasSymbol', label: 'Symbol (@ # $ ! % ...)', ok: /[^A-Za-z0-9\s]/.test(pw) },
  ];
  const valid = rules.every((r) => r.ok);
  return { rules, valid };
}

export function HistoryPasswordChecklist({ password }) {
  const { rules } = checkPasswordRules(password);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
      {rules.map((r) => (
        <div
          key={r.key}
          className={`flex items-center gap-1.5 text-[11px] font-semibold transition-colors ${
            r.ok ? 'text-emerald-700' : 'text-slate-400'
          }`}
        >
          {r.ok ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
          ) : (
            <Circle className="h-3.5 w-3.5 text-slate-300 shrink-0" />
          )}
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  );
}
