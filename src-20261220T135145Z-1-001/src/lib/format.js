export function formatINR(value) {
  const num = Number(value || 0);
  return `₹${Number.isInteger(num) ? num.toLocaleString('en-IN') : num.toFixed(2)}`;
}

export function parseSqliteDate(str) {
  if (!str) return null;
  if (str instanceof Date) return str;
  const s = String(str);
  if (s.includes('T') && (s.endsWith('Z') || s.includes('+'))) {
    return new Date(s);
  }
  return new Date(s.replace(' ', 'T') + 'Z');
}

export function formatElapsed(sqliteDateStr) {
  const dt = parseSqliteDate(sqliteDateStr);
  if (!dt || Number.isNaN(dt.getTime())) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `${hrs}h ${mins}m`;
}

export function formatDateTime(sqliteDateStr) {
  const dt = parseSqliteDate(sqliteDateStr);
  if (!dt || Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export function formatShortTime(sqliteDateStr) {
  const dt = parseSqliteDate(sqliteDateStr);
  if (!dt || Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}
