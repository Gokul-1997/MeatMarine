import { useLayoutEffect, useRef, useState } from 'react';
import { plural, rupees, rupeesShort, shortDate } from '../format';

interface Day {
  date: string;
  orders: number;
  revenue: number;
}

/** 0 and three or four round steps above the highest value (in paise). */
function niceTicks(maxPaise: number) {
  const max = maxPaise / 100;
  if (max <= 0) return [0, 1000, 2000, 3000].map((r) => r * 100);
  const raw = max / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  const count = Math.ceil(max / step);
  return Array.from({ length: count + 1 }, (_, i) => Math.round(i * step * 100));
}

/** A bar with rounded top corners, standing on the baseline. */
function barPath(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/** Sales per day as bars; hover or tap a day for its numbers. */
export function SalesChart({ data }: { data: Day[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current!;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 236;
  const pad = { left: 52, right: 6, top: 14, bottom: 30 };
  const innerW = Math.max(0, width - pad.left - pad.right);
  const innerH = H - pad.top - pad.bottom;
  const ticks = niceTicks(Math.max(...data.map((d) => d.revenue), 0));
  const top = ticks[ticks.length - 1];
  const y = (v: number) => pad.top + innerH - (v / top) * innerH;
  const band = data.length ? innerW / data.length : 0;
  const barW = Math.max(4, Math.min(38, band - Math.max(2, band * 0.36)));
  const every = band >= 40 ? 1 : band >= 22 ? 2 : 3;
  const empty = data.every((d) => d.revenue === 0);
  const tip = active !== null ? data[active] : null;
  const tipX = active !== null ? pad.left + band * active + band / 2 : 0;

  return (
    <div className="chart" ref={ref} onMouseLeave={() => setActive(null)}>
      {width > 0 ? (
        <svg width={width} height={H} role="img" aria-label={`Sales for each of the last ${data.length} days. The table view lists the numbers.`}>
          {ticks.map((t) => (
            <g key={t}>
              <line className={t === 0 ? 'chart-base' : 'chart-grid'} x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} />
              <text className="chart-axis" x={pad.left - 10} y={y(t)} textAnchor="end" dominantBaseline="middle">
                {rupeesShort(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = pad.left + band * i + (band - barW) / 2;
            const h = y(0) - y(d.revenue);
            const isToday = i === data.length - 1;
            return (
              <g key={d.date}>
                {h > 0 ? <path className={`chart-bar ${active === i ? 'is-active' : ''} ${active !== null && active !== i ? 'is-dim' : ''}`} d={barPath(x, y(d.revenue), barW, h, 4)} /> : null}
                {i % every === (data.length - 1) % every ? (
                  <text className={`chart-axis ${isToday ? 'is-today' : ''}`} x={pad.left + band * i + band / 2} y={H - 10} textAnchor="middle">
                    {isToday ? 'Today' : Number(d.date.slice(8))}
                  </text>
                ) : null}
                {/* a tall, invisible area per day, easier to point at than a thin bar */}
                <rect
                  className="chart-hit"
                  x={pad.left + band * i}
                  y={pad.top}
                  width={band}
                  height={innerH}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => setActive((a) => (a === i ? null : i))}
                />
              </g>
            );
          })}
          {empty ? (
            <text className="chart-empty" x={pad.left + innerW / 2} y={pad.top + innerH / 2} textAnchor="middle">
              No sales in these days yet
            </text>
          ) : null}
        </svg>
      ) : null}
      {tip ? (
        <div className="chart-tip" style={{ left: Math.min(Math.max(tipX, 80), width - 80), top: Math.max(4, y(tip.revenue) - 70) }} role="status">
          <span className="chart-tip-date">{active === data.length - 1 ? 'Today so far' : shortDate(tip.date)}</span>
          <strong>{rupees(tip.revenue)}</strong>
          <span>{plural(tip.orders, 'order')}</span>
        </div>
      ) : null}
    </div>
  );
}

export function SalesTable({ data }: { data: Day[] }) {
  return (
    <div className="table-wrap">
      <table className="table table-compact">
        <thead>
          <tr>
            <th>Day</th>
            <th className="num">Orders</th>
            <th className="num">Sales</th>
          </tr>
        </thead>
        <tbody>
          {[...data].reverse().map((d, i) => (
            <tr key={d.date}>
              <td>{i === 0 ? 'Today' : shortDate(d.date)}</td>
              <td className="num">{d.orders}</td>
              <td className="num">{rupees(d.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
