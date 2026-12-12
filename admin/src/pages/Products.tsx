import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../api';
import { Badge, Button, Empty, ErrorState, Loading, PageHead, Switch } from '../components/ui';
import { paiseInput, rupees, toPaise, weight } from '../format';
import { toast } from '../toast';
import type { Product, Variant } from '../types';

function useSaved(queryKey = ['products']) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
  };
}

export function Products() {
  const [search, setSearch] = useState('');
  const q = useQuery({ queryKey: ['products'], queryFn: () => api<{ products: Product[] }>('/admin/products').then((r) => r.products) });

  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    const map = new Map<string, { name: string; sort: number; products: Product[] }>();
    for (const p of q.data ?? []) {
      if (term && !`${p.name} ${p.localName ?? ''} ${p.category.name}`.toLowerCase().includes(term)) continue;
      const g = map.get(p.category.id) ?? { name: p.category.name, sort: p.category.sortOrder, products: [] };
      g.products.push(p);
      map.set(p.category.id, g);
    }
    return [...map.values()].sort((a, b) => a.sort - b.sort);
  }, [q.data, search]);

  if (q.isPending) return <Loading />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  return (
    <>
      <PageHead title="Products" sub="Change prices and choose what customers see in the app. Changes show in the app at once." />
      <div className="toolbar">
        <input type="search" className="search" placeholder="Search products" aria-label="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {groups.length === 0 ? (
        <Empty title="No product matches this search" />
      ) : (
        groups.map((g) => (
          <section key={g.name} className="product-group">
            <h2 className="group-title">{g.name}</h2>
            <div className="product-grid">
              {g.products.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        ))
      )}
    </>
  );
}

function ProductCard({ product: p }: { product: Product }) {
  const saved = useSaved();
  const [note, setNote] = useState(p.catchNote ?? '');
  const update = useMutation({
    mutationFn: (body: Partial<Pick<Product, 'isActive' | 'isBestseller' | 'isTodaysCatch' | 'catchNote'>>) =>
      api(`/admin/products/${p.id}`, { method: 'PATCH', body }),
    onSuccess: () => {
      toast(`${p.name} updated`);
      saved();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  return (
    <article className={`card product ${p.isActive ? '' : 'is-hidden'}`}>
      <header className="product-head">
        <div>
          <h3>{p.name}</h3>
          {p.localName ? <span className="muted small">{p.localName}</span> : null}
        </div>
        {!p.isActive ? <Badge tone="muted">Hidden</Badge> : p.isTodaysCatch ? <Badge tone="info">Today's catch</Badge> : null}
      </header>

      <div className="switches">
        <Switch label="Show in app" checked={p.isActive} disabled={update.isPending} onChange={(v) => update.mutate({ isActive: v })} />
        <Switch label="Bestseller" checked={p.isBestseller} disabled={update.isPending} onChange={(v) => update.mutate({ isBestseller: v })} />
        <Switch label="Today's catch" checked={p.isTodaysCatch} disabled={update.isPending} onChange={(v) => update.mutate({ isTodaysCatch: v })} />
      </div>

      {p.isTodaysCatch ? (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            update.mutate({ catchNote: note.trim() });
          }}
        >
          <input
            className="input"
            maxLength={80}
            placeholder="e.g. Fresh from the boat this morning"
            aria-label={`Note for ${p.name}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button small type="submit" disabled={note.trim() === (p.catchNote ?? '')} busy={update.isPending}>
            Save note
          </Button>
        </form>
      ) : null}

      <ul className="variants">
        {p.variants.map((v) => (
          // a new key when the saved price changes, so the boxes show the latest saved values
          <VariantRow key={`${v.id}:${v.mrp}:${v.price}`} variant={v} />
        ))}
      </ul>
    </article>
  );
}

function VariantRow({ variant: v }: { variant: Variant }) {
  const saved = useSaved();
  const [mrp, setMrp] = useState(paiseInput(v.mrp));
  const [price, setPrice] = useState(paiseInput(v.price));
  const mrpP = toPaise(mrp);
  const priceP = toPaise(price);
  const changed = mrpP !== v.mrp || priceP !== v.price;
  const problem =
    mrpP === null || mrpP <= 0 ? 'Enter the MRP' : priceP === null || priceP <= 0 ? 'Enter the price' : priceP > mrpP ? 'Price is more than MRP' : null;

  const update = useMutation({
    mutationFn: (body: Partial<Pick<Variant, 'mrp' | 'price' | 'isActive'>>) => api(`/admin/variants/${v.id}`, { method: 'PATCH', body }),
    onSuccess: () => {
      toast('Saved');
      saved();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const off = mrpP && priceP && mrpP > priceP ? Math.round(((mrpP - priceP) / mrpP) * 100) : 0;
  return (
    <li className={`variant ${v.isActive ? '' : 'is-hidden'}`}>
      <div className="variant-name">
        <strong>{v.label}</strong>
        <span className="muted small">
          {weight(v.grossWeightG)} before cleaning · about {weight(v.netWeightG)} after
          {v.pieces ? ` · ${v.pieces} pieces` : ''}
        </span>
      </div>
      <form
        className="variant-edit"
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem && changed) update.mutate({ mrp: mrpP!, price: priceP! });
        }}
      >
        <label className="money">
          <span>MRP ₹</span>
          <input inputMode="decimal" value={mrp} onChange={(e) => setMrp(e.target.value)} aria-label={`MRP of ${v.label}`} />
        </label>
        <label className="money">
          <span>Price ₹</span>
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-label={`Selling price of ${v.label}`} />
        </label>
        {changed ? (
          <Button small kind="primary" type="submit" disabled={!!problem} busy={update.isPending}>
            Save
          </Button>
        ) : off > 0 ? (
          <span className="muted small">{off}% off</span>
        ) : null}
        <Switch label="Show" checked={v.isActive} disabled={update.isPending} onChange={(on) => update.mutate({ isActive: on })} />
      </form>
      {changed && problem ? <span className="field-error">{problem}</span> : null}
      {changed && !problem ? (
        <span className="muted small">
          Was {rupees(v.price)} (MRP {rupees(v.mrp)})
        </span>
      ) : null}
    </li>
  );
}
