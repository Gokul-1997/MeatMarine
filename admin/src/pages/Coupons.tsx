import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, TicketPercent } from 'lucide-react';
import { api, errorText } from '../api';
import { Affix, Badge, Button, Card, EmptyState, ErrorState, Field, Modal, PageHeader, PageLoading, Segmented, Switch, Tabs, type Tone } from '../components/ui';
import { dayName, paiseInput, plural, rupees, shopDate, toPaise } from '../format';
import { toast } from '../toast';
import type { Coupon } from '../types';

type Filter = 'running' | 'stopped' | 'all';

function couponState(c: Coupon, now = Date.now()): { label: string; tone: Tone; running: boolean } {
  if (c.validTo && new Date(c.validTo).getTime() < now) return { label: 'Ended', tone: 'neutral', running: false };
  if (c.usageLimit && c._count.redemptions >= c.usageLimit) return { label: 'Used up', tone: 'neutral', running: false };
  if (!c.isActive) return { label: 'Off', tone: 'neutral', running: false };
  if (new Date(c.validFrom).getTime() > now) return { label: `Starts ${dayName(shopDate(new Date(c.validFrom)))}`, tone: 'info', running: false };
  return { label: 'Running', tone: 'success', running: true };
}

const offText = (c: Pick<Coupon, 'discountType' | 'discountValue' | 'maxDiscount'>) =>
  c.discountType === 'FLAT' ? `${rupees(c.discountValue)} off` : `${c.discountValue}% off${c.maxDiscount ? `, up to ${rupees(c.maxDiscount)}` : ''}`;

export function Coupons() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ['coupons'], queryFn: () => api<{ coupons: Coupon[] }>('/admin/coupons').then((r) => r.coupons) });
  const [filter, setFilter] = useState<Filter>('running');
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api(`/admin/coupons/${id}`, { method: 'PATCH', body: { isActive } }),
    onSuccess: (_r, v) => {
      toast(v.isActive ? 'Coupon turned on' : 'Coupon turned off. Customers can no longer use it.');
      void queryClient.invalidateQueries({ queryKey: ['coupons'] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const rows = useMemo(() => (q.data ?? []).map((c) => ({ c, state: couponState(c) })), [q.data]);
  const running = rows.filter((r) => r.state.running).length;
  const shown = rows.filter((r) => (filter === 'all' ? true : filter === 'running' ? r.state.running : !r.state.running));

  if (q.isPending) return <PageLoading rows={5} />;

  return (
    <>
      <PageHeader
        title="Coupons"
        description="Codes customers use at checkout. The app also applies the best one for them."
        actions={
          <Button kind="primary" icon={Plus} onClick={() => setEditing('new')}>
            New coupon
          </Button>
        }
      />
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={TicketPercent}
            title="No coupons yet"
            action={
              <Button kind="primary" icon={Plus} onClick={() => setEditing('new')}>
                New coupon
              </Button>
            }
          >
            A first-order coupon, such as ₹100 off, brings new customers back.
          </EmptyState>
        </Card>
      ) : (
        <Card flush>
          <div className="card-toolbar">
            <Tabs
              label="Show coupons"
              value={filter}
              onChange={setFilter}
              items={[
                { key: 'running', label: 'Running', count: running },
                { key: 'stopped', label: 'Off or ended', count: rows.length - running },
                { key: 'all', label: 'All', count: rows.length },
              ]}
            />
          </div>
          {shown.length === 0 ? (
            <EmptyState compact title={filter === 'running' ? 'No coupon is running' : 'Nothing here'}>
              {filter === 'running' ? 'Turn one on, or add a new coupon.' : null}
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Offer</th>
                    <th className="hide-sm">Rules</th>
                    <th className="num hide-sm">Used</th>
                    <th className="hide-sm">Valid</th>
                    <th>
                      <span className="sr-only">On or off, and edit</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(({ c, state }) => {
                    const rules = [
                      c.minOrderValue ? `Orders above ${rupees(c.minOrderValue)}` : 'Any order',
                      c.firstOrderOnly ? 'First order only' : null,
                      `${plural(c.perUserLimit, 'use')} per customer`,
                    ].filter(Boolean);
                    return (
                      <tr key={c.id} className={state.running ? '' : 'is-off'}>
                        <td>
                          <code className="code-chip">{c.code}</code>
                        </td>
                        <td>
                          <strong>{offText(c)}</strong>
                          <div className="muted small clamp-1">{c.title}</div>
                        </td>
                        <td className="hide-sm small">{rules.join(' · ')}</td>
                        <td className="num hide-sm">
                          <span className="usage">
                            {c._count.redemptions.toLocaleString('en-IN')}
                            {c.usageLimit ? <span className="muted"> / {c.usageLimit.toLocaleString('en-IN')}</span> : null}
                          </span>
                          {c.usageLimit ? (
                            <span className="meter" aria-hidden>
                              <span style={{ width: `${Math.min(100, (c._count.redemptions / c.usageLimit) * 100)}%` }} />
                            </span>
                          ) : null}
                        </td>
                        <td className="hide-sm small">
                          <Badge tone={state.tone} dot>
                            {state.label}
                          </Badge>
                          <div className="muted">{c.validTo ? `Till ${dayName(shopDate(new Date(c.validTo)))}` : 'No end date'}</div>
                        </td>
                        <td className="actions">
                          <Switch label={`Coupon ${c.code} on`} hideLabel checked={c.isActive} disabled={toggle.isPending} onChange={(v) => toggle.mutate({ id: c.id, isActive: v })} />
                          <Button size="sm" kind="ghost" icon={Pencil} onClick={() => setEditing(c)} aria-label={`Edit coupon ${c.code}`}>
                            <span className="hide-sm">Edit</span>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
      {editing ? <CouponDialog coupon={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

const dateInput = (iso: string | null) => (iso ? shopDate(new Date(iso)) : '');

function CouponDialog({ coupon, onClose }: { coupon: Coupon | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState(coupon?.code ?? '');
  const [title, setTitle] = useState(coupon?.title ?? '');
  const [description, setDescription] = useState(coupon && coupon.description !== coupon.title ? coupon.description : '');
  const [type, setType] = useState<'FLAT' | 'PERCENT'>(coupon?.discountType ?? 'FLAT');
  const [value, setValue] = useState(coupon ? (coupon.discountType === 'FLAT' ? paiseInput(coupon.discountValue) : String(coupon.discountValue)) : '');
  const [maxDiscount, setMaxDiscount] = useState(coupon?.maxDiscount ? paiseInput(coupon.maxDiscount) : '');
  const [minOrder, setMinOrder] = useState(coupon?.minOrderValue ? paiseInput(coupon.minOrderValue) : '');
  const [validFrom, setValidFrom] = useState(dateInput(coupon?.validFrom ?? null) || shopDate());
  const [validTo, setValidTo] = useState(dateInput(coupon?.validTo ?? null));
  const [usageLimit, setUsageLimit] = useState(coupon?.usageLimit ? String(coupon.usageLimit) : '');
  const [perUser, setPerUser] = useState(String(coupon?.perUserLimit ?? 1));
  const [firstOrderOnly, setFirstOrderOnly] = useState(coupon?.firstOrderOnly ?? false);
  const [tried, setTried] = useState(false);

  const valueNum = type === 'FLAT' ? toPaise(value) : /^\d+$/.test(value.trim()) ? Number(value.trim()) : null;
  const maxP = maxDiscount.trim() ? toPaise(maxDiscount) : null;
  const minP = minOrder.trim() ? toPaise(minOrder) : 0;
  const errors = {
    code: /^[A-Z0-9]{3,20}$/.test(code) ? null : '3 to 20 capital letters or numbers',
    title: title.trim().length >= 2 ? null : 'Write what the customer gets',
    value: !valueNum || valueNum <= 0 ? 'Enter the discount' : type === 'PERCENT' && valueNum > 100 ? 'At most 100%' : null,
    maxDiscount: maxDiscount.trim() && (maxP === null || maxP <= 0) ? 'Enter an amount' : null,
    minOrder: minP === null ? 'Enter an amount' : type === 'FLAT' && valueNum && minP && valueNum >= minP ? 'Must be more than the discount' : null,
    validTo: validTo && validTo < validFrom ? 'Before the first day' : null,
    usageLimit: usageLimit.trim() && !(/^\d+$/.test(usageLimit) && Number(usageLimit) > 0) ? 'A number, or leave empty' : null,
    perUser: /^\d+$/.test(perUser) && Number(perUser) > 0 ? null : 'At least 1',
  };
  const ok = Object.values(errors).every((e) => !e);
  const show = (e: string | null) => (tried ? e : null);

  const full = () => ({
    code,
    title: title.trim(),
    description: description.trim() || title.trim(),
    discountType: type,
    discountValue: valueNum!,
    maxDiscount: type === 'PERCENT' ? maxP : null,
    minOrderValue: minP ?? 0,
    validFrom: `${validFrom}T00:00:00+05:30`,
    validTo: validTo ? `${validTo}T23:59:59+05:30` : null,
    usageLimit: usageLimit.trim() ? Number(usageLimit) : null,
    perUserLimit: Number(perUser),
    firstOrderOnly,
  });

  const save = useMutation({
    mutationFn: () => {
      const body = full();
      if (!coupon) return api('/admin/coupons', { body: { ...body, isActive: true } });
      // send only what changed, so nothing else is touched
      const before: Record<string, unknown> = {
        title: coupon.title,
        description: coupon.description,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        maxDiscount: coupon.maxDiscount,
        minOrderValue: coupon.minOrderValue,
        validFrom: dateInput(coupon.validFrom),
        validTo: dateInput(coupon.validTo) || null,
        usageLimit: coupon.usageLimit,
        perUserLimit: coupon.perUserLimit,
        firstOrderOnly: coupon.firstOrderOnly,
      };
      const after: Record<string, unknown> = { ...body, validFrom, validTo: validTo || null };
      const changed = Object.fromEntries(Object.keys(before).filter((k) => before[k] !== after[k]).map((k) => [k, body[k as keyof typeof body]]));
      if (Object.keys(changed).length === 0) return Promise.resolve(null);
      return api(`/admin/coupons/${coupon.id}`, { method: 'PATCH', body: changed });
    },
    onSuccess: (r) => {
      if (coupon && r === null) {
        onClose();
        return;
      }
      toast(coupon ? `Coupon ${code} saved` : `Coupon ${code} added and running`);
      void queryClient.invalidateQueries({ queryKey: ['coupons'] });
      onClose();
    },
    onError: (err) => toast(errorText(err).replace('Record already exists', `There is already a coupon called ${code}`), 'error'),
  });

  const preview = {
    code: code || 'CODE',
    title: title.trim() || 'What the customer gets',
    description: description.trim(),
    value: type === 'PERCENT' ? `${valueNum ?? 0}%` : rupees(valueNum ?? 0),
    terms: [minP ? `Min order ${rupees(minP)}` : 'No minimum order', type === 'PERCENT' && maxP ? `Max ${rupees(maxP)}` : null, validTo ? `Till ${dayName(validTo)}` : null]
      .filter(Boolean)
      .join(' · '),
  };

  return (
    <Modal
      title={coupon ? `Edit ${coupon.code}` : 'New coupon'}
      onClose={onClose}
      busy={save.isPending}
      size="xl"
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button kind="primary" busy={save.isPending} onClick={() => (setTried(true), ok && save.mutate())}>
            {coupon ? 'Save coupon' : 'Add coupon'}
          </Button>
        </>
      }
    >
      <div className="banner-editor">
        <div className="form-grid">
          <div className="form-row">
            <Field label="Code customers type" error={show(errors.code)} hint={coupon ? 'A code cannot be changed once made' : undefined}>
              {(id, d) => (
                <input
                  id={id}
                  aria-describedby={d}
                  className="input code-field"
                  placeholder="FISH100"
                  value={code}
                  readOnly={!!coupon}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20))}
                />
              )}
            </Field>
            <div className="field">
              <span className="field-label">Discount</span>
              <Segmented
                label="Discount type"
                value={type}
                onChange={setType}
                options={[
                  { key: 'FLAT', label: '₹ off' },
                  { key: 'PERCENT', label: '% off' },
                ]}
              />
            </div>
          </div>
          <Field label="Title (shown in the app)" error={show(errors.title)}>
            {(id) => <input id={id} className="input" maxLength={80} placeholder="₹100 off your first order" value={title} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <Field label="Details" optional>
            {(id) => <input id={id} className="input" maxLength={200} placeholder="e.g. On fresh fish and seafood" value={description} onChange={(e) => setDescription(e.target.value)} />}
          </Field>
          <div className="form-row">
            <Field label={type === 'FLAT' ? 'Amount off' : 'Percent off'} error={show(errors.value)}>
              {(id) =>
                type === 'FLAT' ? (
                  <Affix prefix="₹">
                    <input id={id} className="input" inputMode="decimal" placeholder="100" value={value} onChange={(e) => setValue(e.target.value)} />
                  </Affix>
                ) : (
                  <Affix suffix="%">
                    <input id={id} className="input" inputMode="numeric" placeholder="10" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 3))} />
                  </Affix>
                )
              }
            </Field>
            {type === 'PERCENT' ? (
              <Field label="Most it can save" optional error={show(errors.maxDiscount)} hint="Empty: no limit">
                {(id, d) => (
                  <Affix prefix="₹">
                    <input id={id} aria-describedby={d} className="input" inputMode="decimal" placeholder="150" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
                  </Affix>
                )}
              </Field>
            ) : null}
            <Field label="Minimum order" optional error={show(errors.minOrder)} hint="Empty: any order">
              {(id, d) => (
                <Affix prefix="₹">
                  <input id={id} aria-describedby={d} className="input" inputMode="decimal" placeholder="499" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
                </Affix>
              )}
            </Field>
          </div>
          <div className="form-row">
            <Field label="First day">
              {(id) => <input id={id} className="input" type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value || shopDate())} />}
            </Field>
            <Field label="Last day" optional error={show(errors.validTo)} hint="Empty: no end">
              {(id, d) => <input id={id} aria-describedby={d} className="input" type="date" min={validFrom} value={validTo} onChange={(e) => setValidTo(e.target.value)} />}
            </Field>
          </div>
          <div className="form-row">
            <Field label="Uses in total" optional error={show(errors.usageLimit)} hint="Empty: no limit">
              {(id, d) => <input id={id} aria-describedby={d} className="input" inputMode="numeric" placeholder="500" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value.replace(/\D/g, '').slice(0, 7))} />}
            </Field>
            <Field label="Uses per customer" error={show(errors.perUser)}>
              {(id) => <input id={id} className="input" inputMode="numeric" value={perUser} onChange={(e) => setPerUser(e.target.value.replace(/\D/g, '').slice(0, 3))} />}
            </Field>
          </div>
          <Switch label="Only for a customer’s first order" description="Brings new customers in. Old customers cannot use it." checked={firstOrderOnly} onChange={setFirstOrderOnly} />
        </div>

        <aside className="banner-editor-preview">
          <span className="field-label">In the app</span>
          <div className="app-coupon">
            <div className="app-coupon-stub">
              <strong>{preview.value}</strong>
              <span>OFF</span>
            </div>
            <div className="app-coupon-body">
              {firstOrderOnly ? <span className="app-badge app-badge-blue">First order only</span> : null}
              <strong>{preview.title}</strong>
              {preview.description ? <span className="app-coupon-desc">{preview.description}</span> : null}
              <span className="app-coupon-terms">{preview.terms}</span>
              <span className="app-coupon-foot">
                <code>{preview.code}</code>
                <span className="app-coupon-apply">Apply</span>
              </span>
            </div>
          </div>
          {coupon ? (
            <p className="muted small">
              Used {plural(coupon._count.redemptions, 'time')} so far. Changes apply to new orders only.
            </p>
          ) : (
            <p className="muted small">It starts running as soon as it is added, from the first day.</p>
          )}
        </aside>
      </div>
    </Modal>
  );
}
