/**
 * Meat Marine design tokens – brand colours from the logo (red banner, yellow emblem, ocean-blue fish).
 * Photos carry the colour; the interface stays white and calm. Red is kept for actions (buttons, Add, cart),
 * green for savings, blue for local (Tamil) names and catch details.
 */
export const colors = {
  primary: '#E5322D',
  primaryDark: '#C42520',
  primarySoft: '#FDECEB',
  primaryTint: '#FFF6F5',
  yellow: '#FFD84D',
  yellowSoft: '#FFF7D9',
  ocean: '#1565C0',
  oceanSoft: '#EAF2FC',
  success: '#12893F',
  successSoft: '#E8F5EC',
  /** "18% off" and other savings */
  saving: '#138A43',
  warning: '#A85F00',
  warningSoft: '#FFF3DF',
  danger: '#C62828',
  dangerSoft: '#FDECEC',
  star: '#F5A524',
  /** lightning bolt on delivery times */
  bolt: '#F26B1D',

  text: '#1A1C21',
  textMuted: '#5F636B',
  textFaint: '#8E929B',
  border: '#ECEDF0',
  borderStrong: '#D4D7DD',
  background: '#F4F5F7',
  surface: '#FFFFFF',
  surfaceMuted: '#F5F6F8',
  overlay: 'rgba(15,17,20,0.5)',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
export const radius = { sm: 10, md: 14, lg: 18, xl: 24, pill: 999 } as const;

/** Type scale – nothing smaller than 12 so labels stay readable for every customer. */
export const font = {
  title: { fontSize: 26, fontWeight: '700' as const, color: colors.text, letterSpacing: -0.4 },
  h1: { fontSize: 22, fontWeight: '700' as const, color: colors.text, letterSpacing: -0.3 },
  h2: { fontSize: 18, fontWeight: '700' as const, color: colors.text, letterSpacing: -0.2 },
  h3: { fontSize: 16, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 15, color: colors.text },
  small: { fontSize: 13, color: colors.textMuted },
  tiny: { fontSize: 12, color: colors.textMuted },
};

export const shadow = {
  shadowColor: '#1B1E24',
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 3,
} as const;

/** Very light lift for white cards on white pages. */
export const softShadow = {
  shadowColor: '#1B1E24',
  shadowOpacity: 0.06,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 2 },
  elevation: 2,
} as const;

/** Thin outline used on white cards instead of heavy shadows. */
export const hairline = { borderWidth: 1, borderColor: colors.border } as const;

/** Soft background per product kind, used behind product art and while photos load. */
export const kindVisual: Record<string, { emoji: string; bg: string; bg2: string }> = {
  FISH: { emoji: '🐟', bg: '#EEF6FC', bg2: '#D9EAF7' },
  SEAFOOD: { emoji: '🦐', bg: '#FFF4EB', bg2: '#FFE2CC' },
  CHICKEN: { emoji: '🍗', bg: '#FFF9EA', bg2: '#FCEBC2' },
  MUTTON: { emoji: '🥩', bg: '#FDF2F1', bg2: '#F7DCDA' },
  EGG: { emoji: '🥚', bg: '#F6FAEF', bg2: '#E4EFD5' },
  READY_TO_COOK: { emoji: '🍤', bg: '#F5F1FB', bg2: '#E5DCF4' },
  DRY_FISH: { emoji: '🐟', bg: '#FAF4EA', bg2: '#EEDFC6' },
};
