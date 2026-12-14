import type { CutOption, Product, Variant } from '@/lib/types';

export function variant(overrides: Partial<Variant> = {}): Variant {
  return {
    id: 'v-500',
    label: '500 g',
    grossWeightG: 500,
    netWeightG: 410,
    pieces: null,
    serves: 2,
    mrp: 84900,
    price: 69900,
    pricePerKg: 139800,
    inStock: true,
    lowStock: false,
    ...overrides,
  };
}

export function cut(overrides: Partial<CutOption> = {}): CutOption {
  return { id: 'c-steaks', name: 'Steaks', description: 'Half inch slices', yieldPercent: 82, extraPrice: 0, isDefault: true, ...overrides };
}

export function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p-seer',
    slug: 'seer-fish-vanjaram',
    name: 'Seer Fish',
    localName: 'Vanjaram',
    description: 'Firm, mildly sweet fish',
    kind: 'FISH',
    source: 'SEA',
    category: { slug: 'fish', name: 'Fish' },
    imageUrl: null,
    imageUrls: [],
    tags: [],
    isBestseller: false,
    isTodaysCatch: false,
    catchNote: null,
    ratingAvg: 0,
    ratingCount: 0,
    discountPercent: 18,
    inStock: true,
    variants: [variant(), variant({ id: 'v-1kg', label: '1 kg', grossWeightG: 1000, netWeightG: 820, serves: 4, mrp: 159900, price: 134900 })],
    cutOptions: [
      cut(),
      cut({ id: 'c-curry', name: 'Curry cut', description: null, yieldPercent: 88, isDefault: false }),
      cut({ id: 'c-fillet', name: 'Fillet', description: 'Boneless', yieldPercent: 55, extraPrice: 6000, isDefault: false }),
    ],
    ...overrides,
  };
}
