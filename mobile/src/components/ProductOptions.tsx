import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '@/constants/theme';
import { netWeightFor, rupee, weight } from '@/lib/format';
import type { Product } from '@/lib/types';
import { Ionicons, tap } from './ui';

/** "2 pcs (600-800 g)" → ["2 pcs", "600-800 g"] so the size reads on two tidy lines. */
export function splitLabel(label: string): [string, string | null] {
  const m = label.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  return m ? [m[1], m[2]] : [label, null];
}

const cutHeading = (p: Product) =>
  p.kind === 'FISH' || p.kind === 'SEAFOOD' ? 'How should we clean & cut it?' : 'Choose your cut';

/** Weight + cleaning/cut selector with a live "you'll receive" net weight. */
export function ProductOptions({
  product,
  variantId,
  cutId,
  onVariant,
  onCut,
}: {
  product: Product;
  variantId: string;
  cutId: string | null;
  onVariant: (id: string) => void;
  onCut: (id: string) => void;
}) {
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  const cut = product.cutOptions.find((c) => c.id === cutId) ?? null;
  const net = netWeightFor(variant.grossWeightG, variant.netWeightG, cut?.yieldPercent);

  return (
    <View style={{ gap: spacing.xl }}>
      {product.variants.length > 1 && (
        <View>
          <Text style={styles.heading}>
            <Text style={styles.step}>1 </Text> Select weight
          </Text>
          <View style={styles.variantRow}>
            {product.variants.map((v) => {
              const selected = v.id === variant.id;
              const [main, sub] = splitLabel(v.label);
              return (
                <Pressable
                  key={v.id}
                  disabled={!v.inStock}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: !v.inStock }}
                  onPress={() => {
                    tap();
                    onVariant(v.id);
                  }}
                  style={[styles.variant, selected && styles.selected, !v.inStock && { opacity: 0.45 }]}>
                  {selected && (
                    <View style={styles.check}>
                      <Ionicons name="checkmark" size={13} color="#fff" />
                    </View>
                  )}
                  <Text style={[styles.variantLabel, selected && { color: colors.primaryDark }]}>{main}</Text>
                  {sub ? <Text style={styles.variantSub}>{sub}</Text> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5, marginTop: 4 }}>
                    <Text style={styles.variantPrice}>{rupee(v.price)}</Text>
                    {v.mrp > v.price && <Text style={styles.variantMrp}>{rupee(v.mrp)}</Text>}
                  </View>
                  {!v.inStock ? (
                    <Text style={styles.variantStock}>Sold out</Text>
                  ) : v.lowStock ? (
                    <Text style={styles.variantStock}>Only a few left</Text>
                  ) : v.serves ? (
                    <Text style={styles.variantServes}>Serves {v.serves}</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {product.cutOptions.length > 0 && (
        <View>
          <Text style={styles.heading}>
            {product.variants.length > 1 ? <Text style={styles.step}>2 </Text> : null} {cutHeading(product)}
          </Text>
          <View style={{ gap: 10 }}>
            {product.cutOptions.map((c) => {
              const selected = c.id === cut?.id;
              const cNet = netWeightFor(variant.grossWeightG, variant.netWeightG, c.yieldPercent);
              return (
                <Pressable
                  key={c.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    tap();
                    onCut(c.id);
                  }}
                  style={[styles.cut, selected && styles.selected]}>
                  <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? colors.primary : colors.borderStrong} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cutName, selected && { color: colors.primaryDark }]}>{c.name}</Text>
                    {c.description ? <Text style={styles.cutDesc}>{c.description}</Text> : null}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    {c.yieldPercent ? <Text style={styles.cutNet}>~{weight(cNet)}</Text> : null}
                    {c.extraPrice > 0 ? <Text style={styles.cutExtra}>+{rupee(c.extraPrice)}</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {/* Transparency box – what you pay for vs what you get */}
      <View style={styles.netBox}>
        <View style={styles.netIcon}>
          <Ionicons name="scale-outline" size={20} color={colors.ocean} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.netTitle}>
            You get {net !== variant.grossWeightG ? '~' : ''}
            {weight(net)}
            {net !== variant.grossWeightG ? ' after cleaning' : ''}
          </Text>
          <Text style={styles.netSub}>
            Price is for {weight(variant.grossWeightG)} before cleaning
            {variant.pieces ? ` · ${variant.pieces}` : ''}
            {variant.serves ? ` · serves ${variant.serves}` : ''}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 17, fontWeight: '700', color: colors.text, marginBottom: 12 },
  step: { color: colors.primary },
  variantRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  variant: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 104,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  check: { position: 'absolute', top: 8, right: 8, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  variantLabel: { fontSize: 16, fontWeight: '700', color: colors.text, paddingRight: 22 },
  variantSub: { fontSize: 12.5, color: colors.textMuted, marginTop: 1 },
  variantPrice: { fontSize: 15, fontWeight: '700', color: colors.text },
  variantMrp: { fontSize: 12.5, color: colors.textFaint, textDecorationLine: 'line-through' },
  variantStock: { fontSize: 12, color: colors.warning, fontWeight: '700', marginTop: 4 },
  variantServes: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  cut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cutName: { fontSize: 15.5, fontWeight: '700', color: colors.text },
  cutDesc: { fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  cutNet: { fontSize: 13, fontWeight: '700', color: colors.ocean },
  cutExtra: { fontSize: 13, fontWeight: '700', color: colors.text },
  netBox: { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.oceanSoft, padding: 14, borderRadius: radius.md },
  netIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  netTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  netSub: { fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
});
