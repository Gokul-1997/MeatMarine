/**
 * Placeholder photos bundled with the app (Unsplash licence, see assets/images/photos/CREDITS.md).
 * They stand in until the shop uploads its own photos: a product's or category's own image always wins.
 * Products the app has no photo for keep the illustrated art.
 */

/** A bundled image: what require('….webp') returns, accepted by <Image source>. */
export type PhotoAsset = number;

const photo = {
  seerFish: require('@/assets/images/photos/seer-fish.webp'),
  redSnapper: require('@/assets/images/photos/red-snapper.webp'),
  whitePomfret: require('@/assets/images/photos/white-pomfret.webp'),
  blackPomfret: require('@/assets/images/photos/black-pomfret.webp'),
  indianMackerel: require('@/assets/images/photos/indian-mackerel.webp'),
  sardines: require('@/assets/images/photos/sardines.webp'),
  anchovies: require('@/assets/images/photos/anchovies.webp'),
  barracuda: require('@/assets/images/photos/barracuda.webp'),
  tuna: require('@/assets/images/photos/tuna.webp'),
  emperorFish: require('@/assets/images/photos/emperor-fish.webp'),
  trevally: require('@/assets/images/photos/trevally.webp'),
  rohu: require('@/assets/images/photos/rohu.webp'),
  tilapia: require('@/assets/images/photos/tilapia.webp'),
  tigerPrawns: require('@/assets/images/photos/tiger-prawns.webp'),
  whitePrawns: require('@/assets/images/photos/white-prawns.webp'),
  mudCrab: require('@/assets/images/photos/mud-crab.webp'),
  squid: require('@/assets/images/photos/squid.webp'),
  chickenCurryCut: require('@/assets/images/photos/chicken-curry-cut.webp'),
  chickenBreast: require('@/assets/images/photos/chicken-breast.webp'),
  chickenDrumsticks: require('@/assets/images/photos/chicken-drumsticks.webp'),
  chickenWings: require('@/assets/images/photos/chicken-wings.webp'),
  countryChicken: require('@/assets/images/photos/country-chicken.webp'),
  muttonCurryCut: require('@/assets/images/photos/mutton-curry-cut.webp'),
  muttonBoneless: require('@/assets/images/photos/mutton-boneless.webp'),
  muttonKeema: require('@/assets/images/photos/mutton-keema.webp'),
  muttonLiver: require('@/assets/images/photos/mutton-liver.webp'),
  muttonPaya: require('@/assets/images/photos/mutton-paya.webp'),
  farmEggs: require('@/assets/images/photos/farm-eggs.webp'),
  countryEggs: require('@/assets/images/photos/country-eggs.webp'),
  fishFryMasala: require('@/assets/images/photos/fish-fry-masala.webp'),
  chicken65: require('@/assets/images/photos/chicken-65.webp'),
  prawnPepperFry: require('@/assets/images/photos/prawn-pepper-fry.webp'),
  nethiliKaruvadu: require('@/assets/images/photos/nethili-karuvadu.webp'),
  vanjaramKaruvadu: require('@/assets/images/photos/vanjaram-karuvadu.webp'),
  catFish: require('@/assets/images/photos/cat-fish.webp'),
  catPrawnsCrabs: require('@/assets/images/photos/cat-prawns-crabs.webp'),
  catChicken: require('@/assets/images/photos/cat-chicken.webp'),
  catMutton: require('@/assets/images/photos/cat-mutton.webp'),
  catEggs: require('@/assets/images/photos/cat-eggs.webp'),
  catDryFish: require('@/assets/images/photos/cat-dry-fish.webp'),
} satisfies Record<string, PhotoAsset>;

/** By product slug (the shop's starting catalogue). */
const PRODUCT: Record<string, PhotoAsset> = {
  'seer-fish-vanjaram': photo.seerFish,
  'red-snapper-sankara': photo.redSnapper,
  'white-pomfret-vavval': photo.whitePomfret,
  'black-pomfret': photo.blackPomfret,
  'indian-mackerel-ayila': photo.indianMackerel,
  'sardine-mathi': photo.sardines,
  'anchovy-nethili': photo.anchovies,
  'barracuda-sheela': photo.barracuda,
  'tuna-soorai': photo.tuna,
  'emperor-vilai-meen': photo.emperorFish,
  'trevally-paarai': photo.trevally,
  'rohu-kendai': photo.rohu,
  'tilapia-jilebi': photo.tilapia,
  'tiger-prawns-large': photo.tigerPrawns,
  'white-prawns-medium': photo.whitePrawns,
  'mud-crab-nandu': photo.mudCrab,
  'squid-kanava': photo.squid,
  'chicken-curry-cut-skinless': photo.chickenCurryCut,
  'chicken-boneless-breast': photo.chickenBreast,
  'chicken-drumsticks': photo.chickenDrumsticks,
  'chicken-wings': photo.chickenWings,
  'country-chicken-nattu-kozhi': photo.countryChicken,
  'mutton-curry-cut': photo.muttonCurryCut,
  'mutton-boneless': photo.muttonBoneless,
  'mutton-keema': photo.muttonKeema,
  'mutton-liver': photo.muttonLiver,
  'mutton-paya': photo.muttonPaya,
  'farm-eggs-12': photo.farmEggs,
  'country-eggs-6': photo.countryEggs,
  'vanjaram-fish-fry-marinated': photo.fishFryMasala,
  'chicken-65-marinated': photo.chicken65,
  'prawn-masala-marinated': photo.prawnPepperFry,
  'nethili-karuvadu': photo.nethiliKaruvadu,
  'vanjaram-karuvadu': photo.vanjaramKaruvadu,
};

const CATEGORY: Record<string, PhotoAsset> = {
  fish: photo.catFish,
  'prawns-crabs': photo.catPrawnsCrabs,
  chicken: photo.catChicken,
  mutton: photo.catMutton,
  eggs: photo.catEggs,
  'ready-to-cook': photo.fishFryMasala,
  'dry-fish': photo.catDryFish,
};

/** Photo for banners that link to a category or offer. */
const BANNER: Record<string, PhotoAsset> = {
  'category/fish': photo.rohu,
  'category/prawns-crabs': photo.tigerPrawns,
  'category/chicken': photo.chickenCurryCut,
  'category/mutton': photo.muttonCurryCut,
  'category/eggs': photo.countryEggs,
  'category/ready-to-cook': photo.fishFryMasala,
  'category/dry-fish': photo.nethiliKaruvadu,
};

export const productPhoto = (slug: string | null | undefined): PhotoAsset | null => (slug ? (PRODUCT[slug] ?? null) : null);

export const categoryPhoto = (slug: string | null | undefined): PhotoAsset | null => (slug ? (CATEGORY[slug] ?? null) : null);

/** A category or product link gets that photo; offers (coupons) show a fresh-catch photo. */
export function bannerPhoto(deeplink: string | null | undefined): PhotoAsset | null {
  if (!deeplink) return null;
  if (BANNER[deeplink]) return BANNER[deeplink];
  if (deeplink.startsWith('product/')) return productPhoto(deeplink.slice('product/'.length));
  if (deeplink.startsWith('coupon/')) return photo.seerFish;
  return null;
}
