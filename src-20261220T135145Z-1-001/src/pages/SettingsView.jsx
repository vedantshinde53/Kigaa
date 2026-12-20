import React, { useEffect, useState } from 'react';
import {
  Database,
  Eye,
  EyeOff,
  Lock,
  Printer,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Store,
  Trash2,
  Volume2,
  Wifi,
  Usb,
  ReceiptText,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { formatBytes, formatDateTime } from '../lib/format.js';
import { playQrChime } from '../lib/sound.js';
import { printThermalPreview } from '../lib/thermalPrint.js';
import {
  HistoryPasswordChecklist,
  checkPasswordRules,
} from '../components/HistoryPasswordChecklist.jsx';
import { useToast } from '../components/Toast.jsx';

export function SettingsView({ onSettingsUpdated }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [dbStats, setDbStats] = useState(null);
  const [printJobs, setPrintJobs] = useState([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [activePreview, setActivePreview] = useState(null);
  const [pinForm, setPinForm] = useState({ currentPin: '', newPin: '', confirmPin: '' });
  const [changingPin, setChangingPin] = useState(false);
  const [historyPwSet, setHistoryPwSet] = useState(false);
  const [historyPwForm, setHistoryPwForm] = useState({
    currentPw: '',
    newPw: '',
    confirmPw: '',
  });
  const [showHistoryPw, setShowHistoryPw] = useState(false);
  const [changingHistoryPw, setChangingHistoryPw] = useState(false);

  const load = async () => {
    try {
      const res = await api.getSettings();
      setForm(res.settings);
      setDbStats(res.db_stats);
      setPrintJobs(res.recent_print_jobs || []);
      if (res.recent_print_jobs?.[0] && !activePreview) {
        setActivePreview(res.recent_print_jobs[0]);
      }
      try {
        const hs = await api.historyAuthStatus();
        setHistoryPwSet(Boolean(hs.is_set));
      } catch {
        // ignore
      }
    } catch (err) {
      toast.error('Failed to load settings', err.message);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      await api.updateSettings(form);
      toast.success('Settings saved', 'Local SQLite settings updated.');
      onSettingsUpdated?.();
      await load();
    } catch (err) {
      toast.error('Save failed', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTestPrint = async () => {
    setTesting(true);
    try {
      const res = await api.testPrint({
        mode: form.printer_mode,
        windowsName: form.printer_windows_name,
        lanIp: form.printer_lan_ip,
        lanPort: form.printer_lan_port,
        width: form.printer_width,
        autoCut: form.printer_auto_cut,
      });
      setActivePreview(res);
      if (res.printed) {
        toast.success('Test Print Sent!', res.message);
      } else {
        toast.warning(
          'Printer Offline (Preview Generated)',
          res.message
        );
      }
      const jobs = await api.getPrintJobs();
      setPrintJobs(jobs);
    } catch (err) {
      toast.error('Test print error', err.message);
    } finally {
      setTesting(false);
    }
  };

  const handleChangePin = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinForm.currentPin)) {
      toast.warning('Invalid current PIN', 'Enter your current 4-digit PIN.');
      return;
    }
    if (!/^\d{4}$/.test(pinForm.newPin)) {
      toast.warning('Invalid new PIN', 'New PIN must be exactly 4 digits (0-9).');
      return;
    }
    if (pinForm.newPin !== pinForm.confirmPin) {
      toast.warning('PINs do not match', 'Confirm PIN must match your new 4-digit PIN.');
      return;
    }
    setChangingPin(true);
    try {
      await api.changePin(pinForm.currentPin, pinForm.newPin);
      setPinForm({ currentPin: '', newPin: '', confirmPin: '' });
      toast.success(
        'Staff PIN Updated',
        'Your new 4-digit PIN is active. Other signed-in devices have been locked.'
      );
    } catch (err) {
      toast.error('PIN Update Failed', err.message);
    } finally {
      setChangingPin(false);
    }
  };

  const handleHistoryPasswordSubmit = async (e) => {
    e.preventDefault();
    const { valid, rules } = checkPasswordRules(historyPwForm.newPw);
    void rules;
    if (!valid) {
      toast.warning(
        'Weak Password',
        'Password must be 8+ chars with uppercase, lowercase, number, and symbol.'
      );
      return;
    }
    if (historyPwForm.newPw !== historyPwForm.confirmPw) {
      toast.warning('Passwords do not match', 'Confirm password must match the new password.');
      return;
    }
    if (historyPwSet && !historyPwForm.currentPw) {
      toast.warning('Current password required', 'Enter your existing Order History password.');
      return;
    }
    setChangingHistoryPw(true);
    try {
      if (historyPwSet) {
        await api.changeHistoryPassword(historyPwForm.currentPw, historyPwForm.newPw);
        toast.success(
          'Order History Password Updated',
          'Other unlocked history sessions have been locked automatically.'
        );
      } else {
        await api.setupHistoryPassword(historyPwForm.newPw);
        setHistoryPwSet(true);
        toast.success(
          'Order History Password Created',
          'Sales records are now protected with your strong combination password.'
        );
      }
      setHistoryPwForm({ currentPw: '', newPw: '', confirmPw: '' });
    } catch (err) {
      toast.error('Password Update Failed', err.message);
    } finally {
      setChangingHistoryPw(false);
    }
  };

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const res = await api.runCleanup();
      setDbStats(res.db_stats);
      toast.success('40-Day Cleanup & VACUUM Done', res.summary);
      onSettingsUpdated?.();
    } catch (err) {
      toast.error('Cleanup failed', err.message);
    } finally {
      setCleaning(false);
    }
  };

  if (!form) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">Loading settings...</div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Settings className="h-6 w-6 text-[#0F9D9A]" />
            Settings &amp; Printer Setup
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure Retsol RTP-82UE silent thermal printing, café receipt header, sound chime, and local SQLite retention.
          </p>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="min-h-[44px] px-5 rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN */}
        <div className="lg:col-span-7 space-y-5">
          {/* Printer Config Card */}
          <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Printer className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Thermal Printer — Retsol RTP-82UE
                  </h2>
                  <p className="text-xs text-slate-500">
                    Silent raw ESC/POS printing (zero popup, auto paper cutter)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleTestPrint}
                disabled={testing}
                className="min-h-[40px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                {testing ? 'Sending...' : 'Test Print'}
              </button>
            </div>

            {/* Connection Mode Toggle */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setForm({ ...form, printer_mode: 'usb' })}
                className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                  form.printer_mode === 'usb'
                    ? 'bg-teal-50 border-[#0F9D9A] ring-2 ring-teal-200/70'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <Usb className="h-5 w-5 text-[#0F9D9A] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-extrabold text-slate-900">USB (Default)</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Windows Spooler RAW ESC/POS
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setForm({ ...form, printer_mode: 'lan' })}
                className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                  form.printer_mode === 'lan'
                    ? 'bg-teal-50 border-[#0F9D9A] ring-2 ring-teal-200/70'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <Wifi className="h-5 w-5 text-[#0F9D9A] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-extrabold text-slate-900">Ethernet / LAN</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Direct TCP Socket (Port 9100)
                  </p>
                </div>
              </button>
            </div>

            {form.printer_mode === 'usb' ? (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Windows Printer Name
                </label>
                <input
                  type="text"
                  value={form.printer_windows_name || ''}
                  onChange={(e) => setForm({ ...form, printer_windows_name: e.target.value })}
                  placeholder="Retsol RTP-82UE"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-sm font-semibold focus:border-[#0F9D9A] focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Must exactly match the printer name in Windows Settings → Bluetooth &amp; devices → Printers &amp; scanners.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Printer IP Address
                  </label>
                  <input
                    type="text"
                    value={form.printer_lan_ip || ''}
                    onChange={(e) => setForm({ ...form, printer_lan_ip: e.target.value })}
                    placeholder="192.168.1.100"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-sm font-semibold tabular-nums focus:border-[#0F9D9A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Port
                  </label>
                  <input
                    type="number"
                    value={form.printer_lan_port || '9100'}
                    onChange={(e) => setForm({ ...form, printer_lan_port: e.target.value })}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-sm font-semibold tabular-nums focus:border-[#0F9D9A] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Line Width (80mm = 48 chars)
                </label>
                <input
                  type="number"
                  min="32"
                  max="64"
                  value={form.printer_width || '48'}
                  onChange={(e) => setForm({ ...form, printer_width: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-sm font-bold tabular-nums focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.printer_auto_cut !== 'false'}
                    onChange={(e) =>
                      setForm({ ...form, printer_auto_cut: e.target.checked ? 'true' : 'false' })
                    }
                    className="h-4 w-4 accent-[#0F9D9A]"
                  />
                  Auto Paper Cutter
                </label>
              </div>
            </div>
          </section>

          {/* Store / Receipt Header */}
          <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-teal-50 text-[#0F9D9A] flex items-center justify-center">
                <Store className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Café Branding &amp; Receipt Details
                </h2>
                <p className="text-xs text-slate-500">Printed at the top &amp; footer of customer bills</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Café Name
                </label>
                <input
                  type="text"
                  value={form.cafe_name || ''}
                  onChange={(e) => setForm({ ...form, cafe_name: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-sm font-semibold focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={form.cafe_phone || ''}
                  onChange={(e) => setForm({ ...form, cafe_phone: e.target.value })}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-sm focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                Address (Optional)
              </label>
              <input
                type="text"
                value={form.cafe_address || ''}
                onChange={(e) => setForm({ ...form, cafe_address: e.target.value })}
                placeholder="Shop address printed on bill"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-sm focus:border-[#0F9D9A] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  GSTIN (Optional)
                </label>
                <input
                  type="text"
                  value={form.cafe_gstin || ''}
                  onChange={(e) => setForm({ ...form, cafe_gstin: e.target.value })}
                  placeholder="Optional"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-sm focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Bill Footer Message
                </label>
                <input
                  type="text"
                  value={form.cafe_footer || ''}
                  onChange={(e) => setForm({ ...form, cafe_footer: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-sm focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>
            </div>

            {/* Audio Chime */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.sound_enabled !== 'false'}
                  onChange={(e) =>
                    setForm({ ...form, sound_enabled: e.target.checked ? 'true' : 'false' })
                  }
                  className="h-4 w-4 accent-[#0F9D9A]"
                />
                Play gentle audio chime on new QR orders
              </label>
              <button
                type="button"
                onClick={playQrChime}
                className="min-h-[36px] px-3 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Volume2 className="h-3.5 w-3.5" /> Test Chime
              </button>
            </div>
          </section>

          {/* Local SQLite DB & 40-Day Auto-Expiry */}
          <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Local SQLite Database &amp; 40-Day Auto-Expiry
                  </h2>
                  <p className="text-xs text-slate-500">
                    Runs automatically on every server startup and every 24 hours + VACUUM
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCleanup}
                disabled={cleaning}
                className="min-h-[40px] px-3.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
              >
                {cleaning ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Run Cleanup Now
              </button>
            </div>

            {dbStats && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <MiniStat label="DB File Size" value={formatBytes(dbStats.size_bytes)} />
                <MiniStat label="Menu Categories" value={dbStats.categories_count} />
                <MiniStat label="Menu Items" value={dbStats.menu_items_count} />
                <MiniStat label="Active/Saved Orders" value={dbStats.orders_count} />
              </div>
            )}

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <p className="text-slate-600 break-all">
                <span className="font-bold text-slate-800">DB Location:</span> {dbStats?.path}
              </p>
              <p className="text-slate-600">
                <span className="font-bold text-slate-800">Last Cleanup:</span>{' '}
                {dbStats?.last_cleanup_at ? formatDateTime(dbStats.last_cleanup_at) : '—'}
              </p>
              <p className="text-slate-600">
                <span className="font-bold text-slate-800">Result:</span>{' '}
                {dbStats?.last_cleanup_summary || '—'}
              </p>
            </div>
          </section>

          {/* 4-Digit Staff PIN Security */}
          <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Staff POS 4-Digit PIN Lock
                </h2>
                <p className="text-xs text-slate-500">
                  Protects the POS dashboard &amp; APIs online while Table QR ordering stays open for guests.
                </p>
              </div>
            </div>

            <form onSubmit={handleChangePin} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Current PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinForm.currentPin}
                  onChange={(e) =>
                    setPinForm({ ...pinForm, currentPin: e.target.value.replace(/\D/g, '').slice(0, 4) })
                  }
                  placeholder="••••"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3.5 text-center text-base font-extrabold tracking-[0.4em] focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  New 4-Digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinForm.newPin}
                  onChange={(e) =>
                    setPinForm({ ...pinForm, newPin: e.target.value.replace(/\D/g, '').slice(0, 4) })
                  }
                  placeholder="••••"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3.5 text-center text-base font-extrabold tracking-[0.4em] focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Confirm New PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinForm.confirmPin}
                  onChange={(e) =>
                    setPinForm({ ...pinForm, confirmPin: e.target.value.replace(/\D/g, '').slice(0, 4) })
                  }
                  placeholder="••••"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3.5 text-center text-base font-extrabold tracking-[0.4em] focus:border-[#0F9D9A] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3 flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={changingPin}
                  className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {changingPin ? 'Updating...' : 'Update 4-Digit PIN'}
                </button>
              </div>
            </form>
          </section>

          {/* Order History Strong Combination Password */}
          <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Order History Password (Sales Records)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Separate strong combination password required to open revenue totals &amp; 40-day bills.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryPw((v) => !v)}
                className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                title={showHistoryPw ? 'Hide passwords' : 'Show passwords'}
              >
                {showHistoryPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <form onSubmit={handleHistoryPasswordSubmit} className="space-y-3">
              {historyPwSet && (
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Current Order History Password
                  </label>
                  <input
                    type={showHistoryPw ? 'text' : 'password'}
                    value={historyPwForm.currentPw}
                    onChange={(e) =>
                      setHistoryPwForm({ ...historyPwForm, currentPw: e.target.value })
                    }
                    placeholder="Enter current password"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3.5 text-sm font-semibold focus:border-[#0F9D9A] focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    {historyPwSet ? 'New Strong Password' : 'Create Strong Password'}
                  </label>
                  <input
                    type={showHistoryPw ? 'text' : 'password'}
                    value={historyPwForm.newPw}
                    onChange={(e) =>
                      setHistoryPwForm({ ...historyPwForm, newPw: e.target.value })
                    }
                    placeholder="e.g. Kiga@2026#Pos"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3.5 text-sm font-semibold focus:border-[#0F9D9A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Confirm Password
                  </label>
                  <input
                    type={showHistoryPw ? 'text' : 'password'}
                    value={historyPwForm.confirmPw}
                    onChange={(e) =>
                      setHistoryPwForm({ ...historyPwForm, confirmPw: e.target.value })
                    }
                    placeholder="Re-enter password"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3.5 text-sm font-semibold focus:border-[#0F9D9A] focus:outline-none"
                  />
                </div>
              </div>

              <HistoryPasswordChecklist password={historyPwForm.newPw} />

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={changingHistoryPw}
                  className="min-h-[40px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {changingHistoryPw
                    ? 'Saving...'
                    : historyPwSet
                    ? 'Update History Password'
                    : 'Set History Password'}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* RIGHT COLUMN: 48-char ESC/POS Receipt Preview Log */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-4 sticky top-20">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-5 w-5 text-[#0F9D9A]" />
                <h2 className="text-base font-extrabold text-slate-900">
                  80mm Thermal Preview (48-char)
                </h2>
              </div>
              <button
                onClick={load}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                title="Refresh print log"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>

            {activePreview ? (
              <div className="space-y-2.5">
                <div
                  className={`rounded-xl px-3 py-2 text-xs font-semibold flex items-start gap-2 border ${
                    activePreview.printed
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {activePreview.printed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold">{activePreview.type} · {activePreview.via}</p>
                    <p className="text-[11px] opacity-90 break-words">{activePreview.message}</p>
                  </div>
                </div>

                <div className="rounded-xl bg-[#FAF8F4] border border-dashed border-slate-300 p-4 overflow-x-auto shadow-inner">
                  <pre className="font-mono text-[11px] leading-[1.38] text-slate-900 whitespace-pre">
                    {activePreview.previewText}
                  </pre>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    printThermalPreview(
                      activePreview.previewText,
                      `Kiga ${activePreview.type}`
                    )
                  }
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print This 80mm Receipt via Browser
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                Click <strong>Test Print</strong> or print any KOT/Bill to inspect the exact 48-column ESC/POS receipt layout here.
              </div>
            )}

            {printJobs.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Recent Print Jobs
                </p>
                <div className="max-h-44 overflow-y-auto space-y-1">
                  {printJobs.map((job) => (
                    <button
                      key={job.id}
                      onClick={() => setActivePreview(job)}
                      className={`w-full text-left rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors ${
                        activePreview?.id === job.id
                          ? 'bg-teal-50 text-[#0B7E7B] font-bold'
                          : 'hover:bg-slate-50 text-slate-600'
                      }`}
                    >
                      <span className="truncate">
                        {job.type} · {job.printed ? 'Sent' : 'Offline Preview'}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {formatDateTime(job.timestamp)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">{value}</p>
    </div>
  );
}
