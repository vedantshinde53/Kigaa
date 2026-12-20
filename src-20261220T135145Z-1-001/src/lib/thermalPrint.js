/**
 * Silent 80mm thermal receipt print fallback for cloud-hosted deployments.
 * Uses a hidden iframe so Chrome/Edge launched with `--kiosk-printing`
 * sends the 80mm formatted KOT / Bill directly to the café PC's default
 * Retsol RTP-82UE thermal printer with ZERO print popup dialog.
 */
export function printThermalPreview(previewText, title = 'Kiga Receipt') {
  if (!previewText || typeof document === 'undefined') return;

  const escaped = String(previewText)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    @page { size: 80mm auto; margin: 2mm; }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
      font-family: "Courier New", Courier, monospace;
      font-size: 11px;
      line-height: 1.32;
    }
    pre {
      margin: 0;
      white-space: pre;
      font-family: inherit;
      font-size: inherit;
    }
    .job-break {
      page-break-after: always;
      margin-bottom: 8mm;
    }
  </style>
</head>
<body><pre>${escaped}</pre></body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const trigger = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 2000);
    }
  };

  setTimeout(trigger, 150);
}
