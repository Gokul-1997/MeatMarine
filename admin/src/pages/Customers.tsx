import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Phone, Users, Wallet } from 'lucide-react';
import { api, errorText, qs } from '../api';
import { Affix, Avatar, Badge, Button, Card, EmptyState, ErrorState, Field, IconButton, Modal, PageHeader, PageLoading, Pager, SearchInput } from '../components/ui';
import { dateTime, phone, rupees, toPaise } from '../format';
import { href } from '../router';
import { toast } from '../toast';
import type { Customer } from '../types';

const LIMIT = 25;

export function Customers() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [crediting, setCrediting] = useState<Customer | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  const q = useQuery({
    queryKey: ['customers', search, page],
    queryFn: () => api<{ customers: Customer[]; total: number }>(`/admin/customers${qs({ search, page, limit: LIMIT })}`),
    placeholderData: keepPreviousData,
  });

  if (q.isPending) return <PageLoading rows={8} />;

  return (
    <>
      <PageHeader
        title="Customers"
        description="Everyone who has logged in to the app, newest first."
        meta={q.data ? <Badge tone="neutral">{q.data.total.toLocaleString('en-IN')}</Badge> : null}
      />
      <Card flush>
        <div className="card-toolbar">
          <SearchInput value={text} onChange={setText} placeholder="Search by name or phone number" shortcut />
          {q.isFetching && !q.isPending ? <span className="spinner spinner-sm" aria-label="Searching" /> : null}
        </div>
        {q.error ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
        ) : q.data.customers.length === 0 ? (
          <EmptyState compact icon={Users} title={search ? 'No customer matches this search' : 'No customers yet'}>
            {search ? 'Try part of the phone number, or the first name.' : 'Customers show here after they log in to the app.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th className="num">Orders</th>
                    <th className="num hide-sm">Wallet</th>
                    <th className="hide-sm">Joined</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.customers.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <div className="person">
                          <Avatar name={c.name} phone={c.phone} size={36} />
                          <div className="person-text">
                            <strong>
                              {c.name || <span className="muted">No name yet</span>}
                              {c.isBlocked ? (
                                <>
                                  {' '}
                                  <Badge tone="danger">Blocked</Badge>
                                </>
                              ) : null}
                            </strong>
                            <span className="muted small tabular">+91 {phone(c.phone)}</span>
                          </div>
                        </div>
                      </td>
                      <td className="num">
                        {c._count.orders > 0 ? (
                          <a href={href('orders', undefined, { s: 'all', q: c.phone })} title="See this customer’s orders">
                            {c._count.orders.toLocaleString('en-IN')}
                          </a>
                        ) : (
                          <span className="muted">0</span>
                        )}
                      </td>
                      <td className="num hide-sm">{c.walletBalance > 0 ? rupees(c.walletBalance) : <span className="muted">₹0</span>}</td>
                      <td className="hide-sm muted small">{dateTime(c.createdAt)}</td>
                      <td className="actions">
                        <IconButton icon={Phone} label={`Call ${c.name || 'customer'}`} size="sm" onClick={() => (window.location.href = `tel:+91${c.phone}`)} />
                        <IconButton
                          icon={MessageCircle}
                          label={`WhatsApp ${c.name || 'customer'}`}
                          size="sm"
                          className="hide-sm"
                          onClick={() => window.open(`https://wa.me/91${c.phone}`, '_blank', 'noopener')}
                        />
                        <Button size="sm" icon={Wallet} onClick={() => setCrediting(c)} aria-label={`Add wallet money for ${c.name || 'customer'}`}>
                          <span className="hide-sm">Add money</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} limit={LIMIT} total={q.data.total} onPage={setPage} />
          </>
        )}
      </Card>
      {crediting ? <CreditDialog customer={crediting} onClose={() => setCrediting(null)} /> : null}
    </>
  );
}

const QUICK = [50, 100, 200];
const REASONS = ['Sorry for the late delivery', 'Weight was less than ordered', 'Item was missing', 'Thank you for being a regular customer'];

function CreditDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const paise = toPaise(amount);
  const amountError = paise === null || paise <= 0 ? 'Enter an amount' : paise > 1_000_000 ? 'At most ₹10,000 at a time' : null;
  const reasonError = reason.trim().length < 3 ? 'Write a short reason' : null;
  const who = customer.name || `+91 ${phone(customer.phone)}`;

  const credit = useMutation({
    mutationFn: () => api(`/admin/customers/${customer.id}/wallet-credit`, { body: { amount: paise, reason: reason.trim() } }),
    onSuccess: () => {
      toast(`${rupees(paise!)} added to ${who}’s wallet`);
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      onClose();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  return (
    <Modal
      title="Add money to wallet"
      description={`${who} · wallet now ${rupees(customer.walletBalance)}`}
      onClose={onClose}
      busy={credit.isPending}
      footer={
        <>
          <Button onClick={onClose} disabled={credit.isPending}>
            Cancel
          </Button>
          <Button kind="primary" busy={credit.isPending} onClick={() => (setTried(true), !amountError && !reasonError && credit.mutate())}>
            Add {paise && !amountError ? rupees(paise) : 'money'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Amount" error={tried ? amountError : null}>
          {(id) => (
            <div className="quick-amounts">
              <Affix prefix="₹">
                <input id={id} className="input" inputMode="decimal" placeholder="100" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Affix>
              {QUICK.map((r) => (
                <button key={r} type="button" className={`chip ${amount === String(r) ? 'is-active' : ''}`} onClick={() => setAmount(String(r))}>
                  ₹{r}
                </button>
              ))}
            </div>
          )}
        </Field>
        <Field label="Reason" hint="The customer sees this in their wallet" error={tried ? reasonError : null}>
          {(id, d) => <input id={id} aria-describedby={d} className="input" maxLength={120} placeholder="e.g. Sorry for the late delivery" value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <div className="chips" aria-label="Common reasons">
          {REASONS.map((r) => (
            <button key={r} type="button" className={`chip ${reason === r ? 'is-active' : ''}`} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </div>
        <p className="muted small">The customer can spend wallet money on their next orders. It cannot be taken back from here.</p>
      </div>
    </Modal>
  );
}
