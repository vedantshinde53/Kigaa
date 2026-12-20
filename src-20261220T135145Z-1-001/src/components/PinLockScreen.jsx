import React, { useEffect, useState } from 'react';
import { Delete, Loader2, Lock } from 'lucide-react';
import { api, setStaffToken } from '../lib/api.js';
import { ThemeToggle } from './ThemeToggle.jsx';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function PinLockScreen({ onUnlocked }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);

  const triggerShake = (msg) => {
    setError(msg);
    setShake(true);
    setPin('');
    setTimeout(() => setShake(false), 450);
  };

  const submitPin = async (candidate) => {
    if (candidate.length !== 4 || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.loginPin(candidate);
      setStaffToken(res.token || '');
      onUnlocked(res.token || '');
    } catch (err) {
      triggerShake(err.message || 'Incorrect PIN');
    } finally {
      setBusy(false);
    }
  };

  const appendDigit = (digit) => {
    if (busy || pin.length >= 4) return;
    setError('');
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) {
      submitPin(next);
    }
  };

  const removeDigit = () => {
    if (busy) return;
    setError('');
    setPin((p) => p.slice(0, -1));
  };

  const clearPin = () => {
    if (busy) return;
    setError('');
    setPin('');
  };

  // Full physical keyboard support
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        removeDigit();
      } else if (e.key === 'Escape') {
        clearPin();
      } else if (e.key === 'Enter' && pin.length === 4) {
        submitPin(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, busy]);

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-[#F8FAFC] via-teal-50/50 to-amber-50/40 flex items-center justify-center p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle showLabel />
      </div>
      <div className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 shadow-2xl shadow-slate-900/10 overflow-hidden">
        {/* Brand Header */}
        <div className="bg-white border-b border-slate-100 px-6 pt-7 pb-5 text-center">
          <div className="relative inline-flex items-center justify-center mb-2">
            <img
              src="/kiga-logo.png"
              alt="Kiga Ice-cream"
              className="h-20 w-auto object-contain"
              draggable={false}
            />
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-[11px] font-bold text-[#0B7E7B] mt-1">
            <Lock className="h-3 w-3" />
            Staff POS · Enter 4-Digit PIN
          </div>
        </div>

        {/* PIN Dots */}
        <div className="px-6 pt-6 pb-4">
          <div
            className={`flex items-center justify-center gap-4 ${shake ? 'animate-pin-shake' : ''}`}
          >
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < pin.length;
              return (
                <div
                  key={idx}
                  className={`h-4 w-4 rounded-full transition-all duration-150 ${
                    error
                      ? 'bg-rose-400 scale-105'
                      : filled
                      ? 'bg-[#0F9D9A] scale-115 shadow-sm shadow-teal-600/30'
                      : 'bg-slate-200'
                  }`}
                />
              );
            })}
          </div>

          <div className="min-h-[28px] mt-3 text-center">
            {busy ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F9D9A]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking PIN...
              </span>
            ) : error ? (
              <p className="text-xs font-bold text-rose-600">{error}</p>
            ) : (
              <p className="text-[11px] font-medium text-slate-400">
                Customers can still order via Table QR codes
              </p>
            )}
          </div>

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2.5 mt-4">
            {KEYS.map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={busy}
                onClick={() => appendDigit(digit)}
                className="h-14 rounded-2xl bg-slate-50 hover:bg-teal-50 active:bg-[#0F9D9A] active:text-white border border-slate-200 hover:border-teal-300 text-xl font-extrabold text-slate-800 transition-all active:scale-95 tabular-nums"
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              disabled={busy}
              onClick={clearPin}
              className="h-14 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-extrabold uppercase tracking-wider text-slate-500 transition-all active:scale-95"
            >
              Clear
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => appendDigit('0')}
              className="h-14 rounded-2xl bg-slate-50 hover:bg-teal-50 active:bg-[#0F9D9A] active:text-white border border-slate-200 hover:border-teal-300 text-xl font-extrabold text-slate-800 transition-all active:scale-95 tabular-nums"
            >
              0
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={removeDigit}
              aria-label="Backspace"
              className="h-14 rounded-2xl bg-white hover:bg-rose-50 hover:text-rose-600 border border-slate-200 text-slate-600 flex items-center justify-center transition-all active:scale-95"
            >
              <Delete className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
