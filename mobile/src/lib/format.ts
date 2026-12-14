/** 134900 → "₹1,349" ; 8094 → "₹80.94" */
export function rupee(paise: number) {
  const value = paise / 100;
  const hasFraction = paise % 100 !== 0;
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  })}`;
}

/** 820 → "820 g", 1000 → "1 kg", 1500 → "1.5 kg" */
export function weight(grams: number) {
  if (grams >= 1000) {
    const kg = grams / 1000;
    return `${Number.isInteger(kg) ? kg : kg.toFixed(kg * 10 === Math.round(kg * 10) ? 1 : 2)} kg`;
  }
  return `${Math.round(grams)} g`;
}

/** "2 pcs (600-800 g)" → ["2 pcs", "600-800 g"] so a pack size reads on two tidy lines. */
export function splitLabel(label: string): [string, string | null] {
  const m = label.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  return m ? [m[1], m[2]] : [label, null];
}

export function netWeightFor(grossWeightG: number, netWeightG: number, yieldPercent?: number | null) {
  return yieldPercent ? Math.round((grossWeightG * yieldPercent) / 100) : netWeightG;
}

export function formatDateTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

/** "Today, 6:00 pm" / "Tomorrow, 9:00 am" / "12 Dec, 6:00 pm" */
export function friendlyDayTime(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const day = same(d, today) ? 'Today' : same(d, tomorrow) ? 'Tomorrow' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${day}, ${formatTime(iso)}`;
}

export function timeAgo(iso: string) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  return formatDate(iso);
}

const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hr}:${String(m).padStart(2, '0')} ${suffix}` : `${hr} ${suffix}`;
};

/** ("2026-12-11", "16:00", "18:00") → "Today, 4 PM – 6 PM" */
export function slotLabel(date: string, start: string, end: string) {
  const d = new Date(`${date}T00:00:00`);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  const day =
    d.toDateString() === today.toDateString()
      ? 'Today'
      : d.toDateString() === tomorrow.toDateString()
        ? 'Tomorrow'
        : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}, ${time12(start)} – ${time12(end)}`;
}

export const SOURCE_LABEL: Record<string, string> = {
  SEA: '🌊 Sea caught',
  RIVER: '🏞️ River fresh',
  FARM: '🌾 Farm raised',
  COUNTRY: '🏡 Free range',
};
