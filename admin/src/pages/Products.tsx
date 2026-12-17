import { useMemo, useState } from 'react';
import { ChevronRight, Fish, ImagePlus, Plus, SearchX } from 'lucide-react';
import { Badge, Callout, Card, EmptyState, ErrorState, LinkButton, PageHeader, PageLoading, SearchInput, Tabs } from '../components/ui';
import { ProductThumb } from '../components/Thumb';
import { plural, rupees } from '../format';
import { sampleProductPhoto } from '../placeholders';
import { useCategories, useProducts } from '../queries';
import { href, navigate, useRoute } from '../router';
import type { Product } from '../types';

type Show = 'all' | 'live' | 'hidden' | 'photo';

const activeSizes = (p: Product) => p.variants.filter((v) => v.isActive);

function priceText(p: Product) {
  const prices = activeSizes(p).map((v) => v.price);
  if (!prices.length) return '—';
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? rupees(min) : `${rupees(min)} – ${rupees(max)}`;
}

function stockOf(p: Product) {
  const sizes = activeSizes(p);
  if (!sizes.length || sizes.some((v) => v.stock === null || v.stock === undefined)) return null;
  return sizes.reduce((s, v) => s + (v.stock ?? 0), 0);
}

export function Products() {
  const { query } = useRoute();
  const products = useProducts();
  const categories = useCategories();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(query.get('category') ?? '');
  const [show, setShow] = useState<Show>('all');

  const all = products.data ?? [];
  const counts = {
    all: all.length,
    live: all.filter((p) => p.isActive).length,
    hidden: all.filter((p) => !p.isActive).length,
    photo: all.filter((p) => p.imageUrls.length === 0).length,
  };
  const samples = all.filter((p) => p.imageUrls.length === 0 && sampleProductPhoto(p.slug)).length;

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return all.filter((p) => {
      if (category && p.categoryId !== category) return false;
      if (show === 'live' && !p.isActive) return false;
      if (show === 'hidden' && p.isActive) return false;
      if (show === 'photo' && p.imageUrls.length > 0) return false;
      if (term && !`${p.name} ${p.localName ?? ''} ${p.category.name} ${p.tags.join(' ')}`.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [all, search, category, show]);

  if (products.isPending) return <PageLoading rows={8} />;
  if (products.error) return <ErrorState error={products.error} onRetry={() => void products.refetch()} />;

  return (
    <>
      <PageHeader
        title="Products"
        description={`${plural(counts.all, 'product')} · ${counts.live} showing in the app`}
        actions={
          <LinkButton kind="primary" icon={Plus} href={href('products', 'new')}>
            Add product
          </LinkButton>
        }
      />

      {counts.photo > 0 && show !== 'photo' ? (
        <Callout
          tone="info"
          icon={ImagePlus}
          title={`${plural(counts.photo, 'product')} without your own photo`}
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShow('photo')}>
              Show them
            </button>
          }
        >
          {samples > 0 ? `The app shows a sample photo for ${samples === counts.photo ? 'these' : `${samples} of them`} until you add a photo of your own fish and meat.` : 'Customers trust real photos of your own fish and meat. Add one on each product page.'}
        </Callout>
      ) : null}

      <Card flush className="list-card">
        <div className="list-toolbar">
          <Tabs
            label="Show"
            value={show}
            onChange={setShow}
            items={[
              { key: 'all', label: 'All', count: counts.all },
              { key: 'live', label: 'In the app', count: counts.live },
              { key: 'hidden', label: 'Hidden', count: counts.hidden },
              { key: 'photo', label: 'Needs photo', count: counts.photo },
            ]}
          />
          <div className="list-toolbar-row">
            <SearchInput value={search} onChange={setSearch} placeholder="Search by name, Tamil name or word" shortcut />
            <select className="input select-inline" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {rows.length === 0 ? (
          all.length === 0 ? (
            <EmptyState
              icon={Fish}
              title="No products yet"
              action={
                <LinkButton kind="primary" icon={Plus} href={href('products', 'new')}>
                  Add your first product
                </LinkButton>
              }
            />
          ) : (
            <EmptyState icon={SearchX} title="No product matches">
              Try another word or category.
            </EmptyState>
          )
        ) : (
          <div className="table-wrap">
            <table className="table table-click products-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="hide-sm">Category</th>
                  <th className="hide-sm">Sizes</th>
                  <th className="num">Price</th>
                  <th className="num hide-sm">In stock</th>
                  <th className="hide-sm">Status</th>
                  <th>
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const stock = stockOf(p);
                  const sample = p.imageUrls.length === 0;
                  return (
                    <tr key={p.id} onClick={() => navigate('products', p.id)} className={p.isActive ? undefined : 'is-muted'}>
                      <td>
                        <div className="cell-product">
                          <ProductThumb imageUrl={p.imageUrls[0]} slug={p.slug} kind={p.kind} size={48} />
                          <div>
                            <a className="cell-title" href={href('products', p.id)} onClick={(e) => e.stopPropagation()}>
                              {p.name}
                            </a>
                            <div className="cell-sub">
                              {p.localName ? <span className="tamil">{p.localName}</span> : null}
                              {p.localName && sample ? ' · ' : null}
                              {sample ? <span className="sample-note">{sampleProductPhoto(p.slug) ? 'Sample photo' : 'No photo'}</span> : null}
                            </div>
                            {p.isActive ? null : (
                              <Badge tone="neutral" dot className="show-sm">
                                Hidden
                              </Badge>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="hide-sm">{p.category.name}</td>
                      <td className="hide-sm cell-sub">
                        {activeSizes(p)
                          .map((v) => v.label)
                          .join(', ') || 'None shown'}
                      </td>
                      <td className="num cell-strong nowrap">{priceText(p)}</td>
                      <td className="num hide-sm">
                        {stock === null ? '—' : stock === 0 ? <Badge tone="danger">Sold out</Badge> : <span className={stock <= 3 ? 'text-warning' : undefined}>{stock}</span>}
                      </td>
                      <td className="hide-sm">
                        <div className="badge-row">
                          {p.isActive ? (
                            <Badge tone="success" dot>
                              In the app
                            </Badge>
                          ) : (
                            <Badge tone="neutral" dot>
                              Hidden
                            </Badge>
                          )}
                          {p.isTodaysCatch ? <Badge tone="info">Today’s catch</Badge> : null}
                          {p.isBestseller ? <Badge tone="warning">Bestseller</Badge> : null}
                        </div>
                      </td>
                      <td className="cell-action">
                        <ChevronRight className="row-chevron" aria-hidden size={18} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
