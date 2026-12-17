import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowRight, ArrowUp, EllipsisVertical, Image as ImageIcon, Pencil, Plus, Trash2, Type } from 'lucide-react';
import { api, errorText } from '../api';
import emblem from '../assets/emblem.png';
import { PhotoField } from '../components/Photos';
import { Badge, Button, Callout, Card, EmptyState, ErrorState, Field, IconButton, Menu, Modal, PageHeader, PageLoading, Segmented, Switch, useConfirm } from '../components/ui';
import { toHex } from '../format';
import { sampleBannerPhoto } from '../placeholders';
import { useCategories, useProducts } from '../queries';
import { toast } from '../toast';
import type { Banner, Category, Coupon, Product } from '../types';

type LinkKind = 'none' | 'category' | 'product' | 'coupon' | 'page' | 'other';

function linkKind(deeplink: string | null | undefined): LinkKind {
  if (!deeplink) return 'none';
  const type = deeplink.split('/')[0];
  if (type === 'category' || type === 'product' || type === 'coupon') return type;
  if (deeplink === 'page/fair-weight') return 'page';
  return 'other';
}

/** Says in words where a banner leads. */
function linkText(deeplink: string | null, categories: Category[] | undefined, products: Product[] | undefined) {
  const kind = linkKind(deeplink);
  const value = deeplink?.split('/')[1] ?? '';
  switch (kind) {
    case 'none':
      return 'Does not open anything';
    case 'category':
      return `Opens ${categories?.find((c) => c.slug === value)?.name ?? value}`;
    case 'product':
      return `Opens ${products?.find((p) => p.slug === value)?.name ?? value}`;
    case 'coupon':
      return `Applies coupon ${value}`;
    case 'page':
      return 'Opens the fair-weight promise';
    default:
      return `Opens ${deeplink}`;
  }
}

const ctaText = (deeplink: string | null | undefined) => (deeplink?.startsWith('coupon/') ? 'Grab offer' : deeplink?.startsWith('page/') ? 'Know more' : 'Shop now');

/** The banner drawn the way the app's home screen draws it. */
export function BannerPreview({ banner }: { banner: Pick<Banner, 'title' | 'subtitle' | 'imageUrl' | 'bgColor' | 'textColor' | 'deeplink'> }) {
  const photo = banner.imageUrl ? null : sampleBannerPhoto(banner.deeplink);
  return (
    <div className="app-banner" style={{ background: banner.bgColor }} role="img" aria-label={`Banner: ${banner.title}`}>
      {banner.imageUrl ? (
        <img className="app-banner-image" src={banner.imageUrl} alt="" />
      ) : (
        <>
          {photo ? (
            <span className="app-banner-photo">
              <img src={photo} alt="" />
              <span className="app-banner-fade" style={{ background: `linear-gradient(to right, ${banner.bgColor} 0%, transparent 55%)` }} />
            </span>
          ) : (
            <>
              <span className="app-banner-glow" />
              <img className="app-banner-art" src={emblem} alt="" />
            </>
          )}
          <span className="app-banner-text" style={{ color: banner.textColor }}>
            <strong>{banner.title || 'Banner title'}</strong>
            {banner.subtitle ? <span>{banner.subtitle}</span> : null}
            <em className="app-banner-cta">
              {ctaText(banner.deeplink)} <ArrowRight aria-hidden size={12} strokeWidth={2.4} />
            </em>
          </span>
        </>
      )}
    </div>
  );
}

export function Banners() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ['banners'], queryFn: () => api<{ banners: Banner[] }>('/admin/banners').then((r) => r.banners) });
  const categories = useCategories();
  const products = useProducts();
  const [editing, setEditing] = useState<Banner | 'new' | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const [dialog, ask] = useConfirm();

  const list = useMemo(() => {
    if (!q.data) return [];
    if (!order) return q.data;
    const byId = new Map(q.data.map((b) => [b.id, b]));
    return order.map((id) => byId.get(id)).filter((b): b is Banner => !!b);
  }, [q.data, order]);
  const showing = list.filter((b) => b.isActive).length;

  const reorder = useMutation({
    mutationFn: (ids: string[]) => api('/admin/banners/order', { method: 'PUT', body: { ids } }),
    onMutate: (ids) => setOrder(ids),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['banners'] });
      setOrder(null);
    },
    onError: (err) => {
      setOrder(null);
      toast(errorText(err), 'error');
    },
  });
  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api(`/admin/banners/${id}`, { method: 'PATCH', body: { isActive } }),
    onSuccess: (_r, v) => {
      toast(v.isActive ? 'Banner is showing in the app' : 'Banner hidden from the app');
      void queryClient.invalidateQueries({ queryKey: ['banners'] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });
  const remove = useMutation({
    mutationFn: (b: Banner) => api(`/admin/banners/${b.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast('Banner deleted');
      void queryClient.invalidateQueries({ queryKey: ['banners'] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  function move(from: number, to: number) {
    if (to < 0 || to >= list.length || reorder.isPending) return;
    const ids = list.map((b) => b.id);
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id);
    reorder.mutate(ids);
  }

  if (q.isPending) return <PageLoading rows={3} />;

  return (
    <>
      <PageHeader
        title="Banners"
        description="The slides at the top of the app’s home screen. They change every few seconds, in this order."
        actions={
          <Button kind="primary" icon={Plus} onClick={() => setEditing('new')}>
            Add banner
          </Button>
        }
      />
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={ImageIcon}
            title="No banners yet"
            action={
              <Button kind="primary" icon={Plus} onClick={() => setEditing('new')}>
                Add banner
              </Button>
            }
          >
            Banners tell customers about today’s catch, offers and new products.
          </EmptyState>
        </Card>
      ) : (
        <>
          {showing === 0 ? (
            <Callout tone="warning" title="No banner is showing">
              Customers see no banners on the home screen. Switch one on below.
            </Callout>
          ) : null}
          <ol className="banner-list" aria-busy={reorder.isPending || undefined}>
            {list.map((b, i) => (
              <li key={b.id} className={`banner-row ${b.isActive ? '' : 'is-off'}`}>
                <button type="button" className="banner-row-preview" onClick={() => setEditing(b)} aria-label={`Edit banner ${b.title}`}>
                  <BannerPreview banner={b} />
                </button>
                <div className="banner-row-info">
                  <div className="banner-row-title">
                    <span className="sort-pos">{i + 1}</span>
                    <strong>{b.title}</strong>
                    {b.isActive ? null : (
                      <Badge tone="neutral" dot>
                        Hidden
                      </Badge>
                    )}
                  </div>
                  <span className="muted small">
                    {b.imageUrl ? 'Own picture' : 'Text on colour'} · {linkText(b.deeplink, categories.data, products.data)}
                  </span>
                  <div className="banner-row-actions">
                    <Switch label="Show in app" checked={b.isActive} disabled={toggle.isPending} onChange={(v) => toggle.mutate({ id: b.id, isActive: v })} />
                    <span className="row-editor-gap" />
                    <IconButton icon={ArrowUp} size="sm" label="Move up" disabled={i === 0 || reorder.isPending} onClick={() => move(i, i - 1)} />
                    <IconButton icon={ArrowDown} size="sm" label="Move down" disabled={i === list.length - 1 || reorder.isPending} onClick={() => move(i, i + 1)} />
                    <Button size="sm" icon={Pencil} onClick={() => setEditing(b)}>
                      Edit
                    </Button>
                    <Menu
                      trigger={(open, t) => <IconButton icon={EllipsisVertical} size="sm" label="More" aria-expanded={open} onClick={t} />}
                      items={[
                        {
                          label: 'Delete',
                          icon: Trash2,
                          danger: true,
                          onSelect: () =>
                            void ask({ title: 'Delete this banner?', body: <p>“{b.title}” is removed from the app. To show it again later, hide it instead.</p>, confirmLabel: 'Delete banner', danger: true }).then(
                              (ok) => ok && remove.mutate(b),
                            ),
                        },
                      ]}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
      {editing ? (
        <BannerDialog banner={editing === 'new' ? null : editing} categories={categories.data ?? []} products={products.data ?? []} onClose={() => setEditing(null)} />
      ) : null}
      {dialog}
    </>
  );
}

const COLOURS = [
  { bg: '#E5322D', text: '#FFFFFF', name: 'Brand red' },
  { bg: '#0B5394', text: '#FFFFFF', name: 'Ocean blue' },
  { bg: '#0E7A4B', text: '#FFFFFF', name: 'Green' },
  { bg: '#1F2937', text: '#FFFFFF', name: 'Charcoal' },
  { bg: '#FFF4D6', text: '#3A2A00', name: 'Cream' },
  { bg: '#E8F1FB', text: '#0B2A4A', name: 'Sky' },
];

function BannerDialog({ banner, categories, products, onClose }: { banner: Banner | null; categories: Category[]; products: Product[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const coupons = useQuery({ queryKey: ['coupons'], queryFn: () => api<{ coupons: Coupon[] }>('/admin/coupons').then((r) => r.coupons) });
  const [style, setStyle] = useState<'text' | 'picture'>(banner?.imageUrl ? 'picture' : 'text');
  const [title, setTitle] = useState(banner?.title ?? '');
  const [subtitle, setSubtitle] = useState(banner?.subtitle ?? '');
  const [imageUrl, setImageUrl] = useState<string | null>(banner?.imageUrl ?? null);
  const [bgColor, setBgColor] = useState(banner?.bgColor ?? COLOURS[0].bg);
  const [textColor, setTextColor] = useState(banner?.textColor ?? COLOURS[0].text);
  const [kind, setKind] = useState<LinkKind>(linkKind(banner?.deeplink));
  const [target, setTarget] = useState(banner?.deeplink?.split('/').slice(1).join('/') ?? '');
  const [other, setOther] = useState(linkKind(banner?.deeplink) === 'other' ? (banner?.deeplink ?? '') : '');
  const [tried, setTried] = useState(false);

  const deeplink = kind === 'none' ? null : kind === 'page' ? 'page/fair-weight' : kind === 'other' ? other.trim() || null : target ? `${kind}/${target}` : null;
  const errors = {
    title: title.trim().length < 2 ? (style === 'picture' ? 'Name the banner (read out to blind users)' : 'Enter a title') : null,
    image: style === 'picture' && !imageUrl ? 'Add the picture' : null,
    link: (kind === 'category' || kind === 'product' || kind === 'coupon') && !target ? 'Choose where it leads' : null,
  };
  const ok = !errors.title && !errors.image && !errors.link;

  const save = useMutation({
    mutationFn: () => {
      const body = {
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        imageUrl: style === 'picture' ? imageUrl : null,
        bgColor,
        textColor,
        deeplink,
        ...(banner ? {} : { isActive: true }),
      };
      return banner ? api(`/admin/banners/${banner.id}`, { method: 'PATCH', body }) : api('/admin/banners', { body });
    },
    onSuccess: () => {
      toast(banner ? 'Banner saved' : 'Banner added and showing in the app');
      void queryClient.invalidateQueries({ queryKey: ['banners'] });
      onClose();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const preview = { title: title.trim(), subtitle: subtitle.trim() || null, imageUrl: style === 'picture' ? imageUrl : null, bgColor, textColor, deeplink };
  const activeCoupons = (coupons.data ?? []).filter((c) => c.isActive || c.code === target);

  return (
    <Modal
      title={banner ? 'Edit banner' : 'Add banner'}
      onClose={onClose}
      busy={save.isPending}
      size="xl"
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button kind="primary" busy={save.isPending} onClick={() => (setTried(true), ok && save.mutate())}>
            {banner ? 'Save banner' : 'Add banner'}
          </Button>
        </>
      }
    >
      <div className="banner-editor">
        <div className="form-grid">
          <Segmented
            label="Banner style"
            value={style}
            onChange={setStyle}
            options={[
              { key: 'text', label: 'Text on colour', icon: Type },
              { key: 'picture', label: 'My own picture', icon: ImageIcon },
            ]}
          />
          {style === 'picture' ? (
            <>
              <PhotoField
                value={imageUrl}
                onChange={setImageUrl}
                shape="banner"
                label="Banner picture"
                emptyText="A wide picture (about 2 : 1). Customers see only the picture, so put any words on it."
              />
              {tried && errors.image ? <p className="field-error">{errors.image}</p> : null}
              <Field label="Name" error={tried ? errors.title : null} hint="Not shown on the picture; read out to blind users and shown in this list">
                {(id, d) => <input id={id} aria-describedby={d} className="input" maxLength={60} placeholder="e.g. Weekend prawn offer" value={title} onChange={(e) => setTitle(e.target.value)} />}
              </Field>
            </>
          ) : (
            <>
              <Field label="Title" error={tried ? errors.title : null} hint={`${title.length}/60`}>
                {(id, d) => <input id={id} aria-describedby={d} className="input" maxLength={60} placeholder="e.g. Fresh catch, delivered in 90 min" value={title} onChange={(e) => setTitle(e.target.value)} />}
              </Field>
              <Field label="Second line" optional hint={`${subtitle.length}/80`}>
                {(id, d) => <input id={id} aria-describedby={d} className="input" maxLength={80} placeholder="e.g. Cleaned and cut the way you like" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />}
              </Field>
              <fieldset className="fieldset">
                <legend className="field-label">Colours</legend>
                <div className="swatches">
                  {COLOURS.map((c) => (
                    <button
                      key={c.bg}
                      type="button"
                      className={`swatch ${bgColor.toUpperCase() === c.bg && textColor.toUpperCase() === c.text ? 'is-active' : ''}`}
                      style={{ background: c.bg, color: c.text }}
                      title={c.name}
                      aria-label={c.name}
                      aria-pressed={bgColor.toUpperCase() === c.bg && textColor.toUpperCase() === c.text}
                      onClick={() => {
                        setBgColor(c.bg);
                        setTextColor(c.text);
                      }}
                    >
                      Aa
                    </button>
                  ))}
                  <label className="swatch-custom">
                    <input type="color" value={toHex(bgColor)} onChange={(e) => setBgColor(e.target.value.toUpperCase())} aria-label="Background colour" />
                    Background
                  </label>
                  <label className="swatch-custom">
                    <input type="color" value={toHex(textColor)} onChange={(e) => setTextColor(e.target.value.toUpperCase())} aria-label="Text colour" />
                    Text
                  </label>
                </div>
              </fieldset>
            </>
          )}

          <div className="form-row">
            <Field label="When tapped" error={tried ? errors.link : null}>
              {(id) => (
                <select
                  id={id}
                  className="input"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as LinkKind);
                    setTarget('');
                  }}
                >
                  <option value="none">Do nothing</option>
                  <option value="category">Open a category</option>
                  <option value="product">Open a product</option>
                  <option value="coupon">Apply a coupon</option>
                  <option value="page">Open the fair-weight promise</option>
                  {kind === 'other' ? <option value="other">Other link</option> : null}
                </select>
              )}
            </Field>
            {kind === 'category' ? (
              <Field label="Category">
                {(id) => (
                  <select id={id} className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">Choose…</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name}
                        {c.isActive ? '' : ' (hidden)'}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : kind === 'product' ? (
              <Field label="Product">
                {(id) => (
                  <select id={id} className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">Choose…</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.slug}>
                        {p.name}
                        {p.isActive ? '' : ' (hidden)'}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : kind === 'coupon' ? (
              <Field label="Coupon" hint={coupons.data && activeCoupons.length === 0 ? 'No coupon is on. Add one on the Coupons page.' : undefined}>
                {(id, d) => (
                  <select id={id} aria-describedby={d} className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">{coupons.isPending ? 'Loading…' : 'Choose…'}</option>
                    {activeCoupons.map((c) => (
                      <option key={c.id} value={c.code}>
                        {c.code} – {c.title}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : kind === 'other' ? (
              <Field label="Link">
                {(id) => <input id={id} className="input" maxLength={120} value={other} onChange={(e) => setOther(e.target.value)} />}
              </Field>
            ) : null}
          </div>
        </div>

        <aside className="banner-editor-preview">
          <span className="field-label">In the app</span>
          <div className="phone-strip">
            <BannerPreview banner={preview} />
          </div>
          <p className="muted small">
            {style === 'picture' ? 'Only the picture is shown, edge to edge.' : 'The photo on the right comes from where the banner leads.'} {linkText(deeplink, categories, products)}.
          </p>
        </aside>
      </div>
    </Modal>
  );
}
