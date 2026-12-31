import QRCode from 'qrcode';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Renders a branded printable Menu QR poster onto an offscreen canvas.
 */
export async function renderMenuQrPosterCanvas({ url, shopName }) {
  const width = 900;
  const height = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable.');

  // Clean white poster base
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top brand accent strip
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, 0, width, 16);

  // Subtle outer frame
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 4;
  ctx.strokeRect(32, 48, width - 64, height - 80);

  // Shop name
  const displayShop = (shopName || 'KitePOS').trim();
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 48px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText(displayShop.slice(0, 28), width / 2, 155);

  // Subtitle
  ctx.fillStyle = '#0F766E';
  ctx.font = '600 32px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText('SCAN TO ORDER', width / 2, 232);

  // Render crisp QR onto temporary canvas
  const qrSize = 580;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, url, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });

  // White card behind QR
  const qrX = (width - qrSize) / 2;
  const qrY = 305;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 3;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36);
  ctx.strokeRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36);
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

  // Instruction copy
  ctx.fillStyle = '#334155';
  ctx.font = '500 28px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText('No app or login needed', width / 2, 965);

  ctx.fillStyle = '#64748B';
  ctx.font = '400 22px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Open camera, scan this code, place your order & get your token.',
    width / 2,
    1018
  );

  // Footer URL
  ctx.fillStyle = '#0F766E';
  ctx.font = '500 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  const shortUrl = url.length > 52 ? `${url.slice(0, 49)}…` : url;
  ctx.fillText(shortUrl, width / 2, 1102);

  return canvas;
}

export async function downloadMenuQrPng({ url, shopName, slug = 'shop' }) {
  const canvas = await renderMenuQrPosterCanvas({ url, shopName });
  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('PNG export failed.'))),
      'image/png',
      1
    )
  );
  triggerDownload(blob, `menu-qr-${slug}.png`);
}

/**
 * Pure zero-dependency PDF 1.4 generator wrapping a single JPEG poster onto A4.
 * Keeps the frontend bundle free of heavy PDF libraries.
 */
export function buildSingleImagePdfBytes(jpegBytes, imgWidth, imgHeight) {
  const enc = new TextEncoder();
  const pageW = 595.28; // A4 width in pt
  const pageH = 841.89; // A4 height in pt
  const margin = 28;
  const maxW = pageW - margin * 2;
  const maxH = pageH - margin * 2;
  const scale = Math.min(maxW / imgWidth, maxH / imgHeight);
  const drawW = imgWidth * scale;
  const drawH = imgHeight * scale;
  const x = (pageW - drawW) / 2;
  const y = (pageH - drawH) / 2;

  const contentStream = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm\n/Im0 Do\nQ\n`;
  const contentBytes = enc.encode(contentStream);

  const chunks = [];
  const offsets = [0];
  let cursor = 0;

  const pushBytes = (arr) => {
    chunks.push(arr);
    cursor += arr.length;
  };
  const pushStr = (str) => pushBytes(enc.encode(str));

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(cursor);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(cursor);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  offsets.push(cursor);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgWidth} /Height ${imgHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  offsets.push(cursor);
  pushStr(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushStr('endstream\nendobj\n');

  const xrefStart = cursor;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export async function downloadMenuQrPdf({ url, shopName, slug = 'shop' }) {
  const canvas = await renderMenuQrPosterCanvas({ url, shopName });
  const jpegBlob = await new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('PDF image rendering failed.'))),
      'image/jpeg',
      0.92
    )
  );
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const pdfBytes = buildSingleImagePdfBytes(jpegBytes, canvas.width, canvas.height);
  triggerDownload(
    new Blob([pdfBytes], { type: 'application/pdf' }),
    `menu-qr-${slug}.pdf`
  );
}
