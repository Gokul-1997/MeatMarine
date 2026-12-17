import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, PackageSearch, Plus } from 'lucide-react';
import { api, errorText } from '../api';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, PageLoading, SaveBar, SearchInput, Tabs } from '../components/ui';
import { ProductThumb } from '../components/Thumb';
import { plural, rupees } from '../format';
import { useRoute } from '../router';
import { useShop } from '../shop';
import { toast } from '../toast';
import { useUnsavedGuard } from '../unsaved';
import type { StockItem } from '../types';

type Show = 'all' | 'low' | 'out';
const LOW = 3;

export function Stock() {
  const shop = useShop();
  const { query } = useRoute();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<Show>(() => (['low', 'out'].includes(query.get('show') ?? '') ? (query.get('show') as Show) : 'all'));
  const [edits, setEdits] = useState<Record<string, number>>({});

  const q = useQuery({
    queryKey: ['inventory', shop?.id],
    queryFn: () => api<{ items: StockItem[] }>(`/admin/inventory?storeId=${shop!.id}`).then((r) => r.items),
    enabled: !!shop,
  });

  const changed = Object.keys(edits).length;
  useUnsavedGuard(changed > 0, 'Your stock changes are not saved. Leave without saving?');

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
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const counts = useMemo(() => {
    const items = q.data ?? [];
    return { all: items.length, low: items.filter((i) => i.quantity <= LOW).length, out: items.filter((i) => i.quantity === 0).length };
  }, [q.data]);

  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    const out = new Map<string, StockItem[]>();
    for (const item of q.data ?? []) {
      // filter on the saved number, so a row does not vanish while you are changing it
      if (show === 'low' && item.quantity > LOW) continue;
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

  if (q.isPending) return <PageLoading rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  return (
    <div className={changed ? 'has-savebar' : undefined}>
      <PageHeader title="Stock" description={`Packs ready to sell at ${shop?.name ?? 'the shop'}. Customers cannot order more than this, and 0 shows “Sold out” in the app.`} />

      <Card flush className="list-card">
        <div className="list-toolbar">
          <Tabs
            label="Show"
            value={show}
            onChange={setShow}
            items={[
              { key: 'all', label: 'All items', count: counts.all },
              { key: 'low', label: `${LOW} or less`, count: counts.low },
              { key: 'out', label: 'Sold out', count: counts.out },
            ]}
          />
          <div className="list-toolbar-row">
            <SearchInput value={search} onChange={setSearch} placeholder="Search items" shortcut />
          </div>
        </div>

        {groups.length === 0 ? (
          <EmptyState icon={PackageSearch} title="Nothing to show">
            {search ? 'No item matches this search.' : show === 'out' ? 'Nothing is sold out.' : 'No items in this view.'}
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table stock-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num hide-sm">Price</th>
                  <th className="hide-sm">Status</th>
                  <th className="num">Packs in stock</th>
                </tr>
              </thead>
              {groups.map(([category, items]) => (
                <tbody key={category}>
                  <tr className="group-row">
                    <th colSpan={4} scope="colgroup">
                      {category} <span className="group-count">{items.length}</span>
                    </th>
                  </tr>
                  {items.map((item) => {
                    const qty = edits[item.variantId] ?? item.quantity;
                    const dirty = item.variantId in edits;
                    return (
                      <tr key={item.variantId} className={dirty ? 'is-dirty' : undefined}>
                        <td>
                          <div className="cell-product">
                            <ProductThumb imageUrl={item.imageUrl} slug={item.slug} kind={item.kind} size={40} />
                            <div>
                              <div className="cell-strong">{item.product}</div>
                              <div className="cell-sub">
                                {item.variant}
                                {item.localName ? ` · ${item.localName}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="num hide-sm">{rupees(item.price)}</td>
                        <td className="hide-sm">
                          {qty === 0 ? <Badge tone="danger">Sold out</Badge> : qty <= LOW ? <Badge tone="warning">Low</Badge> : <Badge tone="success">In stock</Badge>}
                          {dirty ? <span className="was">was {item.quantity}</span> : null}
                        </td>
                        <td className="num">
                          <div className="stock-edit">
                            <div className="qty-stepper">
                              <button type="button" aria-label={`One less ${item.product} ${item.variant}`} onClick={() => setQty(item, qty - 1)} disabled={qty <= 0}>
                                <Minus size={15} aria-hidden />
                              </button>
                              <input
                                inputMode="numeric"
                                aria-label={`Packs of ${item.product} ${item.variant}`}
                                value={String(qty)}
                                onChange={(e) => setQty(item, Number(e.target.value.replace(/\D/g, '') || 0))}
                                onFocus={(e) => e.target.select()}
                              />
                              <button type="button" aria-label={`One more ${item.product} ${item.variant}`} onClick={() => setQty(item, qty + 1)}>
                                <Plus size={15} aria-hidden />
                              </button>
                            </div>
                            <Button size="sm" kind="ghost" className="hide-sm" disabled={qty === 0} onClick={() => setQty(item, 0)}>
                              Sold out
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </Card>

      {changed ? (
        <SaveBar
          message={
            <>
              <strong>{plural(changed, 'change')}</strong> not saved yet
            </>
          }
          onDiscard={() => setEdits({})}
          onSave={() => save.mutate()}
          busy={save.isPending}
          saveLabel="Save stock"
        />
      ) : null}
    </div>
  );
}
