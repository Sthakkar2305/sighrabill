import { useEffect, useState } from 'react';
import { Modal, Input, Label, Button } from '../ui';

export function CategoryFormModal({
  open,
  onClose,
  onSubmit,
  initialCategory = null,
  saving = false,
}) {
  const isEditing = Boolean(initialCategory);
  const [name, setName] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(initialCategory?.name || '');
    setSortOrder(String(initialCategory?.sort_order ?? 0));
    setError('');
  }, [open, initialCategory]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Category name is required.');
      return;
    }
    if (trimmed.length > 80) {
      setError('Category name must be 80 characters or fewer.');
      return;
    }
    const parsedOrder = Number(sortOrder);
    if (!Number.isFinite(parsedOrder) || !Number.isInteger(parsedOrder)) {
      setError('Display order must be a whole number.');
      return;
    }

    setError('');
    try {
      await onSubmit({
        id: initialCategory?.id,
        name: trimmed,
        sortOrder: parsedOrder,
      });
    } catch (err) {
      setError(err.message || 'Could not save category.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={isEditing ? 'Rename Category' : 'Add Category'}
      description="Categories automatically organize the customer menu and counter catalog."
      size="sm"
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
            form="category-form"
            size="sm"
            loading={saving}
          >
            {isEditing ? 'Save Changes' : 'Add Category'}
          </Button>
        </>
      }
    >
      <form id="category-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="category-name" required>
            Category Name
          </Label>
          <Input
            id="category-name"
            placeholder="e.g. Beverages, Snacks, Combos"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            maxLength={80}
            autoFocus
            disabled={saving}
          />
        </div>

        <div>
          <Label htmlFor="category-sort">Display Order</Label>
          <Input
            id="category-sort"
            type="number"
            step="1"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            disabled={saving}
            className="tabular-nums"
          />
          <p className="mt-1 text-xs text-slate-500">
            Lower numbers appear first on the customer menu.
          </p>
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
