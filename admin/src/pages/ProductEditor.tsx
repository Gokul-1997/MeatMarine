import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Boxes, CircleAlert, Plus, Star, Trash2, X } from 'lucide-react';
import { api, errorText, qs } from '../api';
import { ProductPhotos } from '../components/Photos';
import { Affix, Badge, Button, Callout, Card, CopyText, ErrorState, Field, IconButton, LinkButton, PageHeader, PageLoading, SaveBar, Switch } from '../components/ui';
import { KIND_LABEL, paiseInput, percentOff, rupees, SOURCE_LABEL, toPaise, weight } from '../format';
import { sampleProductPhoto } from '../placeholders';
import { useCategories } from '../queries';
import { href, navigate, setLeaveGuard } from '../router';
import { useShop } from '../shop';
import { toast } from '../toast';
import { useUnsavedGuard } from '../unsaved';
import type { Category, Product, ProductKind, SourceType } from '../types';

// ───────────── Form model ─────────────

interface SizeForm {
  key: string;
  id?: string;
  label: string;
  gross: string;
  net: string;
  pieces: string;
  serves: string;
  mrp: string;
  price: string;
  isActive: boolean;
  stock?: number | null;
}

interface CutForm {
  key: string;
  id?: string;
  name: string;
  description: string;
  yieldPct: string;
  extra: string;
  isDefault: boolean;
  isActive: boolean;
}

interface ProductForm {
  name: string;
  localName: string;
  description: string;
  kind: ProductKind | '';
  source: SourceType;
  categoryId: string;
  tags: string[];
  imageUrls: string[];
  isActive: boolean;
  isBestseller: boolean;
  isTodaysCatch: boolean;
  catchNote: string;
  sizes: SizeForm[];
  cuts: CutForm[];
}

let keySeq = 0;
const newKey = () => `new-${++keySeq}`;

const emptySize = (): SizeForm => ({ key: newKey(), label: '', gross: '', net: '', pieces: '', serves: '', mrp: '', price: '', isActive: true });
const emptyCut = (isDefault = false): CutForm => ({ key: newKey(), name: '', description: '', yieldPct: '', extra: '0', isDefault, isActive: true });

function fromProduct(p: Product): ProductForm {
  return {
    name: p.name,
    localName: p.localName ?? '',
    description: p.description,
    kind: p.kind,
    source: p.source,
    categoryId: p.categoryId,
    tags: p.tags,
    imageUrls: p.imageUrls,
    isActive: p.isActive,
    isBestseller: p.isBestseller,
    isTodaysCatch: p.isTodaysCatch,
    catchNote: p.catchNote ?? '',
    sizes: p.variants.map((v) => ({
      key: v.id,
      id: v.id,
      label: v.label,
      gross: String(v.grossWeightG),
      net: String(v.netWeightG),
      pieces: v.pieces ?? '',
      serves: v.serves ? String(v.serves) : '',
      mrp: paiseInput(v.mrp),
      price: paiseInput(v.price),
      isActive: v.isActive,
      stock: v.stock,
    })),
    cuts: p.cutOptions.map((c) => ({
      key: c.id,
      id: c.id,
      name: c.name,
      description: c.description ?? '',
      yieldPct: c.yieldPercent ? String(c.yieldPercent) : '',
      extra: paiseInput(c.extraPrice),
      isDefault: c.isDefault,
      isActive: c.isActive,
    })),
  };
}

function emptyForm(categoryId = ''): ProductForm {
  return {
    name: '',
    localName: '',
    description: '',
    kind: '',
    source: 'NA',
    categoryId,
    tags: [],
    imageUrls: [],
    isActive: true,
    isBestseller: false,
    isTodaysCatch: false,
    catchNote: '',
    sizes: [emptySize()],
    cuts: [],
  };
}

/** The usual type for a starting category, so a new product needs one choice less. */
const KIND_BY_CATEGORY: Record<string, ProductKind> = {
  fish: 'FISH',
  'prawns-crabs': 'SEAFOOD',
  chicken: 'CHICKEN',
  mutton: 'MUTTON',
  eggs: 'EGG',
  'ready-to-cook': 'READY_TO_COOK',
  'dry-fish': 'DRY_FISH',
};

const grams = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : null);
const whole = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : null);

type FieldErrors = Record<string, string>;
interface Errors {
  fields: FieldErrors;
  sizes: Record<string, FieldErrors>;
  cuts: Record<string, FieldErrors>;
  general: string | null;
  count: number;
}

function validate(f: ProductForm): Errors {
  const fields: FieldErrors = {};
  const sizes: Record<string, FieldErrors> = {};
  const cuts: Record<string, FieldErrors> = {};
  let general: string | null = null;

  if (f.name.trim().length < 2) fields.name = 'Enter the product name';
  if (f.description.trim().length < 5) fields.description = 'Write a short description (at least 5 letters)';
  if (!f.categoryId) fields.categoryId = 'Choose a category';
  if (!f.kind) fields.kind = 'Choose the type';

  const labels = new Map<string, number>();
  for (const s of f.sizes) labels.set(s.label.trim().toLowerCase(), (labels.get(s.label.trim().toLowerCase()) ?? 0) + 1);
  for (const s of f.sizes) {
    const e: FieldErrors = {};
    const g = grams(s.gross);
    const n = grams(s.net);
    const mrp = toPaise(s.mrp);
    const price = toPaise(s.price);
    if (!s.label.trim()) e.label = 'Name this size, e.g. 500 g';
    else if ((labels.get(s.label.trim().toLowerCase()) ?? 0) > 1) e.label = 'Two sizes have this name';
    if (!g) e.gross = 'Weight in grams';
    if (!n) e.net = 'Weight in grams';
    else if (g && n > g) e.net = 'More than the weight';
    if (s.serves.trim() && !whole(s.serves)) e.serves = 'A number';
    if (!mrp) e.mrp = 'Enter the MRP';
    if (!price) e.price = 'Enter the price';
    else if (mrp && price > mrp) e.price = 'More than the MRP';
    if (Object.keys(e).length) sizes[s.key] = e;
  }
  if (f.sizes.length === 0) general = 'Add at least one size.';
  else if (f.isActive && !f.sizes.some((s) => s.isActive)) general = 'Switch on at least one size, or hide the product.';

  const cutNames = new Map<string, number>();
  for (const c of f.cuts) cutNames.set(c.name.trim().toLowerCase(), (cutNames.get(c.name.trim().toLowerCase()) ?? 0) + 1);
  for (const c of f.cuts) {
    const e: FieldErrors = {};
    if (c.name.trim().length < 2) e.name = 'Name this cutting style';
    else if ((cutNames.get(c.name.trim().toLowerCase()) ?? 0) > 1) e.name = 'Two styles have this name';
    const y = c.yieldPct.trim() ? whole(c.yieldPct) : 0;
    if (y === null || (c.yieldPct.trim() && (y < 1 || y > 100))) e.yieldPct = '1 to 100';
    if (toPaise(c.extra || '0') === null) e.extra = 'Amount or 0';
    if (Object.keys(e).length) cuts[c.key] = e;
  }

  const count = Object.keys(fields).length + Object.keys(sizes).length + Object.keys(cuts).length + (general ? 1 : 0);
  return { fields, sizes, cuts, general, count };
}

function toBody(f: ProductForm) {
  return {
    name: f.name.trim(),
    localName: f.localName.trim() || null,
    description: f.description.trim(),
    kind: f.kind,
    source: f.source,
    categoryId: f.categoryId,
    tags: f.tags,
    imageUrls: f.imageUrls,
    isActive: f.isActive,
    isBestseller: f.isBestseller,
    isTodaysCatch: f.isTodaysCatch,
    catchNote: f.catchNote.trim() || null,
    variants: f.sizes.map((s) => ({
      ...(s.id ? { id: s.id } : {}),
      label: s.label.trim(),
      grossWeightG: grams(s.gross),
      netWeightG: grams(s.net),
      pieces: s.pieces.trim() || null,
      serves: s.serves.trim() ? whole(s.serves) : null,
      mrp: toPaise(s.mrp),
      price: toPaise(s.price),
      isActive: s.isActive,
    })),
    cutOptions: f.cuts.map((c) => ({
      ...(c.id ? { id: c.id } : {}),
      name: c.name.trim(),
      description: c.description.trim() || null,
      yieldPercent: c.yieldPct.trim() ? whole(c.yieldPct) : null,
      extraPrice: toPaise(c.extra || '0') ?? 0,
      isDefault: c.isDefault,
      isActive: c.isActive,
    })),
  };
}

/** Compares forms without the row keys (new each time) and stock numbers (not edited here). */
const snapshot = (f: ProductForm) =>
  JSON.stringify({
    ...f,
    sizes: f.sizes.map(({ key: _key, stock: _stock, ...s }) => s),
    cuts: f.cuts.map(({ key: _key, ...c }) => c),
  });

// ───────────── Page ─────────────

export function ProductEditor({ id }: { id: string }) {
  const isNew = id === 'new';
  const shop = useShop();
  const queryClient = useQueryClient();
  const categories = useCategories();
  const q = useQuery({
    queryKey: ['product', id, shop?.id],
    queryFn: () => api<{ product: Product }>(`/admin/products/${encodeURIComponent(id)}${qs({ storeId: shop?.id })}`).then((r) => r.product),
    enabled: !isNew,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const [form, setForm] = useState<ProductForm | null>(() => (isNew ? emptyForm(new URLSearchParams(window.location.hash.split('?')[1]).get('category') ?? '') : null));
  const [baseline, setBaseline] = useState<string | null>(() => (form ? snapshot(form) : null));
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (q.data && !form) {
      const f = fromProduct(q.data);
      setForm(f);
      setBaseline(snapshot(f));
    }
  }, [q.data, form]);

  const dirty = !!form && (isNew ? snapshot(form) !== snapshot(emptyForm(form.categoryId)) : snapshot(form) !== baseline);
  useUnsavedGuard(dirty);
  const errors = useMemo(() => (form ? validate(form) : null), [form]);

  const save = useMutation({
    mutationFn: (body: ReturnType<typeof toBody>) =>
      isNew
        ? api<{ product: Product }>('/admin/products', { body })
        : api<{ product: Product }>(`/admin/products/${encodeURIComponent(id)}${qs({ storeId: shop?.id })}`, { method: 'PUT', body }),
    onSuccess: ({ product }) => {
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
      setServerError(null);
      setTried(false);
      if (isNew) {
        toast(`${product.name} added. Add its stock on the Stock page so customers can buy it.`);
        setLeaveGuard(null);
        navigate('products', product.id, undefined, true);
        return;
      }
      queryClient.setQueryData(['product', id, shop?.id], product);
      const f = fromProduct(product);
      setForm(f);
      setBaseline(snapshot(f));
      toast('Saved. The app shows the changes now.');
    },
    onError: (err) => {
      setServerError(errorText(err));
      toast(errorText(err), 'error');
    },
  });

  if (!isNew && q.isPending) return <PageLoading rows={5} />;
  if (!isNew && q.error)
    return (
      <>
        <PageHeader back={{ href: href('products'), label: 'Products' }} title="Product" />
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </>
    );
  if (!form || !errors) return <PageLoading rows={5} />;

  const set = <K extends keyof ProductForm>(k: K, v: ProductForm[K]) => setForm((prev) => (prev ? { ...prev, [k]: v } : prev));
  const show = (e: string | undefined) => (tried ? (e ?? null) : null);
  const product = q.data;
  const category = categories.data?.find((c) => c.id === form.categoryId);

  function submit() {
    setTried(true);
    if (!form || errors!.count > 0) {
      toast(errors!.general ?? 'Some fields need a look. They are marked in red.', 'error');
      return;
    }
    save.mutate(toBody(form));
  }

  function discard() {
    if (isNew) {
      setForm(emptyForm(form!.categoryId));
    } else if (product) {
      setForm(fromProduct(product));
    }
    setTried(false);
    setServerError(null);
  }

  function chooseCategory(c: Category | undefined, categoryId: string) {
    setForm((prev) => (prev ? { ...prev, categoryId, kind: prev.kind || (c ? (KIND_BY_CATEGORY[c.slug] ?? '') : '') } : prev));
  }

  return (
    <div className="has-savebar">
      <PageHeader
        back={{ href: href('products'), label: 'Products' }}
        title={isNew ? 'Add product' : form.name.trim() || product?.name || 'Product'}
        meta={
          isNew ? null : form.isActive ? (
            <Badge tone="success" dot>
              In the app
            </Badge>
          ) : (
            <Badge tone="neutral" dot>
              Hidden
            </Badge>
          )
        }
        description={isNew ? 'Add photos, the details and at least one size, then save. You can change everything later.' : category ? `${category.name}${form.localName ? ` · ${form.localName}` : ''}` : undefined}
      />

      {serverError ? (
        <Callout tone="danger" icon={CircleAlert} title="Not saved">
          {serverError}
        </Callout>
      ) : tried && errors.count > 0 ? (
        <Callout tone="danger" icon={CircleAlert} title="Some fields need a look">
          {errors.general ?? 'They are marked in red below.'}
        </Callout>
      ) : null}

      <div className="editor-layout">
        <div className="stack">
          <Card title="Photos" description="Clear photos sell more. Each one is cropped to the shape the app shows.">
            <ProductPhotos value={form.imageUrls} onChange={(v) => set('imageUrls', v)} sample={sampleProductPhoto(product?.slug)} name={form.name.trim()} />
          </Card>

          <Card title="Details">
            <div className="form-grid">
              <div className="form-row">
                <Field label="Name" error={show(errors.fields.name)}>
                  {(fid, d) => <input id={fid} aria-describedby={d} className="input" maxLength={80} placeholder="e.g. Seer Fish (Vanjaram)" value={form.name} onChange={(e) => set('name', e.target.value)} />}
                </Field>
                <Field label="Tamil name" optional hint="Shown under the name, and found by search">
                  {(fid, d) => <input id={fid} aria-describedby={d} className="input" maxLength={60} placeholder="e.g. வஞ்சிரம்" value={form.localName} onChange={(e) => set('localName', e.target.value)} />}
                </Field>
              </div>
              <Field label="Description" error={show(errors.fields.description)} hint={`${form.description.length}/1000 · what it tastes like and how it is best cooked`}>
                {(fid, d) => (
                  <textarea
                    id={fid}
                    aria-describedby={d}
                    className="input textarea"
                    rows={4}
                    maxLength={1000}
                    placeholder="e.g. Firm, mildly sweet fish with few bones. Great for fry and curry."
                    value={form.description}
                    onChange={(e) => set('description', e.target.value)}
                  />
                )}
              </Field>
              <div className="form-row form-row-3">
                <Field label="Category" error={show(errors.fields.categoryId)}>
                  {(fid, d) => (
                    <select id={fid} aria-describedby={d} className="input" value={form.categoryId} onChange={(e) => chooseCategory(categories.data?.find((c) => c.id === e.target.value), e.target.value)}>
                      <option value="">Choose…</option>
                      {(categories.data ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.isActive ? '' : ' (hidden)'}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Type" error={show(errors.fields.kind)} hint="Sets the app’s icon and cleaning notes">
                  {(fid, d) => (
                    <select id={fid} aria-describedby={d} className="input" value={form.kind} onChange={(e) => set('kind', e.target.value as ProductKind)}>
                      <option value="">Choose…</option>
                      {Object.entries(KIND_LABEL).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Where it comes from">
                  {(fid) => (
                    <select id={fid} className="input" value={form.source} onChange={(e) => set('source', e.target.value as SourceType)}>
                      {Object.entries(SOURCE_LABEL).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              </div>
              <Field label="Search words" optional hint="Other names customers may type, e.g. king fish, neymeen. Press Enter after each.">
                {(fid, d) => <TagInput id={fid} describedBy={d} value={form.tags} onChange={(v) => set('tags', v)} />}
              </Field>
            </div>
          </Card>

          <Card
            title="Sizes & prices"
            description="Each size is a pack customers can buy. Weights are before and after cleaning."
            actions={
              <Button size="sm" icon={Plus} onClick={() => set('sizes', [...form.sizes, emptySize()])} disabled={form.sizes.length >= 20}>
                Add size
              </Button>
            }
          >
            <div className="rows-editor">
              {form.sizes.map((s, i) => (
                <SizeRow
                  key={s.key}
                  size={s}
                  index={i}
                  count={form.sizes.length}
                  errors={tried ? (errors.sizes[s.key] ?? {}) : {}}
                  onChange={(next) => set('sizes', form.sizes.map((x) => (x.key === s.key ? next : x)))}
                  onMove={(to) => set('sizes', moveItem(form.sizes, i, to))}
                  onRemove={() => set('sizes', form.sizes.filter((x) => x.key !== s.key))}
                />
              ))}
            </div>
            {tried && errors.general ? <p className="field-error">{errors.general}</p> : null}
          </Card>

          <Card
            title="Cutting styles"
            description="How customers can ask for it to be cleaned and cut. Leave empty if there is no choice."
            actions={
              <Button size="sm" icon={Plus} onClick={() => set('cuts', [...form.cuts, emptyCut(form.cuts.length === 0)])} disabled={form.cuts.length >= 20}>
                Add style
              </Button>
            }
          >
            {form.cuts.length === 0 ? (
              <p className="muted">No cutting choice: customers get it the usual way.</p>
            ) : (
              <div className="rows-editor">
                {form.cuts.map((c, i) => (
                  <CutRow
                    key={c.key}
                    cut={c}
                    index={i}
                    count={form.cuts.length}
                    errors={tried ? (errors.cuts[c.key] ?? {}) : {}}
                    onChange={(next) =>
                      set(
                        'cuts',
                        form.cuts.map((x) => (x.key === c.key ? next : next.isDefault && !c.isDefault ? { ...x, isDefault: false } : x)),
                      )
                    }
                    onMove={(to) => set('cuts', moveItem(form.cuts, i, to))}
                    onRemove={() => set('cuts', form.cuts.filter((x) => x.key !== c.key))}
                  />
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="stack editor-side">
          <Card title="Visibility">
            <div className="switch-list">
              <Switch
                label="Show in the app"
                description={form.isActive ? 'Customers can see and buy it.' : 'Hidden: customers cannot see it. Old orders keep it.'}
                checked={form.isActive}
                onChange={(v) => set('isActive', v)}
              />
              <Switch label="Bestseller" description="Shown in “Bestsellers” on the home screen." checked={form.isBestseller} onChange={(v) => set('isBestseller', v)} />
              <Switch label="Today’s catch" description="Shown in “Today’s catch” with your note." checked={form.isTodaysCatch} onChange={(v) => set('isTodaysCatch', v)} />
              {form.isTodaysCatch ? (
                <Field label="Note for today’s catch" optional hint={`${form.catchNote.length}/80`}>
                  {(fid, d) => <input id={fid} aria-describedby={d} className="input" maxLength={80} placeholder="e.g. Fresh from the boat at 5 am" value={form.catchNote} onChange={(e) => set('catchNote', e.target.value)} />}
                </Field>
              ) : null}
            </div>
          </Card>

          <Card title="In the app" description="How the product card looks to customers">
            <AppPreview form={form} sample={sampleProductPhoto(product?.slug)} />
          </Card>

          {!isNew && product ? (
            <Card
              title="Stock"
              description={shop ? `Packs at ${shop.name}` : undefined}
              actions={
                <LinkButton size="sm" kind="ghost" icon={Boxes} href={href('stock')}>
                  Change
                </LinkButton>
              }
            >
              <ul className="mini-list">
                {product.variants
                  .filter((v) => v.isActive)
                  .map((v) => (
                    <li key={v.id}>
                      <span>{v.label}</span>
                      {v.stock === null || v.stock === undefined ? (
                        <span className="muted">—</span>
                      ) : v.stock === 0 ? (
                        <Badge tone="danger">Sold out</Badge>
                      ) : v.stock <= 3 ? (
                        <Badge tone="warning">{v.stock} left</Badge>
                      ) : (
                        <strong>{v.stock}</strong>
                      )}
                    </li>
                  ))}
              </ul>
            </Card>
          ) : null}

          {!isNew && product ? (
            <Card title="Link for banners" description="Paste into a banner’s link to open this product.">
              <CopyText text={`product/${product.slug}`} label="product link" />
            </Card>
          ) : null}
        </div>
      </div>

      {dirty || isNew ? (
        <SaveBar
          message={isNew ? 'New product, not saved yet' : 'Unsaved changes'}
          onDiscard={discard}
          onSave={submit}
          busy={save.isPending}
          saveLabel={isNew ? 'Add product' : 'Save'}
          disabled={!dirty}
        />
      ) : null}
    </div>
  );
}

function moveItem<T>(list: T[], from: number, to: number) {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function RowTools({ index, count, onMove, onRemove, removeLabel }: { index: number; count: number; onMove: (to: number) => void; onRemove?: () => void; removeLabel: string }) {
  return (
    <div className="row-tools">
      <IconButton icon={ArrowUp} label="Move up" size="sm" onClick={() => onMove(index - 1)} disabled={index === 0} />
      <IconButton icon={ArrowDown} label="Move down" size="sm" onClick={() => onMove(index + 1)} disabled={index === count - 1} />
      {onRemove ? <IconButton icon={Trash2} label={removeLabel} size="sm" className="row-remove" onClick={onRemove} /> : null}
    </div>
  );
}

function SizeRow({
  size: s,
  index,
  count,
  errors,
  onChange,
  onMove,
  onRemove,
}: {
  size: SizeForm;
  index: number;
  count: number;
  errors: FieldErrors;
  onChange: (s: SizeForm) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  const up = <K extends keyof SizeForm>(k: K, v: SizeForm[K]) => onChange({ ...s, [k]: v });
  const g = grams(s.gross);
  const n = grams(s.net);
  const mrp = toPaise(s.mrp);
  const price = toPaise(s.price);
  const kept = g && n && n <= g ? Math.round((n / g) * 100) : null;
  const off = mrp && price ? percentOff(mrp, price) : 0;
  return (
    <div className={`row-editor ${s.isActive ? '' : 'is-off'}`}>
      <div className="row-editor-head">
        <strong>{s.label.trim() || `Size ${index + 1}`}</strong>
        {!s.id ? <Badge tone="info">New</Badge> : null}
        {s.id && s.stock !== undefined && s.stock !== null ? <span className="muted small">{s.stock} in stock</span> : null}
        <span className="row-editor-gap" />
        <Switch label="Show" checked={s.isActive} onChange={(v) => up('isActive', v)} />
        {/* a saved size may be on old orders, so it can only be hidden */}
        <RowTools index={index} count={count} onMove={onMove} onRemove={s.id ? undefined : onRemove} removeLabel="Remove this size" />
      </div>
      <div className="row-editor-grid size-grid">
        <Field label="Size name" error={errors.label} className="span-2">
          {(fid) => <input id={fid} className="input" maxLength={40} placeholder="e.g. 500 g, 1 kg, 1 whole fish" value={s.label} onChange={(e) => up('label', e.target.value)} />}
        </Field>
        <Field label="Weight" error={errors.gross}>
          {(fid) => (
            <Affix suffix="g">
              <input id={fid} className="input" inputMode="numeric" placeholder="500" value={s.gross} onChange={(e) => up('gross', e.target.value.replace(/\D/g, '').slice(0, 6))} />
            </Affix>
          )}
        </Field>
        <Field label="After cleaning" error={errors.net} hint={kept ? `${kept}% kept` : undefined}>
          {(fid, d) => (
            <Affix suffix="g">
              <input id={fid} aria-describedby={d} className="input" inputMode="numeric" placeholder="400" value={s.net} onChange={(e) => up('net', e.target.value.replace(/\D/g, '').slice(0, 6))} />
            </Affix>
          )}
        </Field>
        <Field label="MRP" error={errors.mrp}>
          {(fid) => (
            <Affix prefix="₹">
              <input id={fid} className="input" inputMode="decimal" placeholder="849" value={s.mrp} onChange={(e) => up('mrp', e.target.value)} />
            </Affix>
          )}
        </Field>
        <Field label="Selling price" error={errors.price} hint={off > 0 ? `${off}% off` : undefined}>
          {(fid, d) => (
            <Affix prefix="₹">
              <input id={fid} aria-describedby={d} className="input" inputMode="decimal" placeholder="699" value={s.price} onChange={(e) => up('price', e.target.value)} />
            </Affix>
          )}
        </Field>
        <Field label="Pieces" optional>
          {(fid) => <input id={fid} className="input" maxLength={40} placeholder="e.g. 6–8 pcs" value={s.pieces} onChange={(e) => up('pieces', e.target.value)} />}
        </Field>
        <Field label="Serves" optional error={errors.serves}>
          {(fid) => <input id={fid} className="input" inputMode="numeric" placeholder="2" value={s.serves} onChange={(e) => up('serves', e.target.value.replace(/\D/g, '').slice(0, 3))} />}
        </Field>
      </div>
    </div>
  );
}

function CutRow({
  cut: c,
  index,
  count,
  errors,
  onChange,
  onMove,
  onRemove,
}: {
  cut: CutForm;
  index: number;
  count: number;
  errors: FieldErrors;
  onChange: (c: CutForm) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  const up = <K extends keyof CutForm>(k: K, v: CutForm[K]) => onChange({ ...c, [k]: v });
  return (
    <div className={`row-editor ${c.isActive ? '' : 'is-off'}`}>
      <div className="row-editor-head">
        <strong>{c.name.trim() || `Style ${index + 1}`}</strong>
        {c.isDefault ? (
          <Badge tone="brand" icon={Star}>
            Default
          </Badge>
        ) : (
          <button type="button" className="text-btn" onClick={() => up('isDefault', true)}>
            Make default
          </button>
        )}
        <span className="row-editor-gap" />
        <Switch label="Show" checked={c.isActive} onChange={(v) => up('isActive', v)} />
        <RowTools index={index} count={count} onMove={onMove} onRemove={c.id ? undefined : onRemove} removeLabel="Remove this style" />
      </div>
      <div className="row-editor-grid cut-grid">
        <Field label="Name" error={errors.name}>
          {(fid) => <input id={fid} className="input" maxLength={60} placeholder="e.g. Curry cut, Fillet" value={c.name} onChange={(e) => up('name', e.target.value)} />}
        </Field>
        <Field label="Weight kept" optional error={errors.yieldPct} hint="Of the weight, after this cut">
          {(fid, d) => (
            <Affix suffix="%">
              <input id={fid} aria-describedby={d} className="input" inputMode="numeric" placeholder="80" value={c.yieldPct} onChange={(e) => up('yieldPct', e.target.value.replace(/\D/g, '').slice(0, 3))} />
            </Affix>
          )}
        </Field>
        <Field label="Extra charge" error={errors.extra} hint="Per pack, 0 for free">
          {(fid, d) => (
            <Affix prefix="₹">
              <input id={fid} aria-describedby={d} className="input" inputMode="decimal" value={c.extra} onChange={(e) => up('extra', e.target.value)} />
            </Affix>
          )}
        </Field>
        <Field label="Short note" optional className="span-3">
          {(fid) => <input id={fid} className="input" maxLength={200} placeholder="e.g. Medium pieces with bone, good for curry" value={c.description} onChange={(e) => up('description', e.target.value)} />}
        </Field>
      </div>
    </div>
  );
}

function TagInput({ id, describedBy, value, onChange }: { id: string; describedBy?: string; value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  function commit(raw = text) {
    const words = raw
      .split(',')
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w && w.length <= 30 && !value.includes(w));
    if (words.length) onChange([...value, ...words].slice(0, 20));
    setText('');
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1));
    }
  }
  return (
    <div className="tag-input" onClick={() => ref.current?.focus()}>
      {value.map((t) => (
        <span key={t} className="tag">
          {t}
          <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
            <X size={12} aria-hidden />
          </button>
        </span>
      ))}
      <input
        ref={ref}
        id={id}
        aria-describedby={describedBy}
        value={text}
        placeholder={value.length ? '' : 'Type a word and press Enter'}
        onChange={(e) => (e.target.value.includes(',') ? commit(e.target.value) : setText(e.target.value))}
        onKeyDown={onKey}
        onBlur={() => text.trim() && commit()}
      />
    </div>
  );
}

/** The app's product card, drawn from the form as it is now. */
function AppPreview({ form, sample }: { form: ProductForm; sample: string | null }) {
  const size = form.sizes.find((s) => s.isActive) ?? form.sizes[0];
  const mrp = size ? toPaise(size.mrp) : null;
  const price = size ? toPaise(size.price) : null;
  const off = mrp && price ? percentOff(mrp, price) : 0;
  const photo = form.imageUrls[0] ?? sample;
  const g = size ? grams(size.gross) : null;
  return (
    <div className="app-preview">
      <div className="app-card">
        <div className="app-card-photo">
          {photo ? <img src={photo} alt="" /> : <span className="app-card-nophoto">No photo yet</span>}
          {!form.imageUrls[0] && sample ? <span className="photo-badge is-sample">Sample</span> : null}
          <div className="app-card-badges">
            {form.isTodaysCatch ? <span className="app-badge app-badge-blue">Today’s catch</span> : null}
            {form.isBestseller ? <span className="app-badge app-badge-yellow">Bestseller</span> : null}
          </div>
        </div>
        <div className="app-card-body">
          <strong className="app-card-name">{form.name.trim() || 'Product name'}</strong>
          {form.localName.trim() ? <span className="app-card-local">{form.localName.trim()}</span> : null}
          <span className="app-card-meta">
            {size?.label.trim() || '—'}
            {g && size && !size.label.includes(weight(g)) ? ` · ${weight(g)}` : ''}
            {size?.serves ? ` · Serves ${size.serves}` : ''}
          </span>
          <div className="app-card-foot">
            <span className="app-card-price">
              <strong>{price ? rupees(price) : '₹—'}</strong>
              {mrp && price && mrp > price ? <s>{rupees(mrp)}</s> : null}
              {off > 0 ? <em>{off}% off</em> : null}
            </span>
            <span className="app-card-add">ADD</span>
          </div>
        </div>
      </div>
      {!form.isActive ? <p className="muted small">Hidden: customers do not see this product.</p> : null}
    </div>
  );
}
