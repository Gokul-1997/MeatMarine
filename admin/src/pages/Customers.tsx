import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, qs } from '../api';
import { Badge, Button, Empty, ErrorState, Field, Loading, Modal, PageHead, Pager } from '../components/ui';
import { dateTime, phone, plural, rupees, toPaise } from '../format';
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
    }, 350);
    return () => clearTimeout(t);
  }, [text]);

  const q = useQuery({
    queryKey: ['customers', search, page],
    queryFn: () => api<{ customers: Customer[]; total: number }>(`/admin/customers${qs({ search, page, limit: LIMIT })}`),
    placeholderData: (prev) => prev,
  });

  return (
    <>
      <PageHead title="Customers" sub="Everyone who has logged in to the app. Newest first." />
      <div className="toolbar">
        <input type="search" className="search" placeholder="Search name or phone" aria-label="Search name or phone" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.customers.length === 0 ? (
        <Empty title={search ? 'No customer matches this search' : 'No customers yet'} />
      ) : (
        <>
          <p className="muted small list-count">{plural(q.data.total, 'customer')}</p>
          <div className="card table-card">
            <table className="table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th className="num">Orders</th>
                  <th className="num">Wallet</th>
                  <th>Joined</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {q.data.customers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.name || 'No name yet'}</strong>
                      <div className="muted small">
                        <a href={`tel:+91${c.phone}`}>+91 {phone(c.phone)}</a>
                        {c.isBlocked ? (
                          <>
                            {' '}
                            <Badge tone="bad">Blocked</Badge>
                          </>
                        ) : null}
                      </div>
                    </td>
                    <td className="num">
                      {c._count.orders > 0 ? <a href={href('orders', undefined, { s: 'all', q: c.phone })}>{c._count.orders}</a> : 0}
                    </td>
                    <td className="num">{rupees(c.walletBalance)}</td>
                    <td className="muted small">{dateTime(c.createdAt)}</td>
                    <td className="actions">
                      <Button small onClick={() => setCrediting(c)}>
                        Add wallet money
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
      {crediting ? <CreditDialog customer={crediting} onClose={() => setCrediting(null)} /> : null}
    </>
  );
}

function CreditDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const paise = toPaise(amount);
  const amountError = paise === null || paise <= 0 ? 'Enter an amount' : paise > 1_000_000 ? 'At most ₹10,000 at a time' : null;
  const reasonError = reason.trim().length < 3 ? 'Write a short reason' : null;
  const [tried, setTried] = useState(false);

  const credit = useMutation({
    mutationFn: () => api(`/admin/customers/${customer.id}/wallet-credit`, { body: { amount: paise, reason: reason.trim() } }),
    onSuccess: () => {
      toast(`${rupees(paise!)} added to ${customer.name || `+91 ${phone(customer.phone)}`}'s wallet`);
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      onClose();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  return (
    <Modal
      title="Add money to wallet"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="primary" busy={credit.isPending} onClick={() => (setTried(true), !amountError && !reasonError && credit.mutate())}>
            Add {paise && !amountError ? rupees(paise) : 'money'}
          </Button>
        </>
      }
    >
      <p>
        <strong>{customer.name || 'Customer'}</strong> · +91 {phone(customer.phone)} · wallet now {rupees(customer.walletBalance)}
      </p>
      <div className="form-grid">
        <Field label="Amount (₹)" error={tried ? amountError : null}>
          {(id) => <input id={id} className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label="Reason (the customer sees this)" error={tried ? reasonError : null}>
          {(id) => (
            <input id={id} className="input" maxLength={120} placeholder="Sorry for the late delivery" value={reason} onChange={(e) => setReason(e.target.value)} />
          )}
        </Field>
      </div>
      <p className="muted small">The customer can use wallet money on their next orders. This cannot be taken back from here.</p>
    </Modal>
  );
}
