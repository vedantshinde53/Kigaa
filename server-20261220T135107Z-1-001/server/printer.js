import net from 'net';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { getAllSettings } from './db.js';

// Keep an in-memory rolling log of recent print previews so staff can verify layouts anytime
const recentPrintJobs = [];
const MAX_PRINT_JOBS = 15;

function pushPrintJob(job) {
  recentPrintJobs.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...job,
  });
  if (recentPrintJobs.length > MAX_PRINT_JOBS) {
    recentPrintJobs.length = MAX_PRINT_JOBS;
  }
}

export function getRecentPrintJobs() {
  return recentPrintJobs;
}

// ESC/POS Control Bytes
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

class EscPosBuilder {
  constructor(width = 48) {
    this.width = width;
    this.chunks = [];
  }

  raw(...bytes) {
    this.chunks.push(Buffer.from(bytes));
    return this;
  }

  init() {
    return this.raw(ESC, 0x40); // Initialize printer
  }

  align(mode = 'left') {
    const n = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return this.raw(ESC, 0x61, n);
  }

  bold(on = true) {
    return this.raw(ESC, 0x45, on ? 1 : 0);
  }

  size(scale = 'normal') {
    // GS ! n: bits 0-3 height, 4-7 width
    const map = {
      normal: 0x00,
      tall: 0x01,
      wide: 0x10,
      large: 0x11, // 2x width & 2x height
    };
    return this.raw(GS, 0x21, map[scale] ?? 0x00);
  }

  text(str = '') {
    // Replace ₹ and smart punctuation with ASCII-safe equivalents for ESC/POS codepage
    const safe = String(str)
      .replace(/₹/g, 'Rs.')
      .replace(/[—–]/g, '-')
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[^\x20-\x7E\n]/g, ' ');
    this.chunks.push(Buffer.from(safe, 'ascii'));
    return this;
  }

  line(str = '') {
    return this.text(str).raw(LF);
  }

  feed(lines = 1) {
    return this.raw(ESC, 0x64, lines);
  }

  divider(char = '-') {
    return this.line(char.repeat(this.width));
  }

  cut(partial = false) {
    // GS V m: 66 = feed and partial cut, 65 = feed and full cut
    return this.feed(4).raw(GS, 0x56, partial ? 66 : 65, 0x00);
  }

  build() {
    return Buffer.concat(this.chunks);
  }
}

function padRight(str, len) {
  const s = String(str ?? '');
  if (s.length >= len) return s.slice(0, len);
  return s + ' '.repeat(len - s.length);
}

function padLeft(str, len) {
  const s = String(str ?? '');
  if (s.length >= len) return s.slice(0, len);
  return ' '.repeat(len - s.length) + s;
}

function centerText(str, width) {
  const s = String(str ?? '').trim();
  if (s.length >= width) return s.slice(0, width);
  const left = Math.floor((width - s.length) / 2);
  return ' '.repeat(left) + s;
}

function wrapText(str, maxWidth) {
  const words = String(str ?? '').trim().split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      if (word.length <= maxWidth) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxWidth) {
          lines.push(word.slice(i, i + maxWidth));
        }
      }
    } else if (current.length + 1 + word.length <= maxWidth) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word.length <= maxWidth ? word : word.slice(0, maxWidth);
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

function formatStamp(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

function sanitizeMoney(n) {
  const num = Number(n || 0);
  return Number.isInteger(num) ? `${num}` : num.toFixed(2);
}

function getPrinterConfig(overrides = {}) {
  const s = getAllSettings();
  return {
    mode: overrides.mode || s.printer_mode || 'usb',
    windowsName: overrides.windowsName || s.printer_windows_name || 'Retsol RTP-82UE',
    lanIp: overrides.lanIp || s.printer_lan_ip || '192.168.1.100',
    lanPort: parseInt(overrides.lanPort || s.printer_lan_port || '9100', 10) || 9100,
    width: Math.max(32, Math.min(64, parseInt(overrides.width || s.printer_width || '48', 10) || 48)),
    autoCut: (overrides.autoCut ?? s.printer_auto_cut ?? 'true') !== 'false',
    cafeName: s.cafe_name || 'Kiga Ice-cream',
    cafeAddress: s.cafe_address || '',
    cafePhone: s.cafe_phone || '',
    cafeGstin: s.cafe_gstin || '',
    cafeFooter: s.cafe_footer || 'Thank you for visiting Kiga Ice-cream!',
  };
}

/**
 * Build 48-char KOT payload (NO prices!)
 */
export function buildKotPayload({ kotNumber, tableLabel, source, items, orderNumber, createdAt }, config) {
  const W = config.width;
  const esc = new EscPosBuilder(W);
  const preview = [];

  const pushPreview = (line) => preview.push(line);

  esc.init();
  esc.align('center').bold(true).size('large');
  esc.line(`KOT #${kotNumber}`);
  pushPreview(centerText(`*** KOT #${kotNumber} ***`, W));

  esc.size('tall').line(tableLabel.toUpperCase());
  pushPreview(centerText(tableLabel.toUpperCase(), W));

  esc.size('normal').bold(false);
  const srcLine = `Source: ${(source || 'staff').toUpperCase()}${orderNumber ? ` | ${orderNumber}` : ''}`;
  esc.line(srcLine);
  pushPreview(centerText(srcLine, W));

  const timeLine = formatStamp(createdAt);
  esc.line(timeLine);
  pushPreview(centerText(timeLine, W));

  esc.align('left');
  esc.divider('-');
  pushPreview('-'.repeat(W));

  const header = `${padRight('QTY', 6)}${padRight('ITEM', W - 6)}`;
  esc.bold(true).line(header).bold(false);
  pushPreview(header);
  esc.divider('-');
  pushPreview('-'.repeat(W));

  for (const item of items) {
    const qtyStr = `${item.quantity}x`;
    const wrapped = wrapText(item.item_name || item.name, W - 6);
    wrapped.forEach((linePart, idx) => {
      const row = `${padRight(idx === 0 ? qtyStr : '', 6)}${linePart}`;
      esc.bold(idx === 0).line(row).bold(false);
      pushPreview(row);
    });
    if (item.note && String(item.note).trim()) {
      const noteLines = wrapText(`Note: ${String(item.note).trim()}`, W - 8);
      for (const nl of noteLines) {
        const nrow = `      >> ${nl}`;
        esc.line(nrow);
        pushPreview(nrow);
      }
    }
  }

  const totalQty = items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  esc.divider('-');
  pushPreview('-'.repeat(W));
  esc.bold(true).line(`Total Items: ${totalQty}`).bold(false);
  pushPreview(`Total Items: ${totalQty}`);

  if (config.autoCut) {
    esc.cut(false);
    pushPreview(centerText('--- AUTO CUT ---', W));
  } else {
    esc.feed(4);
  }

  return {
    buffer: esc.build(),
    previewText: preview.join('\n'),
  };
}

/**
 * Build 48-char Customer Bill payload (with aligned Item | Qty | Rate | Amt)
 */
export function buildBillPayload(
  { billNumber, tableLabel, source, items, subtotal, total, paymentMode, createdAt },
  config
) {
  const W = config.width;
  const esc = new EscPosBuilder(W);
  const preview = [];
  const pushPreview = (line) => preview.push(line);

  esc.init();
  esc.align('center').bold(true).size('large');
  esc.line(config.cafeName.toUpperCase());
  pushPreview(centerText(config.cafeName.toUpperCase(), W));

  esc.size('normal').bold(false);
  if (config.cafeAddress) {
    for (const line of wrapText(config.cafeAddress, W)) {
      esc.line(line);
      pushPreview(centerText(line, W));
    }
  }
  if (config.cafePhone) {
    esc.line(`Ph: ${config.cafePhone}`);
    pushPreview(centerText(`Ph: ${config.cafePhone}`, W));
  }
  if (config.cafeGstin) {
    esc.line(`GSTIN: ${config.cafeGstin}`);
    pushPreview(centerText(`GSTIN: ${config.cafeGstin}`, W));
  }

  esc.align('left');
  esc.divider('=');
  pushPreview('='.repeat(W));

  const billMeta = `${padRight(`Bill: ${billNumber}`, Math.floor(W / 2))}${padLeft(
    tableLabel.toUpperCase(),
    W - Math.floor(W / 2)
  )}`;
  esc.bold(true).line(billMeta).bold(false);
  pushPreview(billMeta);

  const timeMeta = `${padRight(formatStamp(createdAt), W - 12)}${padLeft(
    `(${(source || 'staff').toUpperCase()})`,
    12
  )}`;
  esc.line(timeMeta);
  pushPreview(timeMeta);

  esc.divider('-');
  pushPreview('-'.repeat(W));

  // Column widths for 48 chars: Item(24) Qty(5) Rate(9) Amt(10) = 48
  const colQty = 5;
  const colRate = 9;
  const colAmt = 10;
  const colItem = W - (colQty + colRate + colAmt);

  const hdr = `${padRight('Item', colItem)}${padLeft('Qty', colQty)}${padLeft(
    'Rate',
    colRate
  )}${padLeft('Amt', colAmt)}`;
  esc.bold(true).line(hdr).bold(false);
  pushPreview(hdr);

  esc.divider('-');
  pushPreview('-'.repeat(W));

  for (const item of items) {
    const qty = Number(item.quantity || 0);
    const rate = Number(item.unit_price ?? item.price ?? 0);
    const amt = qty * rate;
    const wrapped = wrapText(item.item_name || item.name, colItem);
    wrapped.forEach((part, idx) => {
      const row =
        idx === 0
          ? `${padRight(part, colItem)}${padLeft(String(qty), colQty)}${padLeft(
              sanitizeMoney(rate),
              colRate
            )}${padLeft(sanitizeMoney(amt), colAmt)}`
          : padRight(part, W);
      esc.line(row);
      pushPreview(row);
    });
  }

  esc.divider('-');
  pushPreview('-'.repeat(W));

  const subRow = `${padRight('Subtotal', W - 14)}${padLeft(`Rs.${sanitizeMoney(subtotal)}`, 14)}`;
  esc.line(subRow);
  pushPreview(subRow);

  esc.divider('=');
  pushPreview('='.repeat(W));

  esc.bold(true).size('tall');
  const totalLabel = `TOTAL: Rs.${sanitizeMoney(total)}`;
  const totalRow = `${padRight('TOTAL', W - 16)}${padLeft(`Rs.${sanitizeMoney(total)}`, 16)}`;
  esc.line(totalRow);
  esc.size('normal').bold(false);
  pushPreview(totalRow.replace(`Rs.${sanitizeMoney(total)}`, `₹${sanitizeMoney(total)}`));

  if (paymentMode) {
    const payRow = `${padRight('Payment Mode', W - 14)}${padLeft(paymentMode.toUpperCase(), 14)}`;
    esc.line(payRow);
    pushPreview(payRow);
  }

  esc.divider('-');
  pushPreview('-'.repeat(W));

  esc.align('center');
  const footerLines = wrapText(config.cafeFooter, W);
  for (const fl of footerLines) {
    esc.line(fl);
    pushPreview(centerText(fl, W));
  }
  esc.line('We serve ice cream, not frozen desserts.');
  pushPreview(centerText('We serve ice cream, not frozen desserts.', W));

  // Keep totalLabel referenced cleanly for lint
  void totalLabel;

  if (config.autoCut) {
    esc.cut(false);
    pushPreview(centerText('--- AUTO CUT ---', W));
  } else {
    esc.feed(4);
  }

  return {
    buffer: esc.build(),
    previewText: preview.join('\n'),
  };
}

export function buildTestPrintPayload(config) {
  const W = config.width;
  const esc = new EscPosBuilder(W);
  const preview = [];

  esc.init();
  esc.align('center').bold(true).size('large');
  esc.line(config.cafeName.toUpperCase());
  preview.push(centerText(config.cafeName.toUpperCase(), W));

  esc.size('normal').bold(false);
  esc.line('RETSOL RTP-82UE TEST PRINT');
  preview.push(centerText('RETSOL RTP-82UE TEST PRINT', W));

  esc.align('left');
  esc.divider('=');
  preview.push('='.repeat(W));

  const lines = [
    `Date      : ${formatStamp(new Date())}`,
    `Mode      : ${config.mode.toUpperCase()}`,
    `Target    : ${config.mode === 'lan' ? `${config.lanIp}:${config.lanPort}` : config.windowsName}`,
    `Line Width: ${W} chars (80mm Thermal)`,
    `Auto-Cut  : ${config.autoCut ? 'ENABLED' : 'DISABLED'}`,
  ];
  for (const l of lines) {
    esc.line(l);
    preview.push(l);
  }
  esc.divider('-');
  preview.push('-'.repeat(W));
  esc.line('1234567890'.repeat(Math.ceil(W / 10)).slice(0, W));
  preview.push('1234567890'.repeat(Math.ceil(W / 10)).slice(0, W));
  esc.divider('-');
  preview.push('-'.repeat(W));
  esc.align('center').bold(true).line('PRINTER READY - SILENT MODE OK').bold(false);
  preview.push(centerText('PRINTER READY - SILENT MODE OK', W));

  if (config.autoCut) {
    esc.cut(false);
    preview.push(centerText('--- AUTO CUT ---', W));
  } else {
    esc.feed(4);
  }

  return { buffer: esc.build(), previewText: preview.join('\n') };
}

/**
 * Send raw ESC/POS bytes over LAN TCP Port 9100
 */
function sendViaLan(buffer, host, port = 9100, timeoutMs = 3500) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (err) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };

    socket.setTimeout(timeoutMs);
    socket.on('error', (err) => finish(err));
    socket.on('timeout', () => finish(new Error(`Printer connection timed out (${host}:${port})`)));

    socket.connect(port, host, () => {
      socket.write(buffer, (err) => {
        if (err) return finish(err);
        socket.end(() => finish());
      });
    });
  });
}

/**
 * Send raw ESC/POS bytes to a Windows Spooler printer (USB Retsol RTP-82UE)
 * Uses built-in winspool.drv via PowerShell — zero native dependencies, zero popup.
 */
function sendViaWindowsUsb(buffer, printerName) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      return reject(
        new Error(
          `USB Windows Spooler requires Windows (current OS: ${process.platform}). Switch to Ethernet/LAN mode or run on the Windows café PC.`
        )
      );
    }

    const tmpBin = path.join(os.tmpdir(), `kiga_escpos_${Date.now()}_${Math.random().toString(36).slice(2)}.bin`);
    fs.writeFileSync(tmpBin, buffer);

    const safePrinter = printerName.replace(/'/g, "''");
    const safeBin = tmpBin.replace(/'/g, "''");

    const psScript = `
$ErrorActionPreference = 'Stop'
$printerName = '${safePrinter}'
$filePath = '${safeBin}'
$code = @"
using System;
using System.IO;
using System.Runtime.InteropServices;

public class RawPrinterHelper {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In] DOCINFOA di);
  [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);

  public static void SendBytesToPrinter(string printerName, byte[] bytes) {
    IntPtr hPrinter;
    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {
      throw new Exception("Unable to open printer: " + printerName + " (Error " + Marshal.GetLastWin32Error() + ")");
    }
    try {
      DOCINFOA di = new DOCINFOA();
      di.pDocName = "Kiga Ice-cream POS Receipt";
      di.pDataType = "RAW";
      if (!StartDocPrinter(hPrinter, 1, di)) {
        throw new Exception("StartDocPrinter failed (Error " + Marshal.GetLastWin32Error() + ")");
      }
      try {
        StartPagePrinter(hPrinter);
        IntPtr pUnmanagedBytes = Marshal.AllocCoTaskMem(bytes.Length);
        Marshal.Copy(bytes, 0, pUnmanagedBytes, bytes.Length);
        int written = 0;
        bool ok = WritePrinter(hPrinter, pUnmanagedBytes, bytes.Length, out written);
        Marshal.FreeCoTaskMem(pUnmanagedBytes);
        EndPagePrinter(hPrinter);
        if (!ok || written != bytes.Length) {
          throw new Exception("WritePrinter failed (Error " + Marshal.GetLastWin32Error() + ")");
        }
      } finally {
        EndDocPrinter(hPrinter);
      }
    } finally {
      ClosePrinter(hPrinter);
    }
  }
}
"@
Add-Type -TypeDefinition $code
$bytes = [System.IO.File]::ReadAllBytes($filePath)
[RawPrinterHelper]::SendBytesToPrinter($printerName, $bytes)
`;

    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { timeout: 10000 },
      (err, _stdout, stderr) => {
        try {
          if (fs.existsSync(tmpBin)) fs.unlinkSync(tmpBin);
        } catch {
          // ignore cleanup failure
        }
        if (err) {
          reject(new Error((stderr || err.message || 'Windows spooler print failed').trim()));
        } else {
          resolve();
        }
      }
    );
  });
}

async function dispatchBuffer(buffer, config) {
  if (config.mode === 'lan') {
    await sendViaLan(buffer, config.lanIp, config.lanPort);
    return { via: `lan:${config.lanIp}:${config.lanPort}` };
  }
  await sendViaWindowsUsb(buffer, config.windowsName);
  return { via: `usb:${config.windowsName}` };
}

export async function printKot(payload, overrides = {}) {
  const config = getPrinterConfig(overrides);
  const { buffer, previewText } = buildKotPayload(payload, config);
  try {
    const res = await dispatchBuffer(buffer, config);
    const result = {
      printed: true,
      type: 'KOT',
      via: res.via,
      status: 'ok',
      message: `KOT #${payload.kotNumber} sent silently to ${res.via}`,
      previewText,
    };
    pushPrintJob(result);
    return result;
  } catch (err) {
    const result = {
      printed: false,
      type: 'KOT',
      via: config.mode === 'lan' ? `lan:${config.lanIp}:${config.lanPort}` : `usb:${config.windowsName}`,
      status: 'offline',
      message: err.message,
      previewText,
    };
    pushPrintJob(result);
    return result;
  }
}

export async function printBill(payload, overrides = {}) {
  const config = getPrinterConfig(overrides);
  const { buffer, previewText } = buildBillPayload(payload, config);
  try {
    const res = await dispatchBuffer(buffer, config);
    const result = {
      printed: true,
      type: 'BILL',
      via: res.via,
      status: 'ok',
      message: `Bill ${payload.billNumber} sent silently to ${res.via}`,
      previewText,
    };
    pushPrintJob(result);
    return result;
  } catch (err) {
    const result = {
      printed: false,
      type: 'BILL',
      via: config.mode === 'lan' ? `lan:${config.lanIp}:${config.lanPort}` : `usb:${config.windowsName}`,
      status: 'offline',
      message: err.message,
      previewText,
    };
    pushPrintJob(result);
    return result;
  }
}

export async function printKotAndBill(kotPayload, billPayload, overrides = {}) {
  const config = getPrinterConfig(overrides);
  const kot = buildKotPayload(kotPayload, config);
  const bill = buildBillPayload(billPayload, config);
  // Concatenate so the printer prints KOT -> cuts -> prints Bill -> cuts in one continuous silent stream
  const combinedBuffer = Buffer.concat([kot.buffer, bill.buffer]);
  const combinedPreview = `${kot.previewText}\n\n${bill.previewText}`;

  try {
    const res = await dispatchBuffer(combinedBuffer, config);
    const result = {
      printed: true,
      type: 'KOT+BILL',
      via: res.via,
      status: 'ok',
      message: `KOT #${kotPayload.kotNumber} & Bill ${billPayload.billNumber} printed silently (2 auto-cuts)`,
      previewText: combinedPreview,
    };
    pushPrintJob(result);
    return result;
  } catch (err) {
    const result = {
      printed: false,
      type: 'KOT+BILL',
      via: config.mode === 'lan' ? `lan:${config.lanIp}:${config.lanPort}` : `usb:${config.windowsName}`,
      status: 'offline',
      message: err.message,
      previewText: combinedPreview,
    };
    pushPrintJob(result);
    return result;
  }
}

export async function printTestPage(overrides = {}) {
  const config = getPrinterConfig(overrides);
  const { buffer, previewText } = buildTestPrintPayload(config);
  try {
    const res = await dispatchBuffer(buffer, config);
    const result = {
      printed: true,
      type: 'TEST',
      via: res.via,
      status: 'ok',
      message: `Test receipt sent silently to ${res.via}`,
      previewText,
    };
    pushPrintJob(result);
    return result;
  } catch (err) {
    const result = {
      printed: false,
      type: 'TEST',
      via: config.mode === 'lan' ? `lan:${config.lanIp}:${config.lanPort}` : `usb:${config.windowsName}`,
      status: 'offline',
      message: err.message,
      previewText,
    };
    pushPrintJob(result);
    return result;
  }
}
