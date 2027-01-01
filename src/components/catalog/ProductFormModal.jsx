import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { Modal, Input, Label, Button } from '../ui';
import { isValidHttpUrl, normalizePrice } from '../../lib/catalog';
import {
  calculateMarginPercent,
  calculateProfit,
  formatCurrency,
} from '../../utils/format';
import { cn } from '../../utils/cn';

const EMOJI_PRESETS = [
  '🛍️',
  '🪁',
  '🧵',
  '🪵',
  '🌾',
  '🛢️',
  '🧂',
  '🧼',
  '✨',
  '🎆',
  '🧨',
  '🚀',
  '📦',
  '🎁',
  '🏷️',
  '🍵',
  '☕',
  '🥤',
  '🥪',
  '🥟',
];

export function ProductFormModal({
  open,
  onClose,
  onSubmit,
  currency = 'INR',
  initialProduct = null,
  saving = false,
}) {
  const isEditing = Boolean(initialProduct);
  const addAnotherRef = useRef(false);
  const nameInputRef = useRef(null);

  const [name, setName] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [inStock, setInStock] = useState(true);
  const [icon, setIcon] = useState('🛍️');
  const [imageUrl, setImageUrl] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initialProduct) {
      setName(initialProduct.name || '');
      setSellingPrice(String(initialProduct.selling_price ?? ''));
      setCostPrice(
        initialProduct.cost_price !== undefined &&
          initialProduct.cost_price !== null
          ? String(initialProduct.cost_price)
          : ''
      );
      setInStock(Boolean(initialProduct.in_stock));
      setIcon(initialProduct.icon || '🛍️');
      setImageUrl(initialProduct.image_url || '');
      setShowMore(Boolean(initialProduct.image_url));
    } else {
      setName('');
      setSellingPrice('');
      setCostPrice('');
      setInStock(true);
      setIcon('🛍️');
      setImageUrl('');
      setShowMore(false);
    }
    setImageFailed(false);
    setError('');
  }, [open, initialProduct]);

  const parsedCost = costPrice.trim() === '' ? 0 : Number(costPrice);
  const parsedSell = sellingPrice.trim() === '' ? 0 : Number(sellingPrice);
  const hasValidPrices =
    Number.isFinite(parsedCost) &&
    Number.isFinite(parsedSell) &&
    parsedCost >= 0 &&
    parsedSell >= 0;

  const profit = hasValidPrices ? calculateProfit(parsedSell, parsedCost) : 0;
  const margin = hasValidPrices ? calculateMarginPercent(parsedSell, parsedCost) : 0;
  const showPreviewImage =
    imageUrl.trim() && isValidHttpUrl(imageUrl) && !imageFailed;

  const submitForm = async (keepOpen) => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter a product name.');
      return;
    }
    if (sellingPrice.trim() === '') {
      setError('Enter the selling price.');
      return;
    }
    const sell = normalizePrice(sellingPrice);
    const cost = costPrice.trim() === '' ? 0 : normalizePrice(costPrice);
    if (sell === null) {
      setError('Selling price must be 0 or higher.');
      return;
    }
    if (cost === null) {
      setError('Cost price must be 0 or higher.');
      return;
    }
    const cleanUrl = imageUrl.trim();
    if (!isValidHttpUrl(cleanUrl)) {
      setError('Photo URL must start with http:// or https://');
      return;
    }

    setError('');
    try {
      await onSubmit(
        {
          id: initialProduct?.id,
          name: trimmedName,
          costPrice: cost,
          sellingPrice: sell,
          inStock,
          icon: icon.trim() || '🛍️',
          imageUrl: cleanUrl || null,
        },
        { addAnother: keepOpen }
      );
      if (keepOpen && !isEditing) {
        setName('');
        setSellingPrice('');
        setCostPrice('');
        setImageUrl('');
        setInStock(true);
        setImageFailed(false);
        window.setTimeout(() => nameInputRef.current?.focus(), 40);
      }
    } catch (err) {
      setError(err.message || 'Could not save product.');
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const keepOpen = addAnotherRef.current;
    addAnotherRef.current = false;
    submitForm(keepOpen);
  };

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={isEditing ? 'Edit Product' : 'Add Product'}
      description="Just enter the item name and selling price — no category needed."
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </Button>
          {!isEditing && (
            <Button
              type="submit"
              form="product-form"
              variant="outline"
              size="sm"
              loading={saving}
              onClick={() => {
                addAnotherRef.current = true;
              }}
            >
              Save &amp; Add Another
            </Button>
          )}
          <Button
            type="submit"
            form="product-form"
            size="sm"
            loading={saving}
            onClick={() => {
              addAnotherRef.current = false;
            }}
          >
            {isEditing ? 'Save Changes' : 'Save Product'}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="product-name" required>
            Product Name
          </Label>
          <Input
            ref={nameInputRef}
            id="product-name"
            placeholder="e.g. Fighter Kite, Sugar 1kg, Sparklers"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            maxLength={120}
            autoFocus
            disabled={saving}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="product-sell" required>
              Selling Price
            </Label>
            <Input
              id="product-sell"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0"
              value={sellingPrice}
              onChange={(e) => {
                setSellingPrice(e.target.value);
                setError('');
              }}
              disabled={saving}
              className="tabular-nums"
            />
          </div>

          <div>
            <Label htmlFor="product-cost">Cost Price (optional)</Label>
            <Input
              id="product-cost"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              disabled={saving}
              className="tabular-nums"
            />
          </div>
        </div>

        {/* Profit preview when cost & sell are entered */}
        {sellingPrice.trim() !== '' && costPrice.trim() !== '' && (
          <div
            className={cn(
              'rounded-xl border p-3 flex items-center justify-between gap-3',
              profit < 0
                ? 'bg-rose-50 border-rose-200'
                : 'bg-slate-50 border-slate-200'
            )}
          >
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Profit per Unit
              </div>
              <div
                className={cn(
                  'text-sm font-semibold tabular-nums',
                  profit < 0
                    ? 'text-rose-700'
                    : profit > 0
                      ? 'text-emerald-700'
                      : 'text-slate-700'
                )}
              >
                {formatCurrency(profit, currency)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-medium text-slate-500">Margin</div>
              <div
                className={cn(
                  'text-sm font-semibold tabular-nums',
                  margin < 0
                    ? 'text-rose-700'
                    : margin > 0
                      ? 'text-emerald-700'
                      : 'text-slate-700'
                )}
              >
                {margin}%
              </div>
            </div>
          </div>
        )}

        {sellingPrice.trim() !== '' && costPrice.trim() !== '' && profit < 0 && (
          <p className="text-xs text-rose-700 flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            Selling price is below cost price.
          </p>
        )}

        {/* Availability Toggle */}
        <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-900">
              In Stock (Show to customers)
            </div>
            <div className="text-xs text-slate-500">
              Turn off when sold out.
            </div>
          </div>
          <input
            type="checkbox"
            checked={inStock}
            onChange={(e) => setInStock(e.target.checked)}
            disabled={saving}
            className="h-5 w-5 rounded border-slate-300 text-brand-700 focus:ring-brand-600"
          />
        </label>

        {/* Optional Icon / Photo URL */}
        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setShowMore((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-medium text-slate-600 hover:text-slate-900 py-1"
          >
            <span>Optional: Icon ({icon}) &amp; Photo URL</span>
            {showMore ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {showMore && (
            <div className="mt-3 space-y-3.5">
              <div>
                <Label htmlFor="product-icon">Icon</Label>
                <div className="flex items-center gap-2 mb-2">
                  <Input
                    id="product-icon"
                    value={icon}
                    onChange={(e) => setIcon(e.target.value.slice(0, 16))}
                    maxLength={16}
                    disabled={saving}
                    className="w-16 text-center text-lg"
                    aria-label="Custom emoji icon"
                  />
                  <span className="text-xs text-slate-500">
                    Fastest on mobile connections.
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {EMOJI_PRESETS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setIcon(emoji)}
                      disabled={saving}
                      aria-label={`Choose ${emoji}`}
                      className={cn(
                        'h-9 w-9 rounded-lg border text-lg flex items-center justify-center transition-colors',
                        icon === emoji
                          ? 'bg-brand-50 border-brand-400'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      )}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <Label htmlFor="product-image-url">Photo URL (HTTPS only)</Label>
                <div className="flex items-center gap-2.5">
                  <Input
                    id="product-image-url"
                    type="url"
                    placeholder="https://example.com/item.jpg"
                    value={imageUrl}
                    onChange={(e) => {
                      setImageUrl(e.target.value);
                      setImageFailed(false);
                    }}
                    disabled={saving}
                  />
                  {showPreviewImage && (
                    <img
                      src={imageUrl.trim()}
                      alt=""
                      onError={() => setImageFailed(true)}
                      className="h-11 w-11 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-rose-600">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
