import { useEffect, useRef, useState } from 'react';
import { Camera, Upload, AlertCircle } from 'lucide-react';
import { Modal, Button } from '../ui';

/**
 * Extracts a safe store slug from scanned QR text.
 * Accepts relative `/s/<slug>` paths or full http(s) URLs pointing to `/s/<slug>`.
 */
export function extractShopSlugFromQr(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  // Relative store path like `/s/kites`
  const relMatch = text.match(/^\/s\/([a-z0-9][a-z0-9-]{0,62}[a-z0-9]|[a-z0-9]{2,64})\/?(?:[?#].*)?$/i);
  if (relMatch) return relMatch[1].toLowerCase();

  // Full URL — parse safely and only allow http/https with `/s/<slug>` path
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const pathMatch = parsed.pathname.match(
      /^\/s\/([a-z0-9][a-z0-9-]{0,62}[a-z0-9]|[a-z0-9]{2,64})\/?$/i
    );
    if (pathMatch) return pathMatch[1].toLowerCase();
  } catch {
    return null;
  }

  return null;
}

export function QrScannerModal({ open, onClose, onScanSlug }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(0);
  const fileInputRef = useRef(null);
  const handledRef = useRef(false);

  const [status, setStatus] = useState('starting'); // starting | scanning | error
  const [errorMsg, setErrorMsg] = useState('');

  const stopCamera = () => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const handleDecodedText = (rawText) => {
    if (handledRef.current) return;
    const slug = extractShopSlugFromQr(rawText);
    if (!slug) {
      setErrorMsg('This is not a valid store QR code. Please scan the shop menu QR.');
      return;
    }
    handledRef.current = true;
    stopCamera();
    onScanSlug?.(slug);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      return undefined;
    }

    let cancelled = false;
    handledRef.current = false;
    setStatus('starting');
    setErrorMsg('');

    async function start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatus('error');
        setErrorMsg('Camera is unavailable in this browser. Use Upload QR Photo below.');
        return;
      }

      let jsQrDecode = null;
      let barcodeDetector = null;

      if ('BarcodeDetector' in window) {
        try {
          barcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch {
          barcodeDetector = null;
        }
      }

      // Lazy-load jsqr only when camera scanner opens (0 kB on initial menu load)
      if (!barcodeDetector) {
        try {
          const mod = await import('jsqr');
          jsQrDecode = mod.default || mod;
        } catch {
          setStatus('error');
          setErrorMsg('Could not start QR reader. Use Upload QR Photo or open the store link.');
          return;
        }
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setStatus('scanning');

        let busyDetect = false;
        const tick = () => {
          if (cancelled || handledRef.current) return;
          const v = videoRef.current;
          if (v && v.readyState >= 2 && !busyDetect) {
            if (barcodeDetector) {
              busyDetect = true;
              barcodeDetector
                .detect(v)
                .then((codes) => {
                  if (codes && codes.length > 0 && codes[0].rawValue) {
                    handleDecodedText(codes[0].rawValue);
                  }
                })
                .catch(() => {})
                .finally(() => {
                  busyDetect = false;
                });
            } else if (jsQrDecode && canvasRef.current && v.videoWidth > 0) {
              const canvas = canvasRef.current;
              const scale = Math.min(1, 640 / v.videoWidth);
              canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
              canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = jsQrDecode(img.data, img.width, img.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (code?.data) {
                  handleDecodedText(code.data);
                  return;
                }
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(tick);
        };
        rafRef.current = window.requestAnimationFrame(tick);
      } catch (err) {
        setStatus('error');
        if (err?.name === 'NotAllowedError') {
          setErrorMsg('Camera permission denied. Allow camera access or upload a QR photo.');
        } else {
          setErrorMsg('Could not open camera. Try uploading a QR photo instead.');
        }
      }
    }

    start();

    return () => {
      cancelled = true;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handlePhotoUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setErrorMsg('');

    try {
      const bitmapUrl = URL.createObjectURL(file);
      const img = new Image();
      img.src = bitmapUrl;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('Invalid image file.'));
      });
      const canvas = document.createElement('canvas');
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(bitmapUrl);

      const mod = await import('jsqr');
      const decode = mod.default || mod;
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const result = decode(imgData.data, imgData.width, imgData.height);
      if (!result?.data) {
        setErrorMsg('No QR code found in that photo. Try a clearer picture.');
        return;
      }
      handleDecodedText(result.data);
    } catch {
      setErrorMsg('Could not read QR photo. Please try again.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        stopCamera();
        onClose?.();
      }}
      title="Scan Store QR Code"
      description="Point your camera at the shop QR code."
      size="sm"
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            Upload QR Photo
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              stopCamera();
              onClose?.();
            }}
          >
            Cancel
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="relative w-full aspect-square max-w-[320px] mx-auto rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full h-full object-cover"
          />
          {status === 'scanning' && (
            <div
              className="pointer-events-none absolute inset-10 rounded-2xl border-2 border-white/90 shadow-[0_0_0_999px_rgba(15,23,42,0.35)]"
              aria-hidden="true"
            />
          )}
          {status === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white bg-slate-900/90 text-sm">
              <Camera className="h-7 w-7 opacity-80" />
              <span>Opening camera…</span>
            </div>
          )}
          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center p-5 text-white bg-slate-900/95 text-xs">
              <AlertCircle className="h-7 w-7 text-amber-400" />
              <p className="leading-relaxed text-slate-200">{errorMsg}</p>
            </div>
          )}
        </div>

        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handlePhotoUpload}
          className="hidden"
        />

        {status !== 'error' && errorMsg && (
          <p role="alert" className="text-xs font-medium text-rose-600 text-center">
            {errorMsg}
          </p>
        )}
      </div>
    </Modal>
  );
}
