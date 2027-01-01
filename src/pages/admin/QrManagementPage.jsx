import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Smartphone,
  Copy,
  Download,
  FileText,
  Link2,
  Trash2,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Input,
  Label,
  Button,
  Badge,
  Modal,
} from '../../components/ui';
import {
  downloadMenuQrPng,
  downloadMenuQrPdf,
} from '../../utils/qrPosterPdf';
import { savePaymentQrConfig } from '../../lib/qrAssets';
import { useAuthStore } from '../../store/useAuthStore';
import { env } from '../../config/env';
import { ROUTES } from '../../config/constants';

export default function QrManagementPage() {
  const shopContext = useAuthStore((s) => s.shopContext);
  const fetchShopContext = useAuthStore((s) => s.fetchShopContext);
  const isAdmin = useAuthStore((s) => s.isAdminRole());
  const shopId = shopContext?.shop_id;
  const shopName = shopContext?.shop_name || env.appName;
  const shopSlug = shopContext?.shop_slug || env.shopSlug;
  const paymentQrUrl = shopContext?.payment_qr_url || '';
  const savedUpiId = shopContext?.upi_id || '';

  // Every shop — including default — gets its own isolated QR URL (/s/<slug>)
  const shopPath = shopSlug ? ROUTES.shopMenu(shopSlug) : ROUTES.HOME;
  const menuUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${shopPath}`
      : shopPath;
  const previewCanvasRef = useRef(null);
  const [exportingPng, setExportingPng] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const [urlInput, setUrlInput] = useState(paymentQrUrl);
  const [upiInput, setUpiInput] = useState(savedUpiId);
  const [savingUrl, setSavingUrl] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeModalOpen, setRemoveModalOpen] = useState(false);
  const [previewBroken, setPreviewBroken] = useState(false);

  useEffect(() => {
    setUrlInput(paymentQrUrl);
    setUpiInput(savedUpiId);
    setPreviewBroken(false);
  }, [paymentQrUrl, savedUpiId]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !menuUrl) return;
    try {
      const maybePromise = QRCode.toCanvas(canvas, menuUrl, {
        width: 240,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // Ignore synchronous canvas errors so the page remains usable
    }
  }, [menuUrl]);

  const handleCopyMenuUrl = async () => {
    try {
      await navigator.clipboard.writeText(menuUrl);
      toast.success('Menu URL copied');
    } catch {
      toast.error('Could not copy URL.');
    }
  };

  const handleDownloadPng = async () => {
    setExportingPng(true);
    try {
      await downloadMenuQrPng({ url: menuUrl, shopName, slug: shopSlug });
      toast.success('Menu QR PNG downloaded');
    } catch (err) {
      toast.error(err.message || 'PNG download failed.');
    } finally {
      setExportingPng(false);
    }
  };

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    try {
      await downloadMenuQrPdf({ url: menuUrl, shopName, slug: shopSlug });
      toast.success('Printable Menu QR PDF downloaded');
    } catch (err) {
      toast.error(err.message || 'PDF download failed.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSaveUrl = async (event) => {
    event.preventDefault();
    if (!shopId || !isAdmin) return;
    const trimmedUrl = urlInput.trim();
    const trimmedUpi = upiInput.trim();
    if (!trimmedUrl && !trimmedUpi) {
      toast.error('Enter a UPI ID, a Payment QR URL, or click Remove.');
      return;
    }

    setSavingUrl(true);
    try {
      await savePaymentQrConfig({ url: trimmedUrl, upiId: trimmedUpi });
      await fetchShopContext();
      toast.success('Payment details saved');
    } catch (err) {
      toast.error(err.message || 'Failed to save payment details.');
    } finally {
      setSavingUrl(false);
    }
  };

  const handleRemovePaymentQr = async () => {
    if (!shopId || !isAdmin) return;
    setRemoving(true);
    try {
      await savePaymentQrConfig({ url: null, upiId: null });
      await fetchShopContext();
      setRemoveModalOpen(false);
      toast.success('Payment QR & UPI ID removed');
    } catch (err) {
      toast.error(err.message || 'Failed to remove payment details.');
    } finally {
      setRemoving(false);
    }
  };

  const busy = savingUrl || removing;

  return (
    <div>
      <PageHeader
        title="QR Management"
        description="Customer Menu QR and Shop Payment QR are managed completely separately."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-brand-50 border border-brand-100 text-brand-700 flex items-center justify-center shrink-0">
                  <QrCode className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle>Customer Menu QR</CardTitle>
                  <CardDescription>
                    Customers scanning this QR see only {shopName} items.
                  </CardDescription>
                </div>
              </div>
              <Badge tone="primary">Ordering</Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col items-center text-center">
              <div className="text-sm font-semibold text-slate-900 mb-0.5">
                {shopName}
              </div>
              <div className="text-[11px] font-semibold tracking-wider text-brand-700 uppercase mb-3">
                Scan to Order
              </div>
              <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-card">
                <canvas
                  ref={previewCanvasRef}
                  aria-label="Customer menu QR code preview"
                  className="block w-[200px] h-[200px] sm:w-[220px] sm:h-[220px]"
                />
              </div>
              <code className="mt-3 text-[11px] text-slate-600 bg-white border border-slate-200 px-2.5 py-1 rounded-md break-all max-w-full">
                {menuUrl}
              </code>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" size="sm" loading={exportingPng} onClick={handleDownloadPng}>
                <Download className="h-4 w-4" />
                Download PNG
              </Button>
              <Button variant="outline" size="sm" loading={exportingPdf} onClick={handleDownloadPdf}>
                <FileText className="h-4 w-4" />
                Printable PDF
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" fullWidth onClick={handleCopyMenuUrl}>
                <Copy className="h-4 w-4" />
                Copy Menu URL
              </Button>
              <a href={shopPath} target="_blank" rel="noopener noreferrer" className="shrink-0">
                <Button variant="secondary" size="sm">
                  <ExternalLink className="h-4 w-4" />
                  Open
                </Button>
              </a>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle>Shop Payment QR</CardTitle>
                  <CardDescription>
                    UPI / Payment QR shown on order tracking &amp; counter billing.
                  </CardDescription>
                </div>
              </div>
              <Badge tone="neutral">Payments</Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {!isAdmin && (
              <div className="rounded-lg bg-slate-100 border border-slate-200 p-3 text-xs text-slate-600 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-slate-500 shrink-0" />
                Only owner or admin accounts can update the Payment QR.
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col items-center text-center min-h-[248px] justify-center">
              {paymentQrUrl && !previewBroken ? (
                <>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-card">
                    <img
                      src={paymentQrUrl}
                      alt="Shop payment QR code"
                      onError={() => setPreviewBroken(true)}
                      className="w-[200px] h-[200px] sm:w-[220px] sm:h-[220px] object-contain"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-3 max-w-xs">
                    Display only — confirm payment received before marking an order Paid.
                  </p>
                </>
              ) : (
                <div className="py-6">
                  <div className="h-12 w-12 rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto mb-3">
                    <Smartphone className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-medium text-slate-700">
                    {previewBroken ? 'Could not load Payment QR image' : 'No Payment QR configured'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs">
                    Paste a hosted HTTPS image URL for your UPI QR below (Base64 is never stored in Neon PostgreSQL).
                  </p>
                </div>
              )}
            </div>

            {isAdmin && (
              <form onSubmit={handleSaveUrl} className="space-y-3">
                <div>
                  <Label htmlFor="payment-upi-id" className="text-xs mb-1">
                    UPI ID (Lets customers tap QR on phone to open GPay / PhonePe)
                  </Label>
                  <Input
                    id="payment-upi-id"
                    type="text"
                    placeholder="shopname@okicici"
                    value={upiInput}
                    onChange={(e) => setUpiInput(e.target.value)}
                    disabled={busy}
                  />
                </div>
                <div>
                  <Label htmlFor="payment-qr-url" className="text-xs mb-1">
                    Payment QR Image URL (HTTPS)
                  </Label>
                  <Input
                    id="payment-qr-url"
                    type="url"
                    placeholder="https://example.com/upi-qr.png"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    disabled={busy}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" variant="primary" size="md" loading={savingUrl} disabled={busy}>
                    <Link2 className="h-4 w-4" />
                    Save Payment Info
                  </Button>
                  {(paymentQrUrl || savedUpiId) && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => setRemoveModalOpen(true)}
                      className="text-rose-600 border-rose-200 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                      Remove
                    </Button>
                  )}
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>

      <Modal
        open={removeModalOpen}
        onClose={() => !removing && setRemoveModalOpen(false)}
        title="Remove Shop Payment QR?"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={removing} onClick={() => setRemoveModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" loading={removing} onClick={handleRemovePaymentQr}>
              Remove QR
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-2.5 text-sm text-slate-600">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <p>
            Clears the Payment QR from order tracking and billing. Your Menu QR is unaffected.
          </p>
        </div>
      </Modal>
    </div>
  );
}
