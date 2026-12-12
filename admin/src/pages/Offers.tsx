import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../api';
import { Badge, Button, Card, Empty, ErrorState, Field, Loading, Modal, PageHead, Switch } from '../components/ui';
import { dayName, plural, rupees, shopDate, toPaise } from '../format';
import { toast } from '../toast';
import type { Banner, Coupon } from '../types';
import emblem from '../assets/emblem.png';

export function Offers() {
  return (
    <>
      <PageHead title="Offers & banners" sub="Banners show at the top of the app's home screen. Coupons are codes customers type at checkout." />
      <Banners />
      <Coupons />
    </>
  );
}

// ───────────── Banners ─────────────

type BannerForm = Pick<Banner, 'title' | 'bgColor' | 'textColor' | 'sortOrder' | 'isActive'> & { subtitle: string; deeplink: string };

const emptyBanner: BannerForm = { title: '', subtitle: '', bgColor: '#E5322D', textColor: '#FFFFFF', deeplink: '', sortOrder: 0, isActive: true };

function Banners() {
  const q = useQuery({ queryKey: ['banners'], queryFn: () => api<{ banners: Banner[] }>('/admin/banners').then((r) => r.banners) });
  const [adding, setAdding] = useState(false);

  return (
    <Card
      title="Home screen banners"
      action={
        <Button small kind="primary" onClick={() => setAdding(true)} disabled={adding}>
          + New banner
        </Button>
      }
    >
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <div className="banner-list">
          {adding ? <BannerEditor initial={{ ...emptyBanner, sortOrder: (q.data.at(-1)?.sortOrder ?? 0) + 1 }} onDone={() => setAdding(false)} /> : null}
          {q.data.length === 0 && !adding ? <Empty title="No banners yet" /> : null}
          {q.data.map((b) => (
            <BannerEditor key={`${b.id}:${b.title}:${b.subtitle}:${b.bgColor}:${b.textColor}:${b.deeplink}:${b.sortOrder}`} banner={b} />
          ))}
        </div>
      )}
    </Card>
  );
}

function BannerEditor({ banner, initial, onDone }: { banner?: Banner; initial?: BannerForm; onDone?: () => void }) {
  const queryClient = useQueryClient();
  const [f, setF] = useState<BannerForm>(
    banner
      ? { title: banner.title, subtitle: banner.subtitle ?? '', bgColor: banner.bgColor, textColor: banner.textColor, deeplink: banner.deeplink ?? '', sortOrder: banner.sortOrder, isActive: banner.isActive }
      : initial!,
  );
  const [open, setOpen] = useState(!banner);
  const save = useMutation({
    mutationFn: (body: Partial<BannerForm>) =>
      banner ? api(`/admin/banners/${banner.id}`, { method: 'PATCH', body }) : api('/admin/banners', { body }),
    onSuccess: () => {
      toast(banner ? 'Banner saved' : 'Banner added');
      void queryClient.invalidateQueries({ queryKey: ['banners'] });
      setOpen(false);
      onDone?.();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });
  // turning a banner on or off saves only that, and leaves an open form as it is
  const toggle = useMutation({
    mutationFn: (isActive: boolean) => api(`/admin/banners/${banner!.id}`, { method: 'PATCH', body: { isActive } }),
    onSuccess: (_r, isActive) => {
      toast(isActive ? 'Banner is showing in the app' : 'Banner hidden from the app');
      void queryClient.invalidateQueries({ queryKey: ['banners'] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });
  const set = <K extends keyof BannerForm>(k: K, v: BannerForm[K]) => setF((prev) => ({ ...prev, [k]: v }));
  // empty text is sent as "" so a cleared line or link is really removed (the app skips empty ones)
  const body = () => ({
    title: f.title.trim(),
    subtitle: f.subtitle.trim(),
    bgColor: f.bgColor,
    textColor: f.textColor,
    deeplink: f.deeplink.trim(),
    sortOrder: f.sortOrder,
    // a saved banner keeps its on/off state (the switch changes it); a new one starts on
    ...(banner ? {} : { isActive: true }),
  });

  return (
    <div className={`banner-editor ${(banner?.isActive ?? true) ? '' : 'is-hidden'}`}>
      {/* looks like the banner on the app's home screen */}
      <div className="banner-preview" style={{ background: f.bgColor, color: f.textColor }} aria-label="How the banner looks in the app">
        {banner?.imageUrl ? (
          <img src={banner.imageUrl} alt="" className="banner-photo" />
        ) : (
          <>
            <span className="banner-glow" aria-hidden />
            <img src={emblem} alt="" className="banner-art" />
            <strong>{f.title || 'Banner title'}</strong>
            {f.subtitle ? <span className="banner-sub">{f.subtitle}</span> : null}
            <span className="banner-cta">Shop now →</span>
          </>
        )}
      </div>
      <div className="banner-meta">
        {banner ? (
          <Switch label="Show in app" checked={banner.isActive} disabled={toggle.isPending} onChange={(v) => toggle.mutate(v)} />
        ) : null}
        {banner && !open ? (
          <Button small onClick={() => setOpen(true)}>
            Edit
          </Button>
        ) : null}
      </div>
      {open ? (
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            if (f.title.trim().length >= 2) save.mutate(body());
          }}
        >
          <Field label="Title" error={f.title && f.title.trim().length < 2 ? 'At least 2 letters' : null}>
            {(id) => <input id={id} className="input" maxLength={60} value={f.title} onChange={(e) => set('title', e.target.value)} />}
          </Field>
          <Field label="Second line (optional)">
            {(id) => <input id={id} className="input" maxLength={80} value={f.subtitle} onChange={(e) => set('subtitle', e.target.value)} />}
          </Field>
          <div className="form-row">
            <Field label="Background">
              {(id) => <input id={id} type="color" className="color" value={toHex(f.bgColor)} onChange={(e) => set('bgColor', e.target.value.toUpperCase())} />}
            </Field>
            <Field label="Text colour">
              {(id) => <input id={id} type="color" className="color" value={toHex(f.textColor)} onChange={(e) => set('textColor', e.target.value.toUpperCase())} />}
            </Field>
            <Field label="Order" hint="Smaller comes first">
              {(id) => (
                <input
                  id={id}
                  className="input input-narrow"
                  inputMode="numeric"
                  value={String(f.sortOrder)}
                  onChange={(e) => set('sortOrder', Number(e.target.value.replace(/\D/g, '') || 0))}
                />
              )}
            </Field>
          </div>
          <Field label="Opens when tapped (optional)" hint="category/fish · product/<product-slug> · coupon/<CODE> · page/fair-weight">
            {(id) => <input id={id} className="input" maxLength={80} placeholder="category/fish" value={f.deeplink} onChange={(e) => set('deeplink', e.target.value)} />}
          </Field>
          <div className="form-actions">
            <Button
              onClick={() => {
                setOpen(false);
                onDone?.();
              }}
            >
              Cancel
            </Button>
            <Button kind="primary" type="submit" busy={save.isPending} disabled={f.title.trim().length < 2}>
              {banner ? 'Save banner' : 'Add banner'}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/** <input type="color"> needs #rrggbb */
function toHex(c: string) {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  if (/^#[0-9a-f]{3}$/i.test(c)) return `#${[...c.slice(1)].map((x) => x + x).join('')}`;
  return '#000000';
}

// ───────────── Coupons ─────────────

function discountText(c: Pick<Coupon, 'discountType' | 'discountValue' | 'maxDiscount'>) {
  return c.discountType === 'FLAT'
    ? `${rupees(c.discountValue)} off`
    : `${c.discountValue}% off${c.maxDiscount ? ` (up to ${rupees(c.maxDiscount)})` : ''}`;
}

function Coupons() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ['coupons'], queryFn: () => api<{ coupons: Coupon[] }>('/admin/coupons').then((r) => r.coupons) });
  const [adding, setAdding] = useState(false);
  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api(`/admin/coupons/${id}`, { method: 'PATCH', body: { isActive } }),
    onSuccess: (_r, v) => {
      toast(v.isActive ? 'Coupon turned on' : 'Coupon turned off');
      void queryClient.invalidateQueries({ queryKey: ['coupons'] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  return (
    <Card
      title="Coupons"
      action={
        <Button small kind="primary" onClick={() => setAdding(true)}>
          + New coupon
        </Button>
      }
    >
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.length === 0 ? (
        <Empty title="No coupons yet" />
      ) : (
        <ul className="rows">
          {q.data.map((c) => {
            const expired = c.validTo !== null && new Date(c.validTo) < new Date();
            return (
              <li key={c.id} className={`row coupon ${c.isActive && !expired ? '' : 'is-hidden'}`}>
                <div className="coupon-main">
                  <div>
                    <code className="code">{c.code}</code> <strong>{discountText(c)}</strong>
                    {c.firstOrderOnly ? <Badge tone="info">First order only</Badge> : null}
                    {expired ? <Badge tone="muted">Ended</Badge> : null}
                  </div>
                  <span className="muted small">
                    {c.title}
                    {c.minOrderValue ? ` · on orders above ${rupees(c.minOrderValue)}` : ''} · used {plural(c._count.redemptions, 'time')}
                    {c.usageLimit ? ` of ${c.usageLimit}` : ''} · {c.validTo ? `till ${dayName(shopDate(new Date(c.validTo)))}` : 'no end date'}
                  </span>
                </div>
                <Switch label="On" checked={c.isActive} disabled={toggle.isPending} onChange={(v) => toggle.mutate({ id: c.id, isActive: v })} />
              </li>
            );
          })}
        </ul>
      )}
      {adding ? <CouponDialog onClose={() => setAdding(false)} /> : null}
    </Card>
  );
}

function CouponDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'FLAT' | 'PERCENT'>('FLAT');
  const [value, setValue] = useState('');
  const [maxDiscount, setMaxDiscount] = useState('');
  const [minOrder, setMinOrder] = useState('');
  const [validTo, setValidTo] = useState('');
  const [perUser, setPerUser] = useState('1');
  const [firstOrderOnly, setFirstOrderOnly] = useState(false);

  const valueNum = type === 'FLAT' ? toPaise(value) : /^\d+$/.test(value) ? Number(value) : null;
  const maxP = maxDiscount.trim() ? toPaise(maxDiscount) : null;
  const minP = minOrder.trim() ? toPaise(minOrder) : 0;
  const errors = {
    code: /^[A-Z0-9]{3,20}$/.test(code) ? null : '3 to 20 capital letters or numbers',
    title: title.trim().length >= 2 ? null : 'Write what the customer gets',
    value: !valueNum || valueNum <= 0 ? 'Enter the discount' : type === 'PERCENT' && valueNum > 100 ? 'At most 100%' : null,
    maxDiscount: maxDiscount.trim() && (maxP === null || maxP <= 0) ? 'Enter an amount' : null,
    minOrder: minP === null ? 'Enter an amount' : null,
    perUser: /^\d+$/.test(perUser) && Number(perUser) > 0 ? null : 'At least 1',
  };
  const ok = Object.values(errors).every((e) => !e);
  const [tried, setTried] = useState(false);
  const show = (e: string | null) => (tried ? e : null);

  const create = useMutation({
    mutationFn: () =>
      api('/admin/coupons', {
        body: {
          code,
          title: title.trim(),
          description: title.trim(),
          discountType: type,
          discountValue: valueNum,
          maxDiscount: type === 'PERCENT' ? maxP : null,
          minOrderValue: minP ?? 0,
          validTo: validTo ? `${validTo}T23:59:59+05:30` : null,
          perUserLimit: Number(perUser),
          firstOrderOnly,
          isActive: true,
        },
      }),
    onSuccess: () => {
      toast(`Coupon ${code} added`);
      void queryClient.invalidateQueries({ queryKey: ['coupons'] });
      onClose();
    },
    onError: (err) => toast(errorText(err).replace('Record already exists', `There is already a coupon called ${code}`), 'error'),
  });

  return (
    <Modal
      title="New coupon"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="primary" busy={create.isPending} onClick={() => (setTried(true), ok && create.mutate())}>
            Add coupon
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Code customers type" error={show(errors.code)}>
          {(id) => (
            <input id={id} className="input code-field" placeholder="FISH50" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20))} />
          )}
        </Field>
        <Field label="What they get (shown in the app)" error={show(errors.title)}>
          {(id) => <input id={id} className="input" maxLength={80} placeholder="₹50 off on your order" value={title} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <fieldset className="choices choices-row">
          <legend>Discount</legend>
          <label className="choice">
            <input type="radio" name="type" checked={type === 'FLAT'} onChange={() => setType('FLAT')} /> Rupees off
          </label>
          <label className="choice">
            <input type="radio" name="type" checked={type === 'PERCENT'} onChange={() => setType('PERCENT')} /> Percent off
          </label>
        </fieldset>
        <div className="form-row">
          <Field label={type === 'FLAT' ? 'Amount off (₹)' : 'Percent off (%)'} error={show(errors.value)}>
            {(id) => <input id={id} className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />}
          </Field>
          {type === 'PERCENT' ? (
            <Field label="Most it can save (₹)" hint="Leave empty for no limit" error={show(errors.maxDiscount)}>
              {(id) => <input id={id} className="input" inputMode="decimal" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />}
            </Field>
          ) : null}
        </div>
        <div className="form-row">
          <Field label="Minimum order (₹)" hint="Leave empty for any order" error={show(errors.minOrder)}>
            {(id) => <input id={id} className="input" inputMode="decimal" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />}
          </Field>
          <Field label="Last day (optional)">
            {(id) => <input id={id} className="input" type="date" min={shopDate()} value={validTo} onChange={(e) => setValidTo(e.target.value)} />}
          </Field>
          <Field label="Uses per customer" error={show(errors.perUser)}>
            {(id) => <input id={id} className="input input-narrow" inputMode="numeric" value={perUser} onChange={(e) => setPerUser(e.target.value.replace(/\D/g, ''))} />}
          </Field>
        </div>
        <label className="choice">
          <input type="checkbox" checked={firstOrderOnly} onChange={(e) => setFirstOrderOnly(e.target.checked)} /> Only for a customer's first order
        </label>
      </div>
    </Modal>
  );
}
