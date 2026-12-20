import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Globe,
  Printer,
  QrCode,
  Save,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from '../components/Toast.jsx';

export function QrCodesView() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [urlInput, setUrlInput] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await api.getQrCodes();
      setData(res);
      setUrlInput(res.public_base_url || '');
    } catch (err) {
      toast.error('Failed to load QR codes', err.message);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveUrl = async (e) => {
    e.preventDefault();
    const cleaned = urlInput.trim().replace(/\/+$/, '');
    if (!cleaned || (!cleaned.startsWith('http://') && !cleaned.startsWith('https://'))) {
      toast.warning('Invalid URL', 'Enter a full URL starting with https:// (e.g. https://order.kigaicecream.in)');
      return;
    }
    setSaving(true);
    try {
      await api.updateSettings({ public_base_url: cleaned });
      await load();
      toast.success('Public Base URL Saved', 'All 7 table QR codes have been regenerated.');
    } catch (err) {
      toast.error('Save failed', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCard = (card) => {
    const a = document.createElement('a');
    a.href = card.qr_data_url;
    a.download = `kiga-table-${card.table_number}-qr.png`;
    a.click();
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
            <QrCode className="h-6 w-6 text-[#0F9D9A]" />
            Table QR Codes (Tables 1–7)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Printable QR stand cards for indoor tables only. Customers order over their own mobile data (4G/5G).
          </p>
        </div>

        <button
          onClick={() => window.print()}
          className="min-h-[44px] px-5 rounded-xl bg-[#1E293B] hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm"
        >
          <Printer className="h-4 w-4" /> Print QR Stand Cards
        </button>
      </div>

      {/* Warning banner if localhost / local IP */}
      {data?.is_local_warning && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 no-print">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-950">
            <p className="font-extrabold">
              Mobile Data Warning: Public Base URL is set to a local address
            </p>
            <p className="text-xs text-amber-900/90 mt-1 leading-relaxed">
              Customers on 4G/5G cannot reach <code className="font-bold bg-amber-100 px-1.5 py-0.5 rounded">{data.public_base_url}</code>.
              Point your named <strong>Cloudflare Tunnel (<code className="font-semibold">cloudflared</code>)</strong> to{' '}
              <code className="font-semibold">http://localhost:3001</code> and enter your public HTTPS domain below (e.g.,{' '}
              <code className="font-semibold">https://order.kigaicecream.in</code>) before printing table cards.
            </p>
          </div>
        </div>
      )}

      {data && !data.is_local_warning && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 flex items-center gap-2.5 text-xs font-semibold text-emerald-900 no-print">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          Mobile data ready! QR codes point to public URL: <code className="font-bold">{data.public_base_url}</code>
        </div>
      )}

      {/* Public Base URL Editor */}
      <form
        onSubmit={handleSaveUrl}
        className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-end gap-3 shadow-xs no-print"
      >
        <div className="flex-1">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5 flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-[#0F9D9A]" />
            Public Base URL (Cloudflare Tunnel HTTPS Domain)
          </label>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://order.kigaicecream.in"
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-4 text-sm font-semibold text-slate-900 focus:border-[#0F9D9A] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-5 rounded-xl bg-[#0F9D9A] hover:bg-[#0B7E7B] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Updating...' : 'Save & Regenerate QRs'}
        </button>
      </form>

      {/* Printable Grid of Table 1–7 QR Stand Cards */}
      <div
        id="qr-print-area"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
      >
        {(data?.cards || []).map((card) => (
          <div
            key={card.table_number}
            className="qr-card-break rounded-3xl bg-white border-2 border-slate-200 overflow-hidden shadow-sm flex flex-col items-center text-center"
          >
            {/* Card Brand Banner */}
            <div className="w-full bg-white border-b border-slate-100 px-4 pt-4 pb-3">
              <img
                src="/kiga-logo.png"
                alt={data?.cafe_name || 'Kiga Ice-cream'}
                className="h-14 w-auto object-contain mx-auto"
                draggable={false}
              />
              <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#0F9D9A] mt-2">
                Scan to Order from Your Table
              </p>
            </div>

            <div className="p-5 w-full flex flex-col items-center">
              <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-950 border border-amber-300 px-4 py-1 text-sm font-extrabold mb-3">
                {card.table_label}
              </span>

              <div className="p-2.5 rounded-2xl border border-slate-200 bg-white shadow-inner">
                <img
                  src={card.qr_data_url}
                  alt={`QR code for ${card.table_label}`}
                  className="w-44 h-44 object-contain"
                />
              </div>

              <p className="text-[11px] text-slate-500 mt-3 break-all leading-tight max-w-[220px]">
                {card.url}
              </p>
              <p className="text-[10px] font-semibold text-slate-400 mt-1.5">
                Works on 4G / 5G · No app required
              </p>

              <div className="mt-4 pt-3 border-t border-slate-100 w-full flex items-center justify-center gap-2 no-print">
                <button
                  onClick={() => handleDownloadCard(card)}
                  className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" /> PNG
                </button>
                <a
                  href={`/order/${card.table_number}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 min-h-[38px] px-3 rounded-xl bg-teal-50 hover:bg-teal-100 text-[#0B7E7B] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Test Page
                </a>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
