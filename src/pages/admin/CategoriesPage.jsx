import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Tags,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  CardContent,
  Button,
  Badge,
  EmptyState,
  Skeleton,
  Modal,
} from '../../components/ui';
import { CategoryFormModal } from '../../components/catalog/CategoryFormModal';
import {
  fetchCategories,
  fetchItemCategoryRefs,
  createCategory,
  updateCategory,
  deleteCategory,
} from '../../lib/catalog';
import { useAuthStore } from '../../store/useAuthStore';
import { formatDateTime } from '../../utils/format';

export default function CategoriesPage() {
  const shopContext = useAuthStore((s) => s.shopContext);
  const isAdmin = useAuthStore((s) => s.isAdminRole());
  const shopId = shopContext?.shop_id;
  const timezone = shopContext?.timezone;

  const [categories, setCategories] = useState([]);
  const [itemCategoryCounts, setItemCategoryCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [saving, setSaving] = useState(false);

  const [deletingCategory, setDeletingCategory] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    try {
      const [cats, itemRefs] = await Promise.all([
        fetchCategories(shopId),
        fetchItemCategoryRefs(),
      ]);

      const counts = {};
      for (const row of itemRefs || []) {
        counts[row.category_id] = (counts[row.category_id] || 0) + 1;
      }

      setCategories(cats);
      setItemCategoryCounts(counts);
    } catch (err) {
      setError(err.message || 'Could not load categories.');
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalAssignedProducts = useMemo(
    () => Object.values(itemCategoryCounts).reduce((sum, n) => sum + n, 0),
    [itemCategoryCounts]
  );

  const openAddModal = () => {
    setEditingCategory(null);
    setFormOpen(true);
  };

  const openEditModal = (category) => {
    setEditingCategory(category);
    setFormOpen(true);
  };

  const handleSaveCategory = async ({ id, name, sortOrder }) => {
    if (!shopId || !isAdmin) return;
    setSaving(true);
    try {
      if (id) {
        const updated = await updateCategory({ shopId, id, name, sortOrder });
        setCategories((prev) =>
          prev
            .map((c) => (c.id === updated.id ? updated : c))
            .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
        );
        toast.success('Category updated');
      } else {
        const created = await createCategory({ shopId, name, sortOrder });
        setCategories((prev) =>
          [...prev, created].sort(
            (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)
          )
        );
        toast.success('Category added');
      }
      setFormOpen(false);
      setEditingCategory(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async () => {
    if (!shopId || !deletingCategory || !isAdmin) return;
    setDeleting(true);
    try {
      await deleteCategory({ shopId, id: deletingCategory.id });
      setCategories((prev) => prev.filter((c) => c.id !== deletingCategory.id));
      toast.success('Category deleted');
      setDeletingCategory(null);
    } catch (err) {
      toast.error(err.message || 'Could not delete category.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Categories"
        description="Organize your customer menu and counter catalog automatically."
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
                Add Category
              </Button>
            )}
          </>
        }
      />

      {!isAdmin && (
        <div className="mb-4 rounded-xl bg-slate-100 border border-slate-200 px-4 py-3 text-xs text-slate-600 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-slate-500 shrink-0" />
          Read-only view. Only owner or admin accounts can add, rename, or delete categories.
        </div>
      )}

      {!loading && !error && categories.length > 0 && (
        <div className="grid grid-cols-2 gap-3 mb-4 max-w-md">
          <Card>
            <CardContent className="p-3.5">
              <div className="text-xs text-slate-500">Categories</div>
              <div className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                {categories.length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <div className="text-xs text-slate-500">Assigned Products</div>
              <div className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                {totalAssignedProducts}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {loading ? (
        <Card>
          <CardContent className="space-y-3">
            {[1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-12 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : error ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AlertCircle}
              title="Could not load categories"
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
              title="No categories yet"
              description="Create your first category (e.g. Beverages or Snacks) to start adding products."
              action={
                isAdmin ? (
                  <Button size="sm" onClick={openAddModal}>
                    <Plus className="h-4 w-4" />
                    Add Category
                  </Button>
                ) : null
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop / Tablet Table */}
          <Card className="hidden sm:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-right">Order</th>
                    <th className="py-3 px-4 text-right">Products</th>
                    <th className="py-3 px-4">Created</th>
                    {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {categories.map((cat) => {
                    const count = itemCategoryCounts[cat.id] || 0;
                    return (
                      <tr key={cat.id} className="hover:bg-slate-50/60">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-medium text-slate-900 truncate">
                              {cat.name}
                            </span>
                            {cat.is_demo && <Badge tone="pending">Demo</Badge>}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-slate-600">
                          {cat.sort_order}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <Badge tone={count > 0 ? 'primary' : 'neutral'}>
                            {count}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                          {formatDateTime(cat.created_at, timezone)}
                        </td>
                        {isAdmin && (
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 text-slate-600"
                                aria-label={`Rename ${cat.name}`}
                                onClick={() => openEditModal(cat)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                aria-label={`Delete ${cat.name}`}
                                title={
                                  count > 0
                                    ? 'Remove or reassign products before deleting'
                                    : 'Delete category'
                                }
                                disabled={count > 0}
                                onClick={() => setDeletingCategory(cat)}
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

          {/* Mobile Cards */}
          <div className="sm:hidden space-y-2.5">
            {categories.map((cat) => {
              const count = itemCategoryCounts[cat.id] || 0;
              return (
                <Card key={cat.id}>
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-900 truncate">
                            {cat.name}
                          </span>
                          {cat.is_demo && <Badge tone="pending">Demo</Badge>}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 tabular-nums">
                          {count} {count === 1 ? 'product' : 'products'} · Order{' '}
                          {cat.sort_order}
                        </div>
                      </div>
                      <Badge tone={count > 0 ? 'primary' : 'neutral'}>{count}</Badge>
                    </div>

                    {isAdmin && (
                      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          fullWidth
                          onClick={() => openEditModal(cat)}
                        >
                          <Pencil className="h-4 w-4" />
                          Rename
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          fullWidth
                          disabled={count > 0}
                          onClick={() => setDeletingCategory(cat)}
                          className={
                            count === 0
                              ? 'text-rose-600 border-rose-200 hover:bg-rose-50'
                              : ''
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete
                        </Button>
                      </div>
                    )}
                    {isAdmin && count > 0 && (
                      <p className="mt-2 text-[11px] text-slate-500">
                        Reassign or delete its {count} product(s) before removing this
                        category.
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <CategoryFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingCategory(null);
        }}
        onSubmit={handleSaveCategory}
        initialCategory={editingCategory}
        saving={saving}
      />

      <Modal
        open={Boolean(deletingCategory)}
        onClose={() => !deleting && setDeletingCategory(null)}
        title="Delete Category?"
        description={`Remove "${deletingCategory?.name}" permanently from the menu.`}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={deleting}
              onClick={() => setDeletingCategory(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleting}
              onClick={handleDeleteCategory}
            >
              Delete Category
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Only unused categories can be deleted. Historical orders are not affected.
        </p>
      </Modal>
    </div>
  );
}
