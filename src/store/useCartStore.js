import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { env } from '../config/env';
import { MAX_ITEM_QUANTITY } from '../config/constants';

export function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

const STORAGE_KEY = 'kite_shop_carts_v2';

function getBucket(state, slug) {
  return (
    state.cartsByShop[slug] || {
      items: [],
      idempotencyKey: null,
    }
  );
}

export const useCartStore = create(
  persist(
    (set, get) => ({
      activeShopSlug: env.shopSlug,
      cartsByShop: {},
      customerName: '',
      customerPhone: '',

      // Keep top-level getters aligned via helper
      setActiveShopSlug: (slug) => {
        const clean = (slug || env.shopSlug).trim();
        if (get().activeShopSlug === clean) return;
        set({ activeShopSlug: clean });
      },

      addItem: (product) => {
        if (!product || !product.in_stock) return;
        const unitPrice = Number(product.selling_price) || 0;
        const slug = get().activeShopSlug;
        set((state) => {
          const bucket = getBucket(state, slug);
          const existing = bucket.items.find((i) => i.itemId === product.id);
          const idempotencyKey =
            bucket.idempotencyKey || generateIdempotencyKey();

          const nextItems = existing
            ? bucket.items.map((i) =>
                i.itemId === product.id
                  ? {
                      ...i,
                      name: product.name,
                      icon: product.icon || '🛍️',
                      unitPrice,
                      quantity: Math.min(MAX_ITEM_QUANTITY, i.quantity + 1),
                      available: true,
                    }
                  : i
              )
            : [
                ...bucket.items,
                {
                  itemId: product.id,
                  name: product.name,
                  icon: product.icon || '🛍️',
                  unitPrice,
                  quantity: 1,
                  available: true,
                },
              ];

          return {
            cartsByShop: {
              ...state.cartsByShop,
              [slug]: { items: nextItems, idempotencyKey },
            },
          };
        });
      },

      incrementItem: (itemId) => {
        const slug = get().activeShopSlug;
        set((state) => {
          const bucket = getBucket(state, slug);
          return {
            cartsByShop: {
              ...state.cartsByShop,
              [slug]: {
                ...bucket,
                items: bucket.items.map((i) =>
                  i.itemId === itemId
                    ? { ...i, quantity: Math.min(MAX_ITEM_QUANTITY, i.quantity + 1) }
                    : i
                ),
              },
            },
          };
        });
      },

      decrementItem: (itemId) => {
        const slug = get().activeShopSlug;
        set((state) => {
          const bucket = getBucket(state, slug);
          const nextItems = bucket.items
            .map((i) =>
              i.itemId === itemId ? { ...i, quantity: i.quantity - 1 } : i
            )
            .filter((i) => i.quantity > 0);
          return {
            cartsByShop: {
              ...state.cartsByShop,
              [slug]: {
                items: nextItems,
                idempotencyKey: nextItems.length === 0 ? null : bucket.idempotencyKey,
              },
            },
          };
        });
      },

      removeItem: (itemId) => {
        const slug = get().activeShopSlug;
        set((state) => {
          const bucket = getBucket(state, slug);
          const nextItems = bucket.items.filter((i) => i.itemId !== itemId);
          return {
            cartsByShop: {
              ...state.cartsByShop,
              [slug]: {
                items: nextItems,
                idempotencyKey: nextItems.length === 0 ? null : bucket.idempotencyKey,
              },
            },
          };
        });
      },

      setCustomerDetails: ({ name, phone }) => {
        set((state) => ({
          customerName: name !== undefined ? name : state.customerName,
          customerPhone: phone !== undefined ? phone : state.customerPhone,
        }));
      },

      ensureIdempotencyKey: () => {
        const slug = get().activeShopSlug;
        const bucket = getBucket(get(), slug);
        if (bucket.idempotencyKey) return bucket.idempotencyKey;
        const created = generateIdempotencyKey();
        set((state) => ({
          cartsByShop: {
            ...state.cartsByShop,
            [slug]: { ...bucket, idempotencyKey: created },
          },
        }));
        return created;
      },

      clearCart: () => {
        const slug = get().activeShopSlug;
        set((state) => ({
          cartsByShop: {
            ...state.cartsByShop,
            [slug]: { items: [], idempotencyKey: null },
          },
        }));
      },

      reconcileWithMenu: (liveItems, targetSlug) => {
        const slug = (targetSlug || get().activeShopSlug).trim();
        const bucket = getBucket(get(), slug);
        if (bucket.items.length === 0) {
          return { removed: 0, markedUnavailable: 0, priceUpdated: 0 };
        }

        const liveMap = new Map(liveItems.map((row) => [row.id, row]));
        let removed = 0;
        let markedUnavailable = 0;
        let priceUpdated = 0;
        const nextItems = [];

        for (const entry of bucket.items) {
          const live = liveMap.get(entry.itemId);
          if (!live) {
            removed += 1;
            continue;
          }
          const livePrice = Number(live.selling_price) || 0;
          const liveAvailable = Boolean(live.in_stock);

          if (livePrice !== entry.unitPrice) priceUpdated += 1;
          if (!liveAvailable && entry.available) markedUnavailable += 1;

          nextItems.push({
            ...entry,
            name: live.name,
            icon: live.icon || '🛍️',
            unitPrice: livePrice,
            available: liveAvailable,
          });
        }

        set((state) => ({
          cartsByShop: {
            ...state.cartsByShop,
            [slug]: {
              items: nextItems,
              idempotencyKey: nextItems.length === 0 ? null : bucket.idempotencyKey,
            },
          },
        }));

        return { removed, markedUnavailable, priceUpdated };
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => window.localStorage),
      partialize: (state) => ({
        cartsByShop: state.cartsByShop,
        customerName: state.customerName,
        customerPhone: state.customerPhone,
      }),
    }
  )
);

const EMPTY_ITEMS = [];
export function selectActiveCartItems(state) {
  return state.cartsByShop[state.activeShopSlug]?.items || EMPTY_ITEMS;
}

export function selectCartSummary(items) {
  let count = 0;
  let subtotal = 0;
  let hasUnavailable = false;
  for (const item of items) {
    count += item.quantity;
    subtotal += (Number(item.unitPrice) || 0) * item.quantity;
    if (item.available === false) hasUnavailable = true;
  }
  return {
    count,
    subtotal: Number(subtotal.toFixed(2)),
    hasUnavailable,
  };
}
