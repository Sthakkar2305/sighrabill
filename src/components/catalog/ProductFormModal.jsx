import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Modal, Input, Select, Label, Button } from '../ui';
import { isValidHttpUrl, normalizePrice } from '../../lib/catalog';
import {
  calculateMarginPercent,
  calculateProfit,
  formatCurrency,
} from '../../utils/format';
import { cn } from '../../utils/cn';

const EMOJI_PRESETS = [
  '🪁',
  '🧵',
  '🪵',
  '🛍️',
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
  categories = [],
  currency = 'INR',
  initialProduct = null,
  saving = false,
}) {
  const isEditing = Boolean(initialProduct);

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [inStock, setInStock] = useState(true);
  const [icon, setIcon] = useState('🛍️');
  const [imageUrl, setImageUrl] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initialProduct) {
      setName(initialProduct.name || '');
      setCategoryId(initialProduct.category_id || categories[0]?.id || '');
      setCostPrice(String(initialProduct.cost_price ?? ''));
      setSellingPrice(String(initialProduct.selling_price ?? ''));
      setInStock(Boolean(initialProduct.in_stock));
      setIcon(initialProduct.icon || '🛍️');
      setImageUrl(initialProduct.image_url || '');
    } else {
      setName('');
      setCategoryId(categories[0]?.id || '');
      setCostPrice('');
      setSellingPrice('');
      setInStock(true);
      setIcon('🛍️');
      setImageUrl('');
    }
    setImageFailed(false);
    setError('');
  }, [open, initialProduct, categories]);

  const parsedCost = costPrice === '' ? 0 : Number(costPrice);
  const parsedSell = sellingPrice === '' ? 0 : Number(sellingPrice);
  const hasValidPrices =
    Number.isFinite(parsedCost) &&
    Number.isFinite(parsedSell) &&
    parsedCost >= 0 &&
    parsedSell >= 0;

  const profit = hasValidPrices ? calculateProfit(parsedSell, parsedCost) : 0;
  const margin = hasValidPrices ? calculateMarginPercent(parsedSell, parsedCost) : 0;
  const showPreviewImage =
    imageUrl.trim() && isValidHttpUrl(imageUrl) && !imageFailed;

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Product name is required.');
      return;
    }
    if (!categoryId) {
      setError('Please select a category.');
      return;
    }
    const cost = normalizePrice(costPrice);
    const sell = normalizePrice(sellingPrice);
    if (cost === null) {
      setError('Purchase/cost price must be 0 or higher.');
      return;
    }
    if (sell === null) {
      setError('Selling price must be 0 or higher.');
      return;
    }
    const cleanUrl = imageUrl.trim();
    if (!isValidHttpUrl(cleanUrl)) {
      setError('Image URL must start with http:// or https:// (no Base64 data URIs).');
      return;
    }

    setError('');
    try {
      await onSubmit({
        id: initialProduct?.id,
        categoryId,
        name: trimmedName,
        costPrice: cost,
        sellingPrice: sell,
        inStock,
        icon: icon.trim() || '🛍️',
        imageUrl: cleanUrl || null,
      });
    } catch (err) {
      setError(err.message || 'Could not save product.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={isEditing ? 'Edit Product' : 'Add Product'}
      description="Changes apply to new orders only — historical order profits remain unchanged."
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
          <Button
            type="submit"
            form="product-form"
            size="sm"
            loading={saving}
          >
            {isEditing ? 'Save Changes' : 'Add Product'}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <Label htmlFor="product-name" required>
              Product Name
            </Label>
            <Input
              id="product-name"
              placeholder="e.g. Masala Tea"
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

          <div className="sm:col-span-2">
            <Label htmlFor="product-category" required>
              Category
            </Label>
            <Select
              id="product-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              disabled={saving}
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="product-cost" required>
              Purchase / Cost Price
            </Label>
            <Input
              id="product-cost"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              disabled={saving}
              className="tabular-nums"
            />
          </div>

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
              placeholder="0.00"
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              disabled={saving}
              className="tabular-nums"
            />
          </div>
        </div>

        {/* Live Profit & Margin preview */}
        <div
          className={cn(
            'rounded-xl border p-3.5 flex items-center justify-between gap-3',
            profit < 0
              ? 'bg-rose-50 border-rose-200'
              : 'bg-slate-50 border-slate-200'
          )}
        >
          <div>
            <div className="text-xs font-medium text-slate-500">
              Profit per Unit
            </div>
            <div
              className={cn(
                'text-base font-semibold tabular-nums mt-0.5',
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
            <div className="text-xs font-medium text-slate-500">Margin</div>
            <div
              className={cn(
                'text-base font-semibold tabular-nums mt-0.5',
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

        {profit < 0 && (
          <p className="text-xs text-rose-700 flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            Selling price is below cost price — each unit sold will record a loss.
          </p>
        )}

        {/* Emoji Icon Picker */}
        <div>
          <Label htmlFor="product-icon">Emoji Icon</Label>
          <div className="flex items-center gap-2 mb-2">
            <Input
              id="product-icon"
              value={icon}
              onChange={(e) => setIcon(e.target.value.slice(0, 16))}
              maxLength={16}
              disabled={saving}
              className="w-20 text-center text-lg"
              aria-label="Custom emoji icon"
            />
            <span className="text-xs text-slate-500">
              Recommended for fastest 4G menu loading (zero storage cost).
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

        {/* Optional Hosted Image URL */}
        <div>
          <Label htmlFor="product-image-url">Optional Image URL</Label>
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
          <p className="mt-1 text-xs text-slate-500">
            External HTTPS URL only. Images are never stored as Base64 in PostgreSQL.
          </p>
        </div>

        {/* Availability Toggle */}
        <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-900">
              Available in Stock
            </div>
            <div className="text-xs text-slate-500">
              Out-of-stock products cannot be ordered by customers.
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

        {error && (
          <p role="alert" className="text-xs font-medium text-rose-600">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
