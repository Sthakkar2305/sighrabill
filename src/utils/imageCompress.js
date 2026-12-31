const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_RAW_BYTES = 5 * 1024 * 1024; // 5 MB input cap
const MAX_OUTPUT_BYTES = 950 * 1024; // Keep under 1 MB storage bucket policy
const MAX_DIMENSION = 800;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Image compression failed.'));
        else resolve(blob);
      },
      type,
      quality
    );
  });
}

/**
 * Resizes and compresses a payment QR image client-side before upload.
 * Keeps crisp white background so transparent PNG QR codes stay scannable.
 */
export async function compressPaymentQrImage(file) {
  if (!file) throw new Error('No image file selected.');
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Only PNG, JPEG, or WebP images are supported.');
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Image must be 5 MB or smaller before compression.');
  }

  const img = await loadImage(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');

  // White background ensures dark QR modules remain high-contrast
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  // Prefer lossless PNG for razor-sharp QR modules; fall back to high-quality WebP/JPEG if large
  let blob = await canvasToBlob(canvas, 'image/png', 1);
  let ext = 'png';

  if (blob.size > 700 * 1024) {
    blob = await canvasToBlob(canvas, 'image/webp', 0.9);
    ext = 'webp';
  }
  if (blob.size > MAX_OUTPUT_BYTES) {
    blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
    ext = 'jpg';
  }
  if (blob.size > MAX_OUTPUT_BYTES) {
    throw new Error('Compressed image is still too large. Please crop closer to the QR code.');
  }

  return { blob, ext, width, height, size: blob.size };
}
