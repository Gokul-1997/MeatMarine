/**
 * Store details, read from the STORE_* values in backend/.env.
 * Used by the first-install seed and by `npm run store:sync` (to change the store later).
 * Any value left empty falls back to the demo store in Velachery, Chennai.
 */
const DEMO = {
  name: 'Meat Marine – Velachery',
  address: '100 Feet Bypass Road, Velachery, Chennai 600042',
  city: 'Chennai',
  lat: 12.9815,
  lng: 80.218,
  phone: '+919000000000',
  deliveryRadiusKm: 12,
  pincodes: ['600042', '600041', '600020', '600090', '600096', '600097', '600091', '600088', '600032', '600015', '600017', '600061', '600100', '600119'],
  openTime: '06:00',
  closeTime: '22:00',
  expressMinutes: 90,
};

const value = (key: string) => process.env[key]?.trim() || '';

function text(key: string, fallback: string) {
  return value(key) || fallback;
}

function num(key: string, fallback: number) {
  const raw = value(key);
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${key} must be a number (got "${raw}")`);
  return n;
}

function time(key: string, fallback: string) {
  const t = text(key, fallback);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error(`${key} must be a 24-hour time like 06:00 (got "${t}")`);
  return t;
}

export function storeConfig() {
  const lat = num('STORE_LAT', DEMO.lat);
  const lng = num('STORE_LNG', DEMO.lng);
  if (lat < 6 || lat > 37 || lng < 68 || lng > 98) {
    throw new Error('STORE_LAT / STORE_LNG must be a location in India, e.g. 13.0827 and 80.2707 (copy them from Google Maps)');
  }

  const pincodes = value('STORE_PINCODES')
    ? value('STORE_PINCODES')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
    : DEMO.pincodes;
  for (const p of pincodes) {
    if (!/^\d{6}$/.test(p)) throw new Error(`STORE_PINCODES: "${p}" is not a 6 digit pincode`);
  }

  const phone = text('STORE_PHONE', DEMO.phone).replace(/\s/g, '');
  if (!/^\+91[6-9]\d{9}$/.test(phone)) throw new Error(`STORE_PHONE must look like +919876543210 (got "${phone}")`);

  return {
    name: text('STORE_NAME', DEMO.name),
    address: text('STORE_ADDRESS', DEMO.address),
    city: text('STORE_CITY', DEMO.city),
    lat,
    lng,
    phone,
    deliveryRadiusKm: num('STORE_RADIUS_KM', DEMO.deliveryRadiusKm),
    pincodes,
    openTime: time('STORE_OPEN_TIME', DEMO.openTime),
    closeTime: time('STORE_CLOSE_TIME', DEMO.closeTime),
    expressMinutes: num('STORE_EXPRESS_MINUTES', DEMO.expressMinutes),
  };
}
