import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  Plus,
  Search,
  Pencil,
  Trash2,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  Tags,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  CardHeader,
  CardContent,
  Input,
  Select,
  Button,
  Badge,
  EmptyState,
  Skeleton,
  Modal,
} from '../../components/ui';
import { ProductFormModal } from '../../components/catalog/ProductFormModal';
import {
  fetchCategories,
  fetchItems,
  createItem,
  updateItem,
  toggleItemStock,
  deleteItem,
} from '../../lib/catalog';
import { useAuthStore } from '../../store/useAuthStore';
import { ROUTES } from '../../config/constants';
import {
  calculateMarginPercent,
  calculateProfit,
  formatCurrency,
  formatDateTime,
} from '../../utils/format';
import { cn } from '../../utils/cn';

function ProductThumb({ icon, imageUrl }) {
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
        className="h-10 w-10 rounded-lg object-cover border border-slate-200 bg-slate-50 shrink-0"
      />
    );
  }

  return (
    <div
      className="h-10 w-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-lg shrink-0 select-none"
      aria-hidden="true"
    >
      {icon || '🍽️'}
    </div>
  );
}

function StockToggle({ inStock, disabled, onClick, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={inStock}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-2.5 h-8 text-xs font-medium transition-colors whitespace-nowrap',
        'disabled:opacity-50 disabled:pointer-events-none',
        inStock
          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
          : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
      )}
    >
      <span
        className={cn(
          'h-2 w-2 rounded-full shrink-0',
          inStock ? 'bg-emerald-600' : 'bg-slate-400'
        )}
        aria-hidden="true"
      />
      {inStock ? 'In Stock' : 'Out of Stock'}
    </button>
  );
}

export default function ProductsPage() {
  const shopContext = useAuthStore((s) => s.shopContext);
  const isAdmin = useAuthStore((s) => s.isAdminRole());
  const shopId = shopContext?.shop_id;
  const currency = shopContext?.currency || 'INR';
  const timezone = shopContext?.timezone;

  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [saving, setSaving] = useState(false);

  const [togglingIds, setTogglingIds] = useState(() => new Set());
  const [deletingProduct, setDeletingProduct] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    try {
      const [cats, prods] = await Promise.all([
        fetchCategories(shopId),
        fetchItems(shopId),
      ]);
      setCategories(cats);
      setItems(prods);
    } catch (err) {
      setError(err.message || 'Could not load products.');
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const categoryMap = useMemo(() => {
    const map = new Map();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const stats = useMemo(() => {
    let inStockCount = 0;
    for (const item of items) {
      if (item.in_stock) inStockCount += 1;
    }
    return {
      total: items.length,
      inStock: inStockCount,
      outOfStock: items.length - inStockCount,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category_id !== categoryFilter) {
        return false;
      }
      if (stockFilter === 'IN_STOCK' && !item.in_stock) return false;
      if (stockFilter === 'OUT_OF_STOCK' && item.in_stock) return false;
      if (!q) return true;
      const catName = (categoryMap.get(item.category_id) || '').toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().startsWith(q) ||
        catName.includes(q)
      );
    });
  }, [items, search, categoryFilter, stockFilter, categoryMap]);

  const openAddModal = () => {
    if (categories.length === 0) {
      toast.error('Create a category first before adding products.');
      return;
    }
    setEditingProduct(null);
    setFormOpen(true);
  };

  const openEditModal = (item) => {
    setEditingProduct(item);
    setFormOpen(true);
  };

  const handleSaveProduct = async (payload) => {
    if (!shopId || !isAdmin) return;
    setSaving(true);
    try {
      if (payload.id) {
        const updated = await updateItem({ shopId, ...payload });
        setItems((prev) =>
          prev
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
        toast.success('Product updated');
      } else {
        const created = await createItem({ shopId, ...payload });
        setItems((prev) =>
          [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
        );
        toast.success('Product added');
      }
      setFormOpen(false);
      setEditingProduct(null);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStock = async (item) => {
    if (!shopId || !isAdmin || togglingIds.has(item.id)) return;
    setTogglingIds((prev) => new Set(prev).add(item.id));
    try {
      const updated = await toggleItemStock({
        shopId,
        id: item.id,
        inStock: !item.in_stock,
      });
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, in_stock: updated.in_stock, updated_at: updated.updated_at }
            : row
        )
      );
      toast.success(
        updated.in_stock
          ? `${item.name} marked In Stock`
          : `${item.name} marked Out of Stock`
      );
    } catch (err) {
      toast.error(err.message || 'Could not update stock status.');
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleDeleteProduct = async () => {
    if (!shopId || !deletingProduct || !isAdmin) return;
    setDeleting(true);
    try {
      await deleteItem({ shopId, id: deletingProduct.id });
      setItems((prev) => prev.filter((row) => row.id !== deletingProduct.id));
      toast.success('Product deleted');
      setDeletingProduct(null);
    } catch (err) {
      toast.error(err.message || 'Could not delete product.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Products & Inventory"
        description={
          shopContext?.shop_name
            ? `Manage prices, profit margins, and stock for ${shopContext.shop_name}.`
            : 'Manage prices, profit margins, and stock availability.'
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={loadData}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            {isAdmin && (
              <Button size="sm" onClick={openAddModal}>
                <Plus className="h-4 w-4" />
                Add Product
              </Button>
            )}
          </>
        }
      />

      {!isAdmin && (
        <div className="mb-4 rounded-xl bg-slate-100 border border-slate-200 px-4 py-3 text-xs text-slate-600 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-slate-500 shrink-0" />
          Read-only view. Only owner or admin accounts can modify products or stock.
        </div>
      )}

      {!loading && !error && (
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4 mb-4">
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="text-[11px] sm:text-xs text-slate-500 truncate">
                Total Products
              </div>
              <div className="text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums mt-0.5">
                {stats.total}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="text-[11px] sm:text-xs text-slate-500 truncate">
                In Stock
              </div>
              <div className="text-lg sm:text-2xl font-semibold text-emerald-700 tabular-nums mt-0.5">
                {stats.inStock}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="text-[11px] sm:text-xs text-slate-500 truncate">
                Out of Stock
              </div>
              <div className="text-lg sm:text-2xl font-semibold text-slate-600 tabular-nums mt-0.5">
                {stats.outOfStock}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Card className="mb-4">
        <CardHeader className="border-b-0">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-6">
              <Input
                leftIcon={Search}
                placeholder="Search by product name, ID, or category…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search products"
              />
            </div>
            <div className="sm:col-span-3">
              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
              >
                <option value="ALL">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-3">
              <Select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
                aria-label="Filter by stock status"
              >
                <option value="ALL">All Stock</option>
                <option value="IN_STOCK">In Stock</option>
                <option value="OUT_OF_STOCK">Out of Stock</option>
              </Select>
            </div>
          </div>
        </CardHeader>
      </Card>

      {loading ? (
        <Card>
          <CardContent className="space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-14 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : error ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AlertCircle}
              title="Could not load products"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={loadData}>
                  <RefreshCw className="h-4 w-4" />
                  Try Again
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : categories.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={Tags}
              title="Create a category first"
              description="Products must belong to a category so the customer menu stays organized."
              action={
                <Link to={ROUTES.ADMIN.CATEGORIES}>
                  <Button size="sm">
                    <Tags className="h-4 w-4" />
                    Go to Categories
                  </Button>
                </Link>
              }
            />
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={Package}
              title="No products yet"
              description="Add your first product with cost price and selling price to track per-unit profit automatically."
              action={
                isAdmin ? (
                  <Button size="sm" onClick={openAddModal}>
                    <Plus className="h-4 w-4" />
                    Add Product
                  </Button>
                ) : null
              }
            />
          </CardContent>
        </Card>
      ) : filteredItems.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={Search}
              title="No matching products"
              description="Try clearing your search term or changing the category and stock filters."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setCategoryFilter('ALL');
                    setStockFilter('ALL');
                  }}
                >
                  Clear Filters
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <Card className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-right">Cost</th>
                    <th className="py-3 px-4 text-right">Selling</th>
                    <th className="py-3 px-4 text-right">Profit / Unit</th>
                    <th className="py-3 px-4 text-right">Margin</th>
                    <th className="py-3 px-4">Stock</th>
                    {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredItems.map((item) => {
                    const profit = calculateProfit(
                      item.selling_price,
                      item.cost_price
                    );
                    const margin = calculateMarginPercent(
                      item.selling_price,
                      item.cost_price
                    );
                    const isBusy = togglingIds.has(item.id);
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <ProductThumb
                              icon={item.icon}
                              imageUrl={item.image_url}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-slate-900 truncate">
                                  {item.name}
                                </span>
                                {item.is_demo && (
                                  <Badge tone="pending">Demo</Badge>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                                ID {item.id.slice(0, 8)} ·{' '}
                                {formatDateTime(item.created_at, timezone)}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <Badge tone="neutral">
                            {categoryMap.get(item.category_id) || '—'}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                          {formatCurrency(item.cost_price, currency)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-medium text-slate-900">
                          {formatCurrency(item.selling_price, currency)}
                        </td>
                        <td
                          className={cn(
                            'py-3 px-4 text-right tabular-nums font-medium',
                            profit < 0
                              ? 'text-rose-700'
                              : profit > 0
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                          )}
                        >
                          {formatCurrency(profit, currency)}
                        </td>
                        <td
                          className={cn(
                            'py-3 px-4 text-right tabular-nums',
                            margin < 0
                              ? 'text-rose-700'
                              : margin > 0
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                          )}
                        >
                          {margin}%
                        </td>
                        <td className="py-3 px-4">
                          <StockToggle
                            inStock={item.in_stock}
                            disabled={!isAdmin || isBusy}
                            onClick={() => handleToggleStock(item)}
                            label={`Toggle stock for ${item.name}`}
                          />
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 text-slate-600"
                                aria-label={`Edit ${item.name}`}
                                onClick={() => openEditModal(item)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                aria-label={`Delete ${item.name}`}
                                onClick={() => setDeletingProduct(item)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile / Tablet Cards */}
          <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredItems.map((item) => {
              const profit = calculateProfit(item.selling_price, item.cost_price);
              const margin = calculateMarginPercent(
                item.selling_price,
                item.cost_price
              );
              const isBusy = togglingIds.has(item.id);
              return (
                <Card key={item.id}>
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-3 min-w-0">
                        <ProductThumb
                          icon={item.icon}
                          imageUrl={item.image_url}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="font-semibold text-slate-900 truncate">
                              {item.name}
                            </h3>
                            {item.is_demo && <Badge tone="pending">Demo</Badge>}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate">
                            {categoryMap.get(item.category_id) || '—'} · ID{' '}
                            {item.id.slice(0, 8)}
                          </div>
                        </div>
                      </div>
                      <StockToggle
                        inStock={item.in_stock}
                        disabled={!isAdmin || isBusy}
                        onClick={() => handleToggleStock(item)}
                        label={`Toggle stock for ${item.name}`}
                      />
                    </div>

                    <div className="grid grid-cols-4 gap-2 mt-3.5 pt-3 border-t border-slate-100 text-center">
                      <div>
                        <div className="text-[11px] text-slate-500">Cost</div>
                        <div className="text-xs sm:text-sm font-medium text-slate-700 tabular-nums mt-0.5">
                          {formatCurrency(item.cost_price, currency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Sell</div>
                        <div className="text-xs sm:text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                          {formatCurrency(item.selling_price, currency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Profit</div>
                        <div
                          className={cn(
                            'text-xs sm:text-sm font-semibold tabular-nums mt-0.5',
                            profit < 0
                              ? 'text-rose-700'
                              : profit > 0
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                          )}
                        >
                          {formatCurrency(profit, currency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Margin</div>
                        <div
                          className={cn(
                            'text-xs sm:text-sm font-medium tabular-nums mt-0.5',
                            margin < 0
                              ? 'text-rose-700'
                              : margin > 0
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                          )}
                        >
                          {margin}%
                        </div>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          fullWidth
                          onClick={() => openEditModal(item)}
                        >
                          <Pencil className="h-4 w-4" />
                          Edit
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          fullWidth
                          onClick={() => setDeletingProduct(item)}
                          className="text-rose-600 border-rose-200 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <ProductFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingProduct(null);
        }}
        onSubmit={handleSaveProduct}
        categories={categories}
        currency={currency}
        initialProduct={editingProduct}
        saving={saving}
      />

      <Modal
        open={Boolean(deletingProduct)}
        onClose={() => !deleting && setDeletingProduct(null)}
        title="Delete Product?"
        description={`Remove "${deletingProduct?.name}" from your active menu and inventory.`}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={deleting}
              onClick={() => setDeletingProduct(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleting}
              onClick={handleDeleteProduct}
            >
              Delete Product
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 leading-relaxed">
          Completed and active orders keep their original product name, unit price,
          cost price, and profit snapshots. Deleting this product will not affect
          historical sales reports.
        </p>
      </Modal>
    </div>
  );
}
