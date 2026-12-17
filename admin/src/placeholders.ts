/**
 * The sample photos the customer app shows until the shop uploads its own (bundled in the app, Unsplash licence:
 * mobile/assets/images/photos/CREDITS.md). The panel shows the same picture, marked "Sample", so it is clear what
 * customers see today. Keep these lists in step with mobile/src/lib/photos.ts.
 */
const files = import.meta.glob('../../mobile/assets/images/photos/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const byName = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop()!.replace(/\.webp$/, ''), url]));

const PRODUCT: Record<string, string> = {
  'seer-fish-vanjaram': 'seer-fish',
  'red-snapper-sankara': 'red-snapper',
  'white-pomfret-vavval': 'white-pomfret',
  'black-pomfret': 'black-pomfret',
  'indian-mackerel-ayila': 'indian-mackerel',
  'sardine-mathi': 'sardines',
  'anchovy-nethili': 'anchovies',
  'barracuda-sheela': 'barracuda',
  'tuna-soorai': 'tuna',
  'emperor-vilai-meen': 'emperor-fish',
  'trevally-paarai': 'trevally',
  'rohu-kendai': 'rohu',
  'tilapia-jilebi': 'tilapia',
  'tiger-prawns-large': 'tiger-prawns',
  'white-prawns-medium': 'white-prawns',
  'mud-crab-nandu': 'mud-crab',
  'squid-kanava': 'squid',
  'chicken-curry-cut-skinless': 'chicken-curry-cut',
  'chicken-boneless-breast': 'chicken-breast',
  'chicken-drumsticks': 'chicken-drumsticks',
  'chicken-wings': 'chicken-wings',
  'country-chicken-nattu-kozhi': 'country-chicken',
  'mutton-curry-cut': 'mutton-curry-cut',
  'mutton-boneless': 'mutton-boneless',
  'mutton-keema': 'mutton-keema',
  'mutton-liver': 'mutton-liver',
  'mutton-paya': 'mutton-paya',
  'farm-eggs-12': 'farm-eggs',
  'country-eggs-6': 'country-eggs',
  'vanjaram-fish-fry-marinated': 'fish-fry-masala',
  'chicken-65-marinated': 'chicken-65',
  'prawn-masala-marinated': 'prawn-pepper-fry',
  'nethili-karuvadu': 'nethili-karuvadu',
  'vanjaram-karuvadu': 'vanjaram-karuvadu',
};

const CATEGORY: Record<string, string> = {
  fish: 'cat-fish',
  'prawns-crabs': 'cat-prawns-crabs',
  chicken: 'cat-chicken',
  mutton: 'cat-mutton',
  eggs: 'cat-eggs',
  'ready-to-cook': 'fish-fry-masala',
  'dry-fish': 'cat-dry-fish',
};

const BANNER: Record<string, string> = {
  'category/fish': 'rohu',
  'category/prawns-crabs': 'tiger-prawns',
  'category/chicken': 'chicken-curry-cut',
  'category/mutton': 'mutton-curry-cut',
  'category/eggs': 'country-eggs',
  'category/ready-to-cook': 'fish-fry-masala',
  'category/dry-fish': 'nethili-karuvadu',
};

const url = (name: string | undefined) => (name ? (byName[name] ?? null) : null);

/** The app's sample photo for a product, or null (the app then shows a drawing). */
export const sampleProductPhoto = (slug: string | null | undefined) => url(slug ? PRODUCT[slug] : undefined);

export const sampleCategoryPhoto = (slug: string | null | undefined) => url(slug ? CATEGORY[slug] : undefined);

/** The photo a text banner shows on its right side in the app, chosen by where it leads. */
export function sampleBannerPhoto(deeplink: string | null | undefined) {
  if (!deeplink) return null;
  if (BANNER[deeplink]) return url(BANNER[deeplink]);
  if (deeplink.startsWith('product/')) return sampleProductPhoto(deeplink.slice('product/'.length));
  if (deeplink.startsWith('coupon/')) return url('seer-fish');
  return null;
}
