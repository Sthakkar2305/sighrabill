import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button, Badge } from '../ui';
import { formatCurrency } from '../../utils/format';
import { MAX_ITEM_QUANTITY } from '../../config/constants';
import { cn } from '../../utils/cn';

function ItemVisual({ icon, imageUrl, unavailable }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [imageUrl]);

  if (imageUrl && !broken) {
    return (
      <img
        src={imageUrl}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className={cn(
          'h-16 w-16 rounded-xl object-cover border border-slate-200 bg-slate-50 shrink-0',
          unavailable && 'grayscale opacity-60'
        )}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        'h-16 w-16 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-2xl shrink-0 select-none',
        unavailable && 'grayscale opacity-60'
      )}
    >
      {icon || '🍽️'}
    </div>
  );
}

export function CustomerMenuItemCard({
  item,
  quantity = 0,
  currency = 'INR',
  shopOpen = true,
  onAdd,
  onIncrement,
  onDecrement,
}) {
  const unavailable = !item.in_stock;
  const orderingDisabled = unavailable || !shopOpen;

  return (
    <article
      className={cn(
        'bg-white border border-slate-200 rounded-xl p-3.5 shadow-card flex items-center gap-3.5 transition-colors',
        unavailable && 'bg-slate-50/70'
      )}
    >
      <ItemVisual
        icon={item.icon}
        imageUrl={item.image_url}
        unavailable={unavailable}
      />

      <div className="flex-1 min-w-0">
        <h3
          className={cn(
            'text-sm sm:text-[15px] font-semibold leading-snug truncate',
            unavailable ? 'text-slate-500' : 'text-slate-900'
          )}
        >
          {item.name}
        </h3>
        <div className="mt-1 flex items-center gap-2 flex-wrap">
          <span
            className={cn(
              'text-sm font-semibold tabular-nums',
              unavailable ? 'text-slate-400' : 'text-slate-900'
            )}
          >
            {formatCurrency(item.selling_price, currency)}
          </span>
          {unavailable && <Badge tone="neutral">Out of Stock</Badge>}
        </div>
      </div>

      <div className="shrink-0">
        {unavailable ? (
          <Button variant="secondary" size="sm" disabled className="min-w-[74px]">
            Sold Out
          </Button>
        ) : quantity > 0 ? (
          <div
            className="inline-flex items-center rounded-lg border border-brand-200 bg-brand-50 overflow-hidden"
            role="group"
            aria-label={`Quantity controls for ${item.name}`}
          >
            <button
              type="button"
              onClick={() => onDecrement(item.id)}
              aria-label={`Remove one ${item.name}`}
              className="h-10 w-10 inline-flex items-center justify-center text-brand-800 hover:bg-brand-100 active:bg-brand-200 transition-colors"
            >
              <Minus className="h-4 w-4" strokeWidth={2.2} />
            </button>
            <span className="min-w-[28px] text-center text-sm font-semibold text-brand-900 tabular-nums select-none">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => onIncrement(item.id)}
              disabled={quantity >= MAX_ITEM_QUANTITY || !shopOpen}
              aria-label={`Add one more ${item.name}`}
              className="h-10 w-10 inline-flex items-center justify-center text-brand-800 hover:bg-brand-100 active:bg-brand-200 disabled:opacity-40 transition-colors"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} />
            </button>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={orderingDisabled}
            onClick={() => onAdd(item)}
            className="min-w-[74px] h-10 font-semibold"
          >
            <Plus className="h-4 w-4" />
            Add
          </Button>
        )}
      </div>
    </article>
  );
}
