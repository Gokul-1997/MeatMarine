/* eslint-disable no-console */
/**
 * Development: wipes the database and loads the demo catalog + demo staff accounts.
 * Production (first install only): loads the catalog into an EMPTY database and creates the owner's admin account:
 *   ALLOW_PRODUCTION_SEED=yes ADMIN_PHONE=98XXXXXXXX npm run db:seed
 * Store details come from the STORE_* values in .env (see storeConfig below).
 */
import 'dotenv/config';
import { PrismaClient, type ProductKind, type SourceType } from '@prisma/client';
import { storeConfig } from './store-config';

const prisma = new PrismaClient();
const rs = (rupees: number) => Math.round(rupees * 100); // ₹ → paise
const isProd = process.env.NODE_ENV === 'production';

interface VariantSeed {
  label: string;
  gross: number;
  net?: number;
  pieces?: string;
  serves?: number;
  mrp: number;
  price: number;
}
interface CutSeed {
  name: string;
  description?: string;
  yield?: number;
  extra?: number;
  isDefault?: boolean;
}
interface ProductSeed {
  slug: string;
  name: string;
  localName?: string;
  description: string;
  kind: ProductKind;
  source?: SourceType;
  category: string;
  tags: string[];
  bestseller?: boolean;
  todaysCatch?: boolean;
  catchNote?: string;
  rating?: [number, number];
  variants: VariantSeed[];
  cuts?: CutSeed[];
}

// ───────────── Reusable cleaning / cutting styles ─────────────

const SMALL_FISH_CUTS: CutSeed[] = [
  { name: 'Whole – cleaned', description: 'Scales, gills & gut removed', yield: 80, isDefault: true },
  { name: 'Curry cut', description: 'Cleaned & cut into 3-4 pieces', yield: 75 },
  { name: 'Fry cut (slit)', description: 'Cleaned with slits for masala', yield: 80 },
  { name: 'Whole – uncleaned', description: 'As it comes from the sea', yield: 100 },
];
const BIG_FISH_CUTS: CutSeed[] = [
  { name: 'Steaks / slices', description: 'Cleaned, ½ inch thick slices', yield: 82, isDefault: true },
  { name: 'Curry cut (with head)', description: 'Cleaned & cut into curry pieces with head', yield: 88 },
  { name: 'Curry cut (without head)', description: 'Cleaned curry pieces, head removed', yield: 72 },
  { name: 'Fillet (boneless)', description: 'Skin-on boneless fillets', yield: 55, extra: 60 },
];
const ROUND_FISH_CUTS: CutSeed[] = [
  { name: 'Whole – cleaned', description: 'Scales, gills & gut removed', yield: 82, isDefault: true },
  { name: 'Curry cut (with head)', yield: 82 },
  { name: 'Curry cut (without head)', yield: 68 },
  { name: 'Fry cut (slit)', description: 'Cleaned with deep slits', yield: 82 },
];
const PRAWN_CUTS: CutSeed[] = [
  { name: 'Cleaned & deveined – tail on', description: 'Shell off, vein removed, tail kept', yield: 58, isDefault: true },
  { name: 'Cleaned & deveined – tail off', description: 'Shell & tail off, vein removed', yield: 52 },
  { name: 'Uncleaned', description: 'Whole with shell & head', yield: 100 },
];
const CHICKEN_CUTS: CutSeed[] = [
  { name: 'Medium pieces', description: 'Ideal for curry & biryani', isDefault: true },
  { name: 'Small pieces', description: 'Ideal for chicken 65 & fry' },
  { name: 'Biryani cut (large)', description: 'Large pieces for dum biryani' },
];
const MUTTON_CUTS: CutSeed[] = [
  { name: 'Medium pieces', description: 'Ideal for curry & kuzhambu', isDefault: true },
  { name: 'Small pieces', description: 'Ideal for chukka & fry' },
  { name: 'Biryani cut (large)', description: 'Large pieces for biryani' },
];

const CATEGORIES = [
  { slug: 'fish', name: 'Fish', localName: 'மீன்', emoji: '🐟', color: '#E3F2FD' },
  { slug: 'prawns-crabs', name: 'Prawns & Crabs', localName: 'இறால் & நண்டு', emoji: '🦐', color: '#FFF3E0' },
  { slug: 'chicken', name: 'Chicken', localName: 'கோழி', emoji: '🍗', color: '#FFF8E1' },
  { slug: 'mutton', name: 'Mutton', localName: 'ஆட்டிறைச்சி', emoji: '🥩', color: '#FCE4EC' },
  { slug: 'eggs', name: 'Eggs', localName: 'முட்டை', emoji: '🥚', color: '#F1F8E9' },
  { slug: 'ready-to-cook', name: 'Ready to Cook', localName: 'சமைக்க தயார்', emoji: '🍤', color: '#EDE7F6' },
  { slug: 'dry-fish', name: 'Dry Fish', localName: 'கருவாடு', emoji: '🐠', color: '#EFEBE9' },
];

const PRODUCTS: ProductSeed[] = [
  // ───── Fish ─────
  {
    slug: 'seer-fish-vanjaram', name: 'Seer Fish', localName: 'Vanjaram · வஞ்சிரம்', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'The king of fish. Firm, mildly sweet meat with very few bones – perfect for tawa fry and kuzhambu.',
    tags: ['vanjaram', 'seer', 'king fish', 'neymeen', 'fry'], bestseller: true, todaysCatch: true,
    catchNote: 'Landed at Kasimedu harbour this morning', rating: [4.7, 1820],
    variants: [
      { label: '500 g', gross: 500, net: 410, serves: 2, mrp: 849, price: 699 },
      { label: '1 kg', gross: 1000, net: 820, serves: 4, mrp: 1599, price: 1349 },
    ],
    cuts: BIG_FISH_CUTS,
  },
  {
    slug: 'red-snapper-sankara', name: 'Red Snapper', localName: 'Sankara · சங்கரா', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Juicy, flaky white meat. A Chennai favourite for fish kuzhambu and fry.',
    tags: ['sankara', 'snapper', 'chengalai', 'kuzhambu'], bestseller: true, todaysCatch: true,
    catchNote: 'Fresh from Kasimedu, 5:30 AM', rating: [4.6, 960],
    variants: [
      { label: '500 g', gross: 500, net: 410, pieces: '1-2 fish', serves: 2, mrp: 429, price: 349 },
      { label: '1 kg', gross: 1000, net: 820, pieces: '2-4 fish', serves: 4, mrp: 829, price: 679 },
    ],
    cuts: ROUND_FISH_CUTS,
  },
  {
    slug: 'white-pomfret-vavval', name: 'White Pomfret', localName: 'Vavval · வவ்வால்', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Soft, buttery and delicate. Best enjoyed as a whole fry or in a light curry.',
    tags: ['vavval', 'pomfret', 'avoli', 'fry'], bestseller: true, rating: [4.5, 742],
    variants: [
      { label: '1 pc (300-400 g)', gross: 350, net: 300, pieces: '1 fish', serves: 1, mrp: 549, price: 449 },
      { label: '2 pcs (600-800 g)', gross: 700, net: 600, pieces: '2 fish', serves: 3, mrp: 1079, price: 879 },
    ],
    cuts: [
      { name: 'Whole – cleaned', yield: 86, isDefault: true },
      { name: 'Fry cut (slit)', yield: 86 },
      { name: 'Curry cut', yield: 84 },
    ],
  },
  {
    slug: 'black-pomfret', name: 'Black Pomfret', localName: 'Karuppu Vavval · கருப்பு வவ்வால்', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Rich and flavourful with firm flesh. Great for tawa fry.',
    tags: ['karuppu vavval', 'black pomfret', 'halwa'], rating: [4.4, 380],
    variants: [{ label: '500 g', gross: 500, net: 420, pieces: '1-2 fish', serves: 2, mrp: 499, price: 399 }],
    cuts: ROUND_FISH_CUTS,
  },
  {
    slug: 'indian-mackerel-ayila', name: 'Indian Mackerel', localName: 'Ayila / Kanangeluthi · கானாங்கெளுத்தி', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Omega-3 rich everyday fish. Perfect for fry, puli kuzhambu and grilling.',
    tags: ['ayila', 'ayala', 'bangda', 'mackerel', 'kanangeluthi'], todaysCatch: true, bestseller: true,
    catchNote: 'Morning catch – Kasimedu', rating: [4.5, 1310],
    variants: [
      { label: '500 g', gross: 500, net: 400, pieces: '5-7 fish', serves: 2, mrp: 219, price: 169 },
      { label: '1 kg', gross: 1000, net: 800, pieces: '10-14 fish', serves: 4, mrp: 419, price: 319 },
    ],
    cuts: SMALL_FISH_CUTS,
  },
  {
    slug: 'sardine-mathi', name: 'Sardine', localName: 'Mathi / Chaala · மத்தி', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Small, oily and packed with flavour and nutrition. Kerala style fry anyone?',
    tags: ['mathi', 'chaala', 'sardine', 'chala'], todaysCatch: true, rating: [4.3, 640],
    variants: [
      { label: '500 g', gross: 500, net: 380, pieces: '12-16 fish', serves: 2, mrp: 149, price: 119 },
      { label: '1 kg', gross: 1000, net: 760, pieces: '24-32 fish', serves: 4, mrp: 289, price: 219 },
    ],
    cuts: SMALL_FISH_CUTS,
  },
  {
    slug: 'anchovy-nethili', name: 'Anchovy', localName: 'Nethili · நெத்திலி', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Tiny, crispy and addictive. Cleaned nethili saves you an hour in the kitchen!',
    tags: ['nethili', 'anchovy', 'netholi', 'kozhuva'], bestseller: true, rating: [4.6, 1104],
    variants: [
      { label: '250 g', gross: 250, net: 160, serves: 1, mrp: 139, price: 109 },
      { label: '500 g', gross: 500, net: 320, serves: 2, mrp: 259, price: 199 },
    ],
    cuts: [
      { name: 'Cleaned', description: 'Head & gut removed', yield: 65, isDefault: true },
      { name: 'Uncleaned', yield: 100 },
    ],
  },
  {
    slug: 'barracuda-sheela', name: 'Barracuda', localName: 'Sheela / Oozhi · ஷீலா', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Meaty, mild and almost boneless steaks. Kids love it!',
    tags: ['sheela', 'oozhi', 'barracuda', 'sheelavu'], rating: [4.4, 420],
    variants: [
      { label: '500 g', gross: 500, net: 410, serves: 2, mrp: 399, price: 329 },
      { label: '1 kg', gross: 1000, net: 820, serves: 4, mrp: 779, price: 639 },
    ],
    cuts: BIG_FISH_CUTS,
  },
  {
    slug: 'tuna-soorai', name: 'Tuna', localName: 'Soorai · சூரை', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Protein-packed, dense meat. Ideal for spicy curries and cutlets.',
    tags: ['soorai', 'choora', 'tuna'], rating: [4.2, 210],
    variants: [{ label: '500 g', gross: 500, net: 410, serves: 2, mrp: 299, price: 249 }],
    cuts: BIG_FISH_CUTS,
  },
  {
    slug: 'emperor-vilai-meen', name: 'Emperor Fish', localName: 'Vilai Meen · விளை மீன்', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Sweet, white flaky meat. A premium choice for fish curry.',
    tags: ['vilai', 'vilai meen', 'emperor'], todaysCatch: true, catchNote: 'Limited catch today', rating: [4.5, 190],
    variants: [{ label: '500 g', gross: 500, net: 410, pieces: '1-2 fish', serves: 2, mrp: 459, price: 379 }],
    cuts: ROUND_FISH_CUTS,
  },
  {
    slug: 'trevally-paarai', name: 'Trevally', localName: 'Paarai · பாறை', kind: 'FISH', source: 'SEA', category: 'fish',
    description: 'Firm, tasty and great value. Holds shape beautifully in kuzhambu.',
    tags: ['paarai', 'trevally', 'vatta'], rating: [4.3, 260],
    variants: [{ label: '500 g', gross: 500, net: 410, serves: 2, mrp: 359, price: 299 }],
    cuts: ROUND_FISH_CUTS,
  },
  {
    slug: 'rohu-kendai', name: 'Rohu', localName: 'Kendai · கெண்டை', kind: 'FISH', source: 'RIVER', category: 'fish',
    description: 'Popular freshwater fish with soft sweet meat.',
    tags: ['kendai', 'rohu', 'river fish'], rating: [4.1, 150],
    variants: [{ label: '1 kg', gross: 1000, net: 780, serves: 4, mrp: 329, price: 269 }],
    cuts: BIG_FISH_CUTS.slice(0, 3),
  },
  {
    slug: 'tilapia-jilebi', name: 'Tilapia', localName: 'Jilebi · ஜிலேபி', kind: 'FISH', source: 'FARM', category: 'fish',
    description: 'Mild flavoured farm-raised fish. Budget friendly and quick to cook.',
    tags: ['jilebi', 'tilapia', 'farm'], rating: [4.0, 120],
    variants: [{ label: '500 g', gross: 500, net: 380, pieces: '2-3 fish', serves: 2, mrp: 179, price: 149 }],
    cuts: ROUND_FISH_CUTS,
  },

  // ───── Prawns & crabs ─────
  {
    slug: 'tiger-prawns-large', name: 'Tiger Prawns (Large)', localName: 'Eral · இறால்', kind: 'SEAFOOD', source: 'SEA', category: 'prawns-crabs',
    description: 'Big, juicy sea prawns. 15-20 count per 500 g. Perfect for thokku & masala.',
    tags: ['eral', 'prawn', 'prawns', 'shrimp', 'tiger'], bestseller: true, todaysCatch: true, rating: [4.7, 1508],
    variants: [
      { label: '250 g', gross: 250, net: 145, pieces: '8-10 pcs', serves: 1, mrp: 479, price: 399 },
      { label: '500 g', gross: 500, net: 290, pieces: '15-20 pcs', serves: 2, mrp: 949, price: 779 },
    ],
    cuts: PRAWN_CUTS,
  },
  {
    slug: 'white-prawns-medium', name: 'White Prawns (Medium)', localName: 'Vella Eral · வெள்ள இறால்', kind: 'SEAFOOD', source: 'SEA', category: 'prawns-crabs',
    description: 'Sweet medium prawns. 30-40 count per 500 g. Great for biryani & fry.',
    tags: ['eral', 'prawn', 'white prawn', 'shrimp'], rating: [4.5, 820],
    variants: [{ label: '500 g', gross: 500, net: 280, pieces: '30-40 pcs', serves: 2, mrp: 519, price: 429 }],
    cuts: PRAWN_CUTS,
  },
  {
    slug: 'mud-crab-nandu', name: 'Mud Crab', localName: 'Nandu · நண்டு', kind: 'SEAFOOD', source: 'SEA', category: 'prawns-crabs',
    description: 'Meaty mud crabs for a fiery Chettinad nandu masala.',
    tags: ['nandu', 'crab', 'mud crab'], rating: [4.4, 365],
    variants: [{ label: '500 g', gross: 500, net: 500, pieces: '2-3 crabs', serves: 2, mrp: 549, price: 449 }],
    cuts: [
      { name: 'Cleaned & cut', description: 'Shell cleaned, cut in halves', yield: 75, isDefault: true },
      { name: 'Whole – uncleaned', yield: 100 },
    ],
  },
  {
    slug: 'squid-kanava', name: 'Squid', localName: 'Kanava · கணவாய்', kind: 'SEAFOOD', source: 'SEA', category: 'prawns-crabs',
    description: 'Tender squid – cleaned rings fry up in minutes.',
    tags: ['kanava', 'squid', 'calamari', 'koonthal'], rating: [4.3, 240],
    variants: [{ label: '500 g', gross: 500, net: 350, serves: 2, mrp: 359, price: 299 }],
    cuts: [
      { name: 'Cleaned rings', yield: 70, isDefault: true },
      { name: 'Cleaned – whole tubes', yield: 72 },
      { name: 'Uncleaned', yield: 100 },
    ],
  },

  // ───── Chicken ─────
  {
    slug: 'chicken-curry-cut-skinless', name: 'Chicken Curry Cut – Skinless', localName: 'Kozhi · கோழி', kind: 'CHICKEN', source: 'FARM', category: 'chicken',
    description: 'Tender, antibiotic-residue-free chicken. Bone-in pieces from the whole bird.',
    tags: ['chicken', 'kozhi', 'curry cut', 'skinless', 'broiler'], bestseller: true, rating: [4.6, 5230],
    variants: [
      { label: '500 g', gross: 500, net: 500, pieces: '12-16 pcs', serves: 2, mrp: 199, price: 159 },
      { label: '1 kg', gross: 1000, net: 1000, pieces: '24-30 pcs', serves: 4, mrp: 389, price: 309 },
    ],
    cuts: CHICKEN_CUTS,
  },
  {
    slug: 'chicken-boneless-breast', name: 'Chicken Breast – Boneless', kind: 'CHICKEN', source: 'FARM', category: 'chicken',
    description: 'Lean, protein-rich boneless breast cubes. Gym approved!',
    tags: ['chicken', 'boneless', 'breast', 'protein'], bestseller: true, rating: [4.6, 2140],
    variants: [{ label: '450 g', gross: 450, net: 450, serves: 2, mrp: 329, price: 269 }],
  },
  {
    slug: 'chicken-drumsticks', name: 'Chicken Drumsticks', kind: 'CHICKEN', source: 'FARM', category: 'chicken',
    description: 'Juicy skinless leg pieces – perfect for tandoori and roast.',
    tags: ['chicken', 'drumstick', 'leg'], rating: [4.5, 980],
    variants: [{ label: '500 g', gross: 500, net: 500, pieces: '6-8 pcs', serves: 2, mrp: 279, price: 229 }],
  },
  {
    slug: 'chicken-wings', name: 'Chicken Wings', kind: 'CHICKEN', source: 'FARM', category: 'chicken',
    description: 'Party favourite wings with skin.',
    tags: ['chicken', 'wings'], rating: [4.3, 410],
    variants: [{ label: '500 g', gross: 500, net: 500, pieces: '10-12 pcs', serves: 2, mrp: 209, price: 169 }],
  },
  {
    slug: 'country-chicken-nattu-kozhi', name: 'Country Chicken Curry Cut', localName: 'Nattu Kozhi · நாட்டுக்கோழி', kind: 'CHICKEN', source: 'COUNTRY', category: 'chicken',
    description: 'Free-range country chicken with skin. Rich flavour for nattu kozhi kuzhambu & soup.',
    tags: ['nattu kozhi', 'country chicken', 'naatu kozhi'], bestseller: true, rating: [4.6, 1720],
    variants: [
      { label: '500 g', gross: 500, net: 500, pieces: '10-14 pcs', serves: 2, mrp: 429, price: 349 },
      { label: '1 kg', gross: 1000, net: 1000, pieces: '20-28 pcs', serves: 4, mrp: 839, price: 679 },
    ],
    cuts: CHICKEN_CUTS,
  },

  // ───── Mutton ─────
  {
    slug: 'mutton-curry-cut', name: 'Goat Mutton Curry Cut', localName: 'Aattu Kari · ஆட்டுக்கறி', kind: 'MUTTON', source: 'FARM', category: 'mutton',
    description: 'Tender young goat meat, bone-in pieces from shoulder & leg. Fat trimmed.',
    tags: ['mutton', 'goat', 'aattu kari', 'kari', 'curry cut'], bestseller: true, rating: [4.6, 3120],
    variants: [
      { label: '500 g', gross: 500, net: 500, pieces: '12-16 pcs', serves: 2, mrp: 599, price: 499 },
      { label: '1 kg', gross: 1000, net: 1000, pieces: '24-32 pcs', serves: 4, mrp: 1179, price: 979 },
    ],
    cuts: MUTTON_CUTS,
  },
  {
    slug: 'mutton-boneless', name: 'Goat Mutton Boneless', kind: 'MUTTON', source: 'FARM', category: 'mutton',
    description: 'Boneless chunks from the leg – ideal for chukka and pepper fry.',
    tags: ['mutton', 'boneless', 'goat'], rating: [4.5, 860],
    variants: [{ label: '450 g', gross: 450, net: 450, serves: 2, mrp: 779, price: 649 }],
  },
  {
    slug: 'mutton-keema', name: 'Mutton Keema', kind: 'MUTTON', source: 'FARM', category: 'mutton',
    description: 'Freshly minced goat meat for kola urundai & keema dosa.',
    tags: ['keema', 'mince', 'kheema', 'mutton'], rating: [4.4, 540],
    variants: [{ label: '450 g', gross: 450, net: 450, serves: 2, mrp: 699, price: 579 }],
  },
  {
    slug: 'mutton-liver', name: 'Mutton Liver', localName: 'Eeral · ஈரல்', kind: 'MUTTON', source: 'FARM', category: 'mutton',
    description: 'Fresh, cleaned goat liver. Iron rich and delicious as a pepper fry.',
    tags: ['eeral', 'liver', 'mutton'], rating: [4.4, 380],
    variants: [{ label: '250 g', gross: 250, net: 250, serves: 2, mrp: 239, price: 199 }],
  },
  {
    slug: 'mutton-paya', name: 'Mutton Paya (Trotters)', localName: 'Aattukaal · ஆட்டுக்கால்', kind: 'MUTTON', source: 'FARM', category: 'mutton',
    description: 'Cleaned & cut goat trotters for a hearty aattukaal soup / paya.',
    tags: ['paya', 'aattukaal', 'trotters', 'soup'], rating: [4.3, 260],
    variants: [{ label: '4 legs', gross: 600, net: 600, pieces: '4 legs, cut', serves: 3, mrp: 279, price: 229 }],
  },

  // ───── Eggs ─────
  {
    slug: 'farm-eggs-12', name: 'Farm Fresh Eggs', localName: 'Muttai · முட்டை', kind: 'EGG', source: 'FARM', category: 'eggs',
    description: 'Clean, fresh white eggs from Namakkal farms.',
    tags: ['egg', 'eggs', 'muttai'], rating: [4.5, 1430],
    variants: [
      { label: '12 pcs', gross: 660, net: 660, pieces: '12 eggs', mrp: 119, price: 99 },
      { label: '30 pcs', gross: 1650, net: 1650, pieces: '30 eggs', mrp: 279, price: 229 },
    ],
  },
  {
    slug: 'country-eggs-6', name: 'Country Eggs', localName: 'Nattu Kozhi Muttai · நாட்டுக்கோழி முட்டை', kind: 'EGG', source: 'COUNTRY', category: 'eggs',
    description: 'Free-range country chicken eggs with rich golden yolk.',
    tags: ['country egg', 'nattu muttai', 'egg'], rating: [4.6, 690],
    variants: [{ label: '6 pcs', gross: 270, net: 270, pieces: '6 eggs', mrp: 109, price: 89 }],
  },

  // ───── Ready to cook ─────
  {
    slug: 'vanjaram-fish-fry-marinated', name: 'Vanjaram Fish Fry (Marinated)', kind: 'READY_TO_COOK', source: 'SEA', category: 'ready-to-cook',
    description: 'Seer fish steaks in our signature Chettinad masala. Just shallow fry for 4 minutes a side.',
    tags: ['vanjaram', 'fish fry', 'marinated', 'ready to cook'], bestseller: true, rating: [4.7, 880],
    variants: [{ label: '250 g', gross: 250, net: 250, pieces: '3-4 steaks', serves: 2, mrp: 479, price: 399 }],
  },
  {
    slug: 'chicken-65-marinated', name: 'Chicken 65 (Marinated)', kind: 'READY_TO_COOK', source: 'FARM', category: 'ready-to-cook',
    description: 'Boneless chicken in spicy 65 marinade. Deep fry & serve!',
    tags: ['chicken 65', 'marinated', 'ready to cook'], rating: [4.5, 720],
    variants: [{ label: '450 g', gross: 450, net: 450, serves: 3, mrp: 299, price: 249 }],
  },
  {
    slug: 'prawn-masala-marinated', name: 'Prawn Pepper Fry (Marinated)', kind: 'READY_TO_COOK', source: 'SEA', category: 'ready-to-cook',
    description: 'Cleaned prawns in black pepper & curry leaf masala.',
    tags: ['prawn', 'eral', 'pepper fry', 'marinated'], rating: [4.6, 410],
    variants: [{ label: '250 g', gross: 250, net: 250, serves: 2, mrp: 419, price: 349 }],
  },

  // ───── Dry fish ─────
  {
    slug: 'nethili-karuvadu', name: 'Nethili Karuvadu', localName: 'நெத்திலி கருவாடு', kind: 'DRY_FISH', source: 'SEA', category: 'dry-fish',
    description: 'Sun-dried anchovies, cleaned and low in salt.',
    tags: ['karuvadu', 'dry fish', 'nethili', 'dried'], rating: [4.4, 330],
    variants: [{ label: '200 g', gross: 200, net: 200, serves: 3, mrp: 239, price: 199 }],
  },
  {
    slug: 'vanjaram-karuvadu', name: 'Vanjaram Karuvadu', localName: 'வஞ்சிரம் கருவாடு', kind: 'DRY_FISH', source: 'SEA', category: 'dry-fish',
    description: 'Premium dried seer fish slices for karuvadu kuzhambu.',
    tags: ['karuvadu', 'dry fish', 'vanjaram'], rating: [4.5, 210],
    variants: [{ label: '200 g', gross: 200, net: 200, serves: 3, mrp: 449, price: 379 }],
  },
];

/** The production seed never deletes anything: it only runs on an empty database, with explicit consent. */
async function assertSafeProductionSeed() {
  if (process.env.ALLOW_PRODUCTION_SEED !== 'yes') {
    throw new Error('Refusing to seed production. For the FIRST install only run: ALLOW_PRODUCTION_SEED=yes ADMIN_PHONE=<your mobile> npm run db:seed');
  }
  if (!/^[6-9]\d{9}$/.test(process.env.ADMIN_PHONE ?? '')) {
    throw new Error('Set ADMIN_PHONE to the owner\'s 10 digit mobile number (used to log in as admin)');
  }
  const [stores, users, orders] = await Promise.all([prisma.store.count(), prisma.user.count(), prisma.order.count()]);
  if (stores + users + orders > 0) throw new Error('This database already has data – the first-install seed only runs on an empty database');
}

async function main() {
  if (isProd) {
    await assertSafeProductionSeed();
    console.log('🚀 First install: loading the catalog into the production database…');
  } else {
    await clearDatabase();
  }
  await loadCatalog();
}

async function clearDatabase() {
  console.log('🧹 Clearing existing data…');
  await prisma.$transaction([
    prisma.notification.deleteMany(),
    prisma.walletTransaction.deleteMany(),
    prisma.review.deleteMany(),
    prisma.couponRedemption.deleteMany(),
    prisma.orderEvent.deleteMany(),
    prisma.orderItem.deleteMany(),
    prisma.order.deleteMany(),
    prisma.stockAlert.deleteMany(),
    prisma.inventory.deleteMany(),
    prisma.cutOption.deleteMany(),
    prisma.productVariant.deleteMany(),
    prisma.product.deleteMany(),
    prisma.category.deleteMany(),
    prisma.slotTemplate.deleteMany(),
    prisma.address.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.otpRequest.deleteMany(),
    prisma.user.deleteMany(),
    prisma.store.deleteMany(),
    prisma.banner.deleteMany(),
    prisma.coupon.deleteMany(),
    prisma.serviceRequest.deleteMany(),
  ]);
}

async function loadCatalog() {
  console.log('🏪 Store & delivery slots…');
  // Store details: set the STORE_* values in .env (the demo store in Velachery is used when they are empty)
  const store = await prisma.store.create({
    data: {
      ...storeConfig(),
      slots: {
        create: [
          { startTime: '07:00', endTime: '09:00', capacity: 30 },
          { startTime: '09:00', endTime: '11:00', capacity: 30 },
          { startTime: '11:00', endTime: '13:00', capacity: 25 },
          { startTime: '16:00', endTime: '18:00', capacity: 25 },
          { startTime: '18:00', endTime: '20:00', capacity: 30 },
          { startTime: '20:00', endTime: '22:00', capacity: 20 },
        ],
      },
    },
  });

  console.log('📂 Categories…');
  const categoryIds: Record<string, string> = {};
  for (const [i, c] of CATEGORIES.entries()) {
    const created = await prisma.category.create({ data: { ...c, sortOrder: i } });
    categoryIds[c.slug] = created.id;
  }

  console.log(`🐟 ${PRODUCTS.length} products…`);
  for (const [i, p] of PRODUCTS.entries()) {
    const product = await prisma.product.create({
      data: {
        slug: p.slug,
        name: p.name,
        localName: p.localName,
        description: p.description,
        kind: p.kind,
        source: p.source ?? 'NA',
        categoryId: categoryIds[p.category],
        imageUrls: [],
        tags: p.tags.map((t) => t.toLowerCase()),
        isBestseller: !!p.bestseller,
        isTodaysCatch: !!p.todaysCatch,
        catchNote: p.catchNote,
        ratingAvg: p.rating?.[0] ?? 0,
        ratingCount: p.rating?.[1] ?? 0,
        sortOrder: i,
        variants: {
          create: p.variants.map((v, vi) => ({
            label: v.label,
            grossWeightG: v.gross,
            netWeightG: v.net ?? v.gross,
            pieces: v.pieces,
            serves: v.serves,
            mrp: rs(v.mrp),
            price: rs(v.price),
            sortOrder: vi,
          })),
        },
        cutOptions: {
          create: (p.cuts ?? []).map((c, ci) => ({
            name: c.name,
            description: c.description,
            yieldPercent: c.yield ?? null,
            extraPrice: rs((c.extra ?? 0)),
            isDefault: c.isDefault ?? ci === 0,
            sortOrder: ci,
          })),
        },
      },
      include: { variants: true },
    });
    // Stock: in development a couple of items are sold out to demo "Notify me"
    const soldOut = !isProd && (p.slug === 'emperor-vilai-meen' || p.slug === 'vanjaram-karuvadu');
    await prisma.inventory.createMany({
      data: product.variants.map((v) => ({
        storeId: store.id,
        variantId: v.id,
        quantity: soldOut ? 0 : 15 + ((i * 7 + v.sortOrder * 3) % 30),
      })),
    });
  }

  console.log('🎁 Banners & coupons…');
  await prisma.banner.createMany({
    data: [
      { title: 'Fresh catch, every morning', subtitle: 'Straight from Kasimedu harbour to your kitchen', bgColor: '#E4322B', textColor: '#FFFFFF', deeplink: 'category/fish', sortOrder: 0 },
      { title: '₹100 OFF your first order', subtitle: 'Use code WELCOME100 • Min order ₹499', bgColor: '#FFE14D', textColor: '#1F1F1F', deeplink: 'coupon/WELCOME100', sortOrder: 1 },
      { title: 'Fair Weight Guarantee', subtitle: 'Every order is weighed. Short weight? Auto refund!', bgColor: '#0B4F8A', textColor: '#FFFFFF', deeplink: 'page/fair-weight', sortOrder: 2 },
      { title: 'Prawn Fiesta 🦐', subtitle: 'Cleaned & deveined at no extra cost', bgColor: '#F57C00', textColor: '#FFFFFF', deeplink: 'category/prawns-crabs', sortOrder: 3 },
    ],
  });
  await prisma.coupon.createMany({
    data: [
      { code: 'WELCOME100', title: '₹100 off on first order', description: 'Flat ₹100 off on your first order above ₹499', discountType: 'FLAT', discountValue: rs(100), minOrderValue: rs(499), firstOrderOnly: true },
      { code: 'FRESH10', title: '10% off up to ₹150', description: '10% off on orders above ₹699. Use up to 5 times.', discountType: 'PERCENT', discountValue: 10, maxDiscount: rs(150), minOrderValue: rs(699), perUserLimit: 5 },
      { code: 'SEAFOOD50', title: '₹50 off', description: 'Flat ₹50 off on orders above ₹599', discountType: 'FLAT', discountValue: rs(50), minOrderValue: rs(599), perUserLimit: 3 },
    ],
  });

  if (isProd) {
    const adminPhone = process.env.ADMIN_PHONE!;
    console.log('👤 Owner admin account…');
    await prisma.user.create({ data: { phone: adminPhone, name: process.env.ADMIN_NAME || 'Owner', role: 'ADMIN', referralCode: 'MMADMIN01' } });
    console.log('✅ First install complete');
    console.log(`   Store: ${store.name} (${store.id})`);
    console.log(`   Admin login: ${adminPhone}`);
    return;
  }

  console.log('👤 Staff accounts…');
  await prisma.user.createMany({
    data: [
      { phone: '9000000001', name: 'Admin', role: 'ADMIN', referralCode: 'MMADMIN01' },
      { phone: '9000000002', name: 'Velachery Manager', role: 'STORE_MANAGER', referralCode: 'MMSTORE01', storeId: store.id },
      { phone: '9000000003', name: 'Rider Ravi', role: 'DELIVERY', referralCode: 'MMRIDER01', storeId: store.id },
    ],
  });

  console.log('✅ Seed complete');
  console.log(`   Store id: ${store.id}`);
  console.log('   Admin login: 9000000001 (OTP printed in API log / DEV_FIXED_OTP)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
