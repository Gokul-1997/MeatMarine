import { env } from '../config/env';

const TZ = env.APP_TIMEZONE;

function zoneParts(date: Date, timeZone = TZ) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p = Object.fromEntries(dtf.formatToParts(date).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, second: +p.second };
}

/** Minutes between UTC and the zone at a given instant (IST = +330). */
function offsetMinutes(date: Date, timeZone = TZ) {
  const p = zoneParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Current date ("YYYY-MM-DD") and minutes since midnight in the store timezone. */
export function nowInZone(date = new Date()) {
  const p = zoneParts(date);
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, minutes: p.hour * 60 + p.minute };
}

/** Add days to a "YYYY-MM-DD" string. */
export function addDays(dateStr: string, days: number) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "HH:mm" -> minutes since midnight */
export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Convert a wall-clock date + time in the store timezone to a UTC Date. */
export function zonedToUtc(dateStr: string, hhmm: string) {
  const naive = new Date(`${dateStr}T${hhmm}:00Z`);
  return new Date(naive.getTime() - offsetMinutes(naive) * 60000);
}

export function formatDayLabel(dateStr: string, today: string) {
  if (dateStr === today) return 'Today';
  if (dateStr === addDays(today, 1)) return 'Tomorrow';
  const d = new Date(`${dateStr}T00:00:00Z`);
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function formatTime12(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hr} ${suffix}` : `${hr}:${pad(m)} ${suffix}`;
}
