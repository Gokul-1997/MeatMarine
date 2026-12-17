import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ComponentType,
  type ReactNode,
} from 'react';
import { CircleAlert, CircleCheck, Search, WifiOff, X, type LucideProps } from 'lucide-react';
import { ApiError, errorText } from '../api';
import { STATUS } from '../format';
import { dismiss, useToasts } from '../toast';
import type { OrderStatus } from '../types';

export type Icon = ComponentType<LucideProps>;
type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost';
type Size = 'sm' | 'md' | 'lg';

function buttonClass(kind: ButtonKind, size: Size, block?: boolean, iconOnly?: boolean, extra?: string) {
  return ['btn', `btn-${kind}`, `btn-${size}`, block ? 'btn-block' : '', iconOnly ? 'btn-icon' : '', extra ?? ''].filter(Boolean).join(' ');
}

interface ButtonOwnProps {
  kind?: ButtonKind;
  size?: Size;
  busy?: boolean;
  icon?: Icon;
  iconRight?: Icon;
  block?: boolean;
}

export function Button({
  kind = 'secondary',
  size = 'md',
  busy,
  icon: IconLeft,
  iconRight: IconRight,
  block,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & ButtonOwnProps) {
  return (
    <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={buttonClass(kind, size, block, !children, className)}>
      {busy ? <span className="spinner spinner-sm" aria-hidden /> : IconLeft ? <IconLeft aria-hidden size={size === 'sm' ? 15 : 16} strokeWidth={2} /> : null}
      {children}
      {IconRight && !busy ? <IconRight aria-hidden size={size === 'sm' ? 15 : 16} strokeWidth={2} /> : null}
    </button>
  );
}

/** A link that looks like a button. */
export function LinkButton({
  kind = 'secondary',
  size = 'md',
  icon: IconLeft,
  iconRight: IconRight,
  block,
  className,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & Omit<ButtonOwnProps, 'busy'>) {
  return (
    <a {...rest} className={buttonClass(kind, size, block, !children, className)}>
      {IconLeft ? <IconLeft aria-hidden size={size === 'sm' ? 15 : 16} strokeWidth={2} /> : null}
      {children}
      {IconRight ? <IconRight aria-hidden size={size === 'sm' ? 15 : 16} strokeWidth={2} /> : null}
    </a>
  );
}

/** A square button with only an icon; the label is read out and shown on hover. */
export function IconButton({
  icon: I,
  label,
  kind = 'ghost',
  size = 'md',
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: Icon; label: string; kind?: ButtonKind; size?: Size }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={buttonClass(kind, size, false, true, className)}>
      <I aria-hidden size={size === 'sm' ? 15 : size === 'lg' ? 20 : 17} strokeWidth={2} />
    </button>
  );
}

export type Tone = 'neutral' | 'brand' | 'info' | 'violet' | 'success' | 'warning' | 'danger';

export function Badge({ tone = 'neutral', dot, icon: I, children, className }: { tone?: Tone; dot?: boolean; icon?: Icon; children: ReactNode; className?: string }) {
  return (
    <span className={`badge badge-${tone} ${className ?? ''}`}>
      {dot ? <span className="badge-dot" aria-hidden /> : null}
      {I ? <I aria-hidden size={12} strokeWidth={2.4} /> : null}
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  const s = STATUS[status];
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  footer,
  className,
  flush,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** no padding inside (tables, lists that run edge to edge) */
  flush?: boolean;
  id?: string;
}) {
  return (
    <section className={`card ${className ?? ''}`} id={id}>
      {title || actions ? (
        <header className="card-head">
          <div className="card-titles">
            {title ? <h2 className="card-title">{title}</h2> : null}
            {description ? <p className="card-desc">{description}</p> : null}
          </div>
          {actions ? <div className="card-actions">{actions}</div> : null}
        </header>
      ) : null}
      {children !== undefined ? <div className={flush ? 'card-flush' : 'card-body'}>{children}</div> : null}
      {footer ? <footer className="card-foot">{footer}</footer> : null}
    </section>
  );
}

export function PageHeader({
  title,
  description,
  back,
  meta,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div className="page-header-main">
        {back ? (
          <a className="back-link" href={back.href}>
            <span aria-hidden>←</span> {back.label}
          </a>
        ) : null}
        <div className="page-title-row">
          <h1 className="page-title">{title}</h1>
          {meta}
        </div>
        {description ? <p className="page-desc">{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon: I,
  href,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: Icon;
  href?: string;
  tone?: 'brand' | 'info' | 'success' | 'warning' | 'violet' | 'neutral';
}) {
  const body = (
    <>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {I ? (
          <span className={`stat-icon stat-icon-${tone ?? 'neutral'}`} aria-hidden>
            <I size={17} strokeWidth={2} />
          </span>
        ) : null}
      </div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </>
  );
  return href ? (
    <a className={`stat stat-link ${tone === 'brand' ? 'stat-alert' : ''}`} href={href}>
      {body}
    </a>
  ) : (
    <div className="stat">{body}</div>
  );
}

export function Callout({ tone = 'info', icon: I, title, children, action }: { tone?: Tone; icon?: Icon; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={`callout callout-${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      {I ? <I className="callout-icon" aria-hidden size={18} strokeWidth={2} /> : null}
      <div className="callout-body">
        {title ? <strong className="callout-title">{title}</strong> : null}
        {children ? <div className="callout-text">{children}</div> : null}
      </div>
      {action ? <div className="callout-action">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ width, height = 14, radius, className }: { width?: number | string; height?: number | string; radius?: number; className?: string }) {
  return <span className={`skeleton ${className ?? ''}`} style={{ width, height, borderRadius: radius }} aria-hidden />;
}

/** Placeholder while a page loads: a header and a few grey blocks in the page's shape. */
export function PageLoading({ rows = 6, stats = false }: { rows?: number; stats?: boolean }) {
  return (
    <div className="page-loading" role="status" aria-label="Loading">
      <div className="page-header">
        <div className="page-header-main">
          <Skeleton width={220} height={26} />
          <Skeleton width={360} height={14} />
        </div>
      </div>
      {stats ? (
        <div className="stats">
          {[0, 1, 2, 3].map((i) => (
            <div className="stat" key={i}>
              <Skeleton width={90} />
              <Skeleton width={120} height={28} />
              <Skeleton width={140} height={12} />
            </div>
          ))}
        </div>
      ) : null}
      <div className="card">
        <div className="card-body skeleton-rows">
          {Array.from({ length: rows }, (_, i) => (
            <div className="skeleton-row" key={i}>
              <Skeleton width={40} height={40} radius={8} />
              <div className="skeleton-lines">
                <Skeleton width={`${50 + ((i * 17) % 30)}%`} />
                <Skeleton width={`${25 + ((i * 11) % 20)}%`} height={12} />
              </div>
              <Skeleton width={70} height={24} radius={999} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden />
      {label ? <span>{label}</span> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const offline = error instanceof ApiError && (error.code === 'NETWORK' || error.status >= 502);
  const I = offline ? WifiOff : CircleAlert;
  return (
    <div className={`state state-error ${compact ? 'state-compact' : ''}`} role="alert">
      <span className="state-icon state-icon-danger" aria-hidden>
        <I size={22} strokeWidth={2} />
      </span>
      <strong>{offline ? 'Can’t reach the server' : 'This could not be loaded'}</strong>
      <span className="state-text">{errorText(error)}</span>
      {onRetry ? (
        <Button size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ icon: I, title, children, action, compact }: { icon?: Icon; title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={`state ${compact ? 'state-compact' : ''}`}>
      {I ? (
        <span className="state-icon" aria-hidden>
          <I size={22} strokeWidth={1.8} />
        </span>
      ) : null}
      <strong>{title}</strong>
      {children ? <span className="state-text">{children}</span> : null}
      {action}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  hideLabel,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
  /** the label is read out but not shown (in tables) */
  hideLabel?: boolean;
}) {
  return (
    <label className={`switch ${disabled ? 'is-disabled' : ''} ${description ? 'switch-block' : ''}`}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-track" aria-hidden>
        <span className="switch-thumb" />
      </span>
      <span className={hideLabel ? 'sr-only' : 'switch-text'}>
        <span className="switch-label">{label}</span>
        {description ? <span className="switch-desc">{description}</span> : null}
      </span>
    </label>
  );
}

export function Field({
  label,
  hint,
  error,
  optional,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  className?: string;
  children: (id: string, describedBy?: string) => ReactNode;
}) {
  const id = useId();
  const note = error || hint ? `${id}-note` : undefined;
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className ?? ''}`}>
      <label htmlFor={id} className="field-label">
        {label}
        {optional ? <span className="field-optional">optional</span> : null}
      </label>
      {children(id, note)}
      {error ? (
        <span className="field-error" id={note}>
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint" id={note}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

/** An input with a fixed text or icon in front (₹) or behind (g, %). */
export function Affix({ prefix, suffix, children }: { prefix?: ReactNode; suffix?: ReactNode; children: ReactNode }) {
  return (
    <div className={`affix ${prefix ? 'has-prefix' : ''} ${suffix ? 'has-suffix' : ''}`}>
      {prefix ? <span className="affix-text affix-prefix">{prefix}</span> : null}
      {children}
      {suffix ? <span className="affix-text affix-suffix">{suffix}</span> : null}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  autoFocus,
  shortcut,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label?: string;
  autoFocus?: boolean;
  /** "/" puts the cursor in this box */
  shortcut?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shortcut]);
  return (
    <div className="search">
      <Search className="search-icon" aria-hidden size={16} strokeWidth={2} />
      <input
        ref={ref}
        type="search"
        className="input search-input"
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && value && (e.preventDefault(), onChange(''))}
      />
      {shortcut && !value ? (
        <kbd className="search-kbd" aria-hidden>
          /
        </kbd>
      ) : null}
    </div>
  );
}

export interface TabItem<K extends string> {
  key: K;
  label: string;
  count?: number;
  /** count shown in brand colour (needs attention) */
  alert?: boolean;
}

/** Tabs along the top of a list (filters). */
export function Tabs<K extends string>({ items, value, onChange, label }: { items: TabItem<K>[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={t.key === value}
          className={`tab ${t.key === value ? 'is-active' : ''}`}
          onClick={() => onChange(t.key)}
        >
          {t.label}
          {t.count !== undefined ? <span className={`tab-count ${t.alert && t.count > 0 ? 'is-alert' : ''}`}>{t.count.toLocaleString('en-IN')}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** A small switch between two or three choices. */
export function Segmented<K extends string>({ options, value, onChange, label }: { options: { key: K; label: string; icon?: Icon }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" aria-checked={o.key === value} className={o.key === value ? 'is-active' : ''} onClick={() => onChange(o.key)}>
          {o.icon ? <o.icon aria-hidden size={14} strokeWidth={2} /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Open dialogs, newest last: Escape and Tab belong to the top one only (the photo cropper opens over another dialog). */
const openModals: symbol[] = [];

export function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  size = 'md',
  busy,
}: {
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** while saving, Escape and the backdrop do not close it */
  busy?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const token = Symbol('modal');
    openModals.push(token);
    const onKey = (e: KeyboardEvent) => {
      if (openModals[openModals.length - 1] !== token) return;
      if (e.key === 'Escape' && !busyRef.current) closeRef.current();
      // keep Tab inside the dialog
      if (e.key === 'Tab' && ref.current) {
        const focusable = [...ref.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('has-modal');
    const first = ref.current?.querySelector<HTMLElement>('[autofocus], .modal-body input:not([type=hidden]), .modal-body textarea, .modal-body select');
    (first ?? ref.current)?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      openModals.splice(openModals.indexOf(token), 1);
      if (openModals.length === 0) document.body.classList.remove('has-modal');
      previous?.focus?.();
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}>
        <header className="modal-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description ? <p className="modal-desc">{description}</p> : null}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} disabled={busy} />
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-foot">{footer}</footer> : null}
      </div>
    </div>
  );
}

/** A yes/no question in the panel's own style (instead of the browser's confirm box). */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      size="sm"
      busy={busy}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm} autoFocus>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}

/** A small menu that opens under a button (row actions, the account menu). */
export function Menu({ trigger, items, align = 'end' }: { trigger: (open: boolean, toggle: () => void) => ReactNode; items: ({ label: string; icon?: Icon; onSelect: () => void; danger?: boolean; href?: string } | 'divider' | { heading: ReactNode })[]; align?: 'start' | 'end' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      {trigger(open, () => setOpen((o) => !o))}
      {open ? (
        <div className={`menu menu-${align}`} role="menu">
          {items.map((item, i) =>
            item === 'divider' ? (
              <div key={i} className="menu-divider" role="separator" />
            ) : 'heading' in item ? (
              <div key={i} className="menu-heading">
                {item.heading}
              </div>
            ) : (
              <button
                key={i}
                type="button"
                role="menuitem"
                className={`menu-item ${item.danger ? 'is-danger' : ''}`}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.icon ? <item.icon aria-hidden size={16} strokeWidth={2} /> : null}
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}

export function Avatar({ name, phone, size = 36 }: { name: string | null | undefined; phone?: string; size?: number }) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const text = parts.length >= 2 ? parts[0][0] + parts[parts.length - 1][0] : parts.length ? parts[0].slice(0, 2) : (phone ?? '').slice(-2) || '•';
  // a steady colour per person
  const seed = [...(name || phone || '')].reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    <span className={`avatar avatar-${seed % 6}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden>
      {text.toUpperCase()}
    </span>
  );
}

export function Toasts() {
  const toasts = useToasts();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
          {t.kind === 'error' ? <CircleAlert className="toast-icon" aria-hidden size={18} /> : <CircleCheck className="toast-icon" aria-hidden size={18} />}
          <span className="toast-text">{t.text}</span>
          <button type="button" className="toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <X aria-hidden size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Pager({ page, limit, total, onPage }: { page: number; limit: number; total: number; onPage: (p: number) => void }) {
  if (total <= limit) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return (
    <nav className="pager" aria-label="Pages">
      <span className="pager-text">
        <strong>
          {from.toLocaleString('en-IN')}–{to.toLocaleString('en-IN')}
        </strong>{' '}
        of {total.toLocaleString('en-IN')}
      </span>
      <div className="pager-buttons">
        <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button size="sm" disabled={to >= total} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}

/** Bar fixed to the bottom of the page while there are unsaved changes. */
export function SaveBar({ message, onDiscard, onSave, busy, saveLabel = 'Save', disabled }: { message: ReactNode; onDiscard: () => void; onSave: () => void; busy?: boolean; saveLabel?: string; disabled?: boolean }) {
  return (
    <div className="savebar" role="region" aria-label="Unsaved changes">
      <span className="savebar-text">
        <span className="savebar-dot" aria-hidden />
        {message}
      </span>
      <div className="savebar-actions">
        <Button kind="ghost" className="savebar-discard" onClick={onDiscard} disabled={busy}>
          Discard
        </Button>
        <Button kind="primary" onClick={onSave} busy={busy} disabled={disabled}>
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}

/** Text that can be copied with one click (links for banners). */
export function CopyText({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="copy-text"
      title={`Copy ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      <code>{text}</code>
      <span className="copy-text-hint">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
}

interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
}

/** ask({...}) shows a confirm dialog and resolves true / false; render the returned dialog somewhere in the page. */
export function useConfirm() {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const ask = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const dialog = state ? (
    <ConfirmDialog
      title={state.title}
      confirmLabel={state.confirmLabel}
      danger={state.danger}
      onConfirm={() => {
        state.resolve(true);
        setState(null);
      }}
      onClose={() => {
        state.resolve(false);
        setState(null);
      }}
    >
      {state.body}
    </ConfirmDialog>
  ) : null;
  return [dialog, ask] as const;
}
