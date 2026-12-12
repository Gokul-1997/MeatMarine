import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../api';
import { Badge, Button, Empty, ErrorState, Loading, PageHead } from '../components/ui';
import { plural, rupees } from '../format';
import { useShop } from '../shop';
import { toast } from '../toast';
import type { StockItem } from '../types';

type Show = 'all' | 'low' | 'out';

export function Stock() {
  const shop = useShop();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [edits, setEdits] = useState<Record<string, number>>({});

  const q = useQuery({
    queryKey: ['inventory', shop?.id],
    queryFn: () => api<{ items: StockItem[] }>(`/admin/inventory?storeId=${shop!.id}`).then((r) => r.items),
    enabled: !!shop,
  });

  const changed = Object.keys(edits).length;
  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  const save = useMutation({
    mutationFn: () =>
      api<{ updated: number }>('/admin/inventory', {
        method: 'PUT',
        body: { storeId: shop!.id, items: Object.entries(edits).map(([variantId, quantity]) => ({ variantId, quantity })) },
      }),
    onSuccess: (r) => {
      toast(`Stock saved for ${plural(r.updated, 'item')}`);
      setEdits({});
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    const out = new Map<string, StockItem[]>();
    for (const item of q.data ?? []) {
      // filter on the saved number, so a row does not vanish while you are changing it
      if (show === 'low' && item.quantity > 3) continue;
      if (show === 'out' && item.quantity > 0) continue;
      if (term && !`${item.product} ${item.localName ?? ''} ${item.variant} ${item.category}`.toLowerCase().includes(term)) continue;
      out.set(item.category, [...(out.get(item.category) ?? []), item]);
    }
    return [...out.entries()];
  }, [q.data, search, show]);

  function setQty(item: StockItem, qty: number) {
    const value = Math.max(0, Math.min(10_000, Math.round(qty)));
    setEdits((prev) => {
      const next = { ...prev };
      if (value === item.quantity) delete next[item.variantId];
      else next[item.variantId] = value;
      return next;
    });
  }

  if (q.isPending) return <Loading />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  return (
    <>
      <PageHead title="Stock" sub="How many packs you have of each item. Customers cannot order more than this, and 0 shows “Sold out” in the app." />
      <div className="toolbar">
        <input type="search" className="search" placeholder="Search items" aria-label="Search items" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="chips" role="tablist" aria-label="Show">
        {(
          [
            ['all', 'All items'],
            ['low', '3 or less'],
            ['out', 'Sold out'],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={show === key} className={`chip ${show === key ? 'is-active' : ''}`} onClick={() => setShow(key)}>
            {label}
          </button>
        ))}
      </div>

      {groups.length === 0 ? (
        <Empty title="Nothing to show">{search ? 'No item matches this search.' : 'No items in this view.'}</Empty>
      ) : (
        groups.map(([category, items]) => (
          <section key={category} className="card stock-group">
            <h2 className="group-title">{category}</h2>
            <ul className="stock-list">
              {items.map((item) => {
                const qty = edits[item.variantId] ?? item.quantity;
                const dirty = item.variantId in edits;
                return (
                  <li key={item.variantId} className={`stock-row ${dirty ? 'is-dirty' : ''}`}>
                    <div className="stock-name">
                      <strong>{item.product}</strong>
                      <span className="muted small">
                        {item.variant} · {rupees(item.price)}
                        {item.localName ? ` · ${item.localName}` : ''}
                      </span>
                    </div>
                    <div className="stock-edit">
                      {qty === 0 ? <Badge tone="bad">Sold out</Badge> : qty <= 3 ? <Badge tone="warn">Low</Badge> : null}
                      <div className="stepper">
                        <button type="button" aria-label={`One less ${item.product} ${item.variant}`} onClick={() => setQty(item, qty - 1)} disabled={qty <= 0}>
                          −
                        </button>
                        <input
                          inputMode="numeric"
                          aria-label={`Packs of ${item.product} ${item.variant}`}
                          value={String(qty)}
                          onChange={(e) => setQty(item, Number(e.target.value.replace(/\D/g, '') || 0))}
                          onFocus={(e) => e.target.select()}
                        />
                        <button type="button" aria-label={`One more ${item.product} ${item.variant}`} onClick={() => setQty(item, qty + 1)}>
                          +
                        </button>
                      </div>
                      <Button small kind="ghost" disabled={qty === 0} onClick={() => setQty(item, 0)}>
                        Sold out
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {changed ? (
        <div className="savebar" role="region" aria-label="Unsaved stock changes">
          <span>
            <strong>{plural(changed, 'change')}</strong> not saved yet
          </span>
          <div>
            <Button onClick={() => setEdits({})} disabled={save.isPending}>
              Undo
            </Button>
            <Button kind="primary" busy={save.isPending} onClick={() => save.mutate()}>
              Save stock
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
