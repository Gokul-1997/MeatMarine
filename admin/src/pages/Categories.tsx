import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, EllipsisVertical, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, errorText } from '../api';
import { PhotoField } from '../components/Photos';
import { CategoryThumb } from '../components/Thumb';
import { Badge, Button, Card, EmptyState, ErrorState, Field, IconButton, Menu, Modal, PageHeader, PageLoading, Switch, useConfirm } from '../components/ui';
import { plural, toHex } from '../format';
import { sampleCategoryPhoto } from '../placeholders';
import { useCategories } from '../queries';
import { href, navigate } from '../router';
import { toast } from '../toast';
import type { Category } from '../types';

export function Categories() {
  const q = useCategories();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  // the new order, shown at once while it is being saved
  const [order, setOrder] = useState<string[] | null>(null);
  const [dialog, ask] = useConfirm();

  const list = useMemo(() => {
    if (!q.data) return [];
    if (!order) return q.data;
    const byId = new Map(q.data.map((c) => [c.id, c]));
    return order.map((id) => byId.get(id)).filter((c): c is Category => !!c);
  }, [q.data, order]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['categories'] });
    void queryClient.invalidateQueries({ queryKey: ['products'] });
  };

  const reorder = useMutation({
    mutationFn: (ids: string[]) => api('/admin/categories/order', { method: 'PUT', body: { ids } }),
    onMutate: (ids) => setOrder(ids),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      setOrder(null);
    },
    onError: (err) => {
      setOrder(null);
      toast(errorText(err), 'error');
    },
  });

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api(`/admin/categories/${id}`, { method: 'PATCH', body: { isActive } }),
    onSuccess: (_r, v) => {
      toast(v.isActive ? 'Category is showing in the app' : 'Category and its products are hidden from the app');
      refresh();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const remove = useMutation({
    mutationFn: (c: Category) => api(`/admin/categories/${c.id}`, { method: 'DELETE' }),
    onSuccess: (_r, c) => {
      toast(`${c.name} deleted`);
      refresh();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  function move(from: number, to: number) {
    if (to < 0 || to >= list.length || reorder.isPending) return;
    const ids = list.map((c) => c.id);
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id);
    reorder.mutate(ids);
  }

  async function askDelete(c: Category) {
    const ok = await ask({
      title: `Delete ${c.name}?`,
      body: <p>The category is removed from the panel and the app. This cannot be undone.</p>,
      confirmLabel: 'Delete category',
      danger: true,
    });
    if (ok) remove.mutate(c);
  }

  if (q.isPending) return <PageLoading rows={6} />;

  return (
    <>
      <PageHeader
        title="Categories"
        description="The groups customers shop by, in the order the app shows them."
        actions={
          <Button kind="primary" icon={Plus} onClick={() => setEditing('new')}>
            Add category
          </Button>
        }
      />

      {q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={FolderOpen}
            title="No categories yet"
            action={
              <Button kind="primary" icon={Plus} onClick={() => setEditing('new')}>
                Add category
              </Button>
            }
          >
            Add a category, such as Fish or Chicken, then add products to it.
          </EmptyState>
        </Card>
      ) : (
        <Card flush>
          <ol className="sort-list" aria-busy={reorder.isPending || undefined}>
            {list.map((c, i) => {
              const count = c._count?.products ?? 0;
              return (
                <li key={c.id} className={`sort-row ${c.isActive ? '' : 'is-off'}`}>
                  <span className="sort-pos" aria-hidden>
                    {i + 1}
                  </span>
                  <div className="sort-moves">
                    <IconButton icon={ArrowUp} size="sm" label={`Move ${c.name} up`} disabled={i === 0 || reorder.isPending} onClick={() => move(i, i - 1)} />
                    <IconButton icon={ArrowDown} size="sm" label={`Move ${c.name} down`} disabled={i === list.length - 1 || reorder.isPending} onClick={() => move(i, i + 1)} />
                  </div>
                  <button type="button" className="sort-main" onClick={() => setEditing(c)}>
                    <CategoryThumb imageUrl={c.imageUrl} slug={c.slug} color={c.color} size={48} />
                    <span className="sort-text">
                      <strong>{c.name}</strong>
                      <span className="muted small">
                        {c.localName ? `${c.localName} · ` : ''}
                        {c.imageUrl ? 'Own picture' : sampleCategoryPhoto(c.slug) ? 'Sample picture' : 'No picture'}
                      </span>
                    </span>
                  </button>
                  <a className="sort-count" href={href('products', undefined, { category: c.id })}>
                    {plural(count, 'product')}
                  </a>
                  {c.isActive ? null : (
                    <Badge tone="neutral" dot className="hide-sm">
                      Hidden
                    </Badge>
                  )}
                  <Switch label={`Show ${c.name} in the app`} hideLabel checked={c.isActive} disabled={toggle.isPending} onChange={(v) => toggle.mutate({ id: c.id, isActive: v })} />
                  <Menu
                    trigger={(open, t) => <IconButton icon={EllipsisVertical} label={`More for ${c.name}`} aria-expanded={open} onClick={t} />}
                    items={[
                      { label: 'Edit', icon: Pencil, onSelect: () => setEditing(c) },
                      { label: 'Add a product here', icon: Plus, onSelect: () => navigate('products', 'new', { category: c.id }) },
                      'divider',
                      count > 0
                        ? { heading: <span className="muted small">To delete, move its {plural(count, 'product')} first, or hide it.</span> }
                        : { label: 'Delete', icon: Trash2, danger: true, onSelect: () => void askDelete(c) },
                    ]}
                  />
                </li>
              );
            })}
          </ol>
        </Card>
      )}
      <p className="page-note">Hidden categories, and every product in them, do not show in the app. Orders already placed are not changed.</p>

      {editing ? <CategoryDialog category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} /> : null}
      {dialog}
    </>
  );
}

function CategoryDialog({ category, onClose, onSaved }: { category: Category | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(category?.name ?? '');
  const [localName, setLocalName] = useState(category?.localName ?? '');
  const [imageUrl, setImageUrl] = useState<string | null>(category?.imageUrl ?? null);
  const [emoji, setEmoji] = useState(category?.emoji ?? '');
  const [color, setColor] = useState(category?.color ?? '');
  const [tried, setTried] = useState(false);
  const nameError = name.trim().length < 2 ? 'Enter a name (at least 2 letters)' : null;

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), localName: localName.trim() || null, imageUrl, emoji: emoji.trim() || null, color: color || null };
      return category ? api(`/admin/categories/${category.id}`, { method: 'PATCH', body }) : api('/admin/categories', { body });
    },
    onSuccess: () => {
      toast(category ? 'Category saved' : `${name.trim()} added. It shows in the app once it has products.`);
      onSaved();
      onClose();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  return (
    <Modal
      title={category ? `Edit ${category.name}` : 'Add category'}
      onClose={onClose}
      busy={save.isPending}
      size="lg"
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button kind="primary" busy={save.isPending} onClick={() => (setTried(true), !nameError && save.mutate())}>
            {category ? 'Save' : 'Add category'}
          </Button>
        </>
      }
    >
      <div className="dialog-split">
        <PhotoField
          value={imageUrl}
          onChange={setImageUrl}
          shape="category"
          label="Picture"
          emptyText="A clear, close photo works best. It is shown in a circle."
          fallback={sampleCategoryPhoto(category?.slug)}
        />
        <div className="form-grid">
          <Field label="Name" error={tried ? nameError : null}>
            {(id) => <input id={id} className="input" maxLength={40} placeholder="e.g. Fish" value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Field label="Tamil name" optional>
            {(id) => <input id={id} className="input" maxLength={40} placeholder="e.g. மீன்" value={localName} onChange={(e) => setLocalName(e.target.value)} />}
          </Field>
          <div className="form-row">
            <Field label="Emoji" optional hint="Shown when there is no picture">
              {(id) => <input id={id} className="input" maxLength={8} placeholder="🐟" value={emoji} onChange={(e) => setEmoji(e.target.value)} />}
            </Field>
            <Field label="Background" optional hint="Behind the picture">
              {(id) => (
                <div className="color-field">
                  <input id={id} type="color" className="color" value={toHex(color || '#FDECEC')} onChange={(e) => setColor(e.target.value.toUpperCase())} />
                  {color ? (
                    <button type="button" className="text-btn" onClick={() => setColor('')}>
                      Use default
                    </button>
                  ) : (
                    <span className="muted small">Default</span>
                  )}
                </div>
              )}
            </Field>
          </div>
        </div>
      </div>
    </Modal>
  );
}
