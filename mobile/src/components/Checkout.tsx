import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, spacing } from '@/constants/theme';
import { rupee } from '@/lib/format';
import type { DeliveryOptions, Quote } from '@/lib/types';
import { Chip, Divider, Ionicons, Row, tap } from './ui';

// ───────────── Delivery: express vs scheduled slot ─────────────

export function DeliveryPicker({
  options,
  deliveryType,
  slot,
  onExpress,
  onSlot,
  expressFee,
}: {
  options: DeliveryOptions | undefined;
  deliveryType: 'EXPRESS' | 'SCHEDULED';
  slot: { date: string; startTime: string } | null;
  onExpress: () => void;
  onSlot: (s: { date: string; startTime: string; label: string }) => void;
  expressFee: number;
}) {
  const days = options?.days ?? [];
  const firstDayWithSlots = days.find((d) => d.slots.some((s) => s.available))?.date;
  const [day, setDay] = useState<string | undefined>(slot?.date ?? firstDayWithSlots);
  const activeDay = days.find((d) => d.date === (day ?? firstDayWithSlots)) ?? days[0];
  const scheduled = deliveryType === 'SCHEDULED';

  if (!options) return <Text style={font.small}>Loading delivery slots…</Text>;

  return (
    <View style={{ gap: spacing.sm }}>
      {options.express.available && (
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ selected: !scheduled }}
          onPress={() => {
            tap();
            onExpress();
          }}
          style={[styles.option, !scheduled && styles.optionActive]}>
          <View style={[styles.optionIcon, !scheduled && { backgroundColor: colors.primary }]}>
            <Ionicons name="flash" size={18} color={!scheduled ? '#fff' : colors.textMuted} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.optionTitle}>Express · in {options.express.etaMinutes} mins</Text>
            <Text style={styles.optionSub}>Cleaned & delivered right away</Text>
          </View>
          <Text style={styles.fee}>{expressFee > 0 ? `+${rupee(expressFee)}` : 'FREE'}</Text>
        </Pressable>
      )}

      <View style={[styles.option, { flexDirection: 'column', alignItems: 'stretch' }, scheduled && styles.optionActive]}>
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ selected: scheduled }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
          onPress={() => {
            const first = activeDay?.slots.find((s) => s.available);
            if (!scheduled && first && activeDay) onSlot({ date: first.date, startTime: first.startTime, label: `${activeDay.label}, ${first.label}` });
          }}>
          <View style={[styles.optionIcon, scheduled && { backgroundColor: colors.primary }]}>
            <Ionicons name="calendar" size={17} color={scheduled ? '#fff' : colors.textMuted} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.optionTitle}>Choose a time slot</Text>
            <Text style={styles.optionSub}>Free · pick a time that suits you</Text>
          </View>
        </Pressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: spacing.md }}>
          {days.map((d) => (
            <Chip key={d.date} label={d.label} selected={activeDay?.date === d.date} onPress={() => setDay(d.date)} />
          ))}
        </ScrollView>
        <View style={styles.slots}>
          {activeDay?.slots.map((s) => {
            const selected = scheduled && slot?.date === s.date && slot.startTime === s.startTime;
            return (
              <Pressable
                key={s.startTime}
                disabled={!s.available}
                accessibilityRole="radio"
                accessibilityState={{ selected, disabled: !s.available }}
                onPress={() => {
                  tap();
                  onSlot({ date: s.date, startTime: s.startTime, label: `${activeDay.label}, ${s.label}` });
                }}
                style={[styles.slot, selected && styles.slotActive, !s.available && styles.slotDisabled]}>
                <Text style={[styles.slotText, selected && { color: colors.primaryDark, fontWeight: '700' }, !s.available && { color: colors.textFaint, textDecorationLine: 'line-through' }]}>
                  {s.label}
                </Text>
                {s.available && s.remaining <= 5 ? <Text style={styles.slotHint}>Only {s.remaining} left</Text> : null}
                {!s.available ? <Text style={[styles.slotHint, { color: colors.textFaint }]}>{s.remaining === 0 ? 'Full' : 'Closed'}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

// ───────────── Bill ─────────────

export function BillSummary({ quote }: { quote: Quote }) {
  const s = quote.summary;
  return (
    <View>
      <Row label="Item total (MRP)" value={rupee(s.itemsMrpTotal)} muted />
      {s.productSavings > 0 && <Row label="Product discount" value={`− ${rupee(s.productSavings)}`} valueStyle={{ color: colors.success }} />}
      {s.couponDiscount > 0 && (
        <Row label={`Coupon (${quote.coupon?.code})`} value={`− ${rupee(s.couponDiscount)}`} valueStyle={{ color: colors.success }} />
      )}
      <Row
        label="Delivery fee"
        value={s.baseDeliveryFee === 0 ? 'FREE' : rupee(s.baseDeliveryFee)}
        valueStyle={s.baseDeliveryFee === 0 ? { color: colors.success, fontWeight: '700' } : undefined}
      />
      {s.expressFee > 0 && <Row label="Express delivery" value={rupee(s.expressFee)} />}
      {s.walletUsed > 0 && <Row label="Paid from wallet" value={`− ${rupee(s.walletUsed)}`} valueStyle={{ color: colors.success }} />}
      <Divider style={{ marginVertical: 8 }} />
      <Row label="To pay" value={rupee(s.payable)} bold />
      {s.totalSavings > 0 && (
        <View style={styles.savings}>
          <Ionicons name="happy-outline" size={18} color={colors.success} />
          <Text style={styles.savingsText}>You&apos;re saving {rupee(s.totalSavings)} on this order</Text>
        </View>
      )}
    </View>
  );
}

export function FreeDeliveryProgress({ quote }: { quote: Quote }) {
  const { threshold, remaining } = quote.freeDelivery;
  const done = remaining === 0;
  const pct = Math.min(100, ((threshold - remaining) / threshold) * 100);
  return (
    <View style={[styles.progressWrap, done && { backgroundColor: colors.successSoft }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={done ? 'checkmark-circle' : 'bicycle'} size={20} color={done ? colors.success : colors.ocean} />
        <Text style={styles.progressText}>
          {done ? (
            <Text style={{ color: colors.success, fontWeight: '700' }}>You get FREE delivery!</Text>
          ) : (
            <>
              Add <Text style={{ fontWeight: '700' }}>{rupee(remaining)}</Text> more for <Text style={{ fontWeight: '700', color: colors.success }}>FREE delivery</Text>
            </>
          )}
        </Text>
      </View>
      {!done && (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${pct}%` }]} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionActive: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  optionIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  optionTitle: { fontSize: 15.5, fontWeight: '700', color: colors.text },
  optionSub: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
  fee: { fontSize: 14, fontWeight: '700', color: colors.text },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.md },
  slot: {
    width: '48.5%',
    minHeight: 48,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  slotActive: { borderColor: colors.primary, backgroundColor: '#fff' },
  slotDisabled: { backgroundColor: colors.surfaceMuted, borderColor: colors.surfaceMuted },
  slotText: { fontSize: 14.5, color: colors.text, fontWeight: '600' },
  slotHint: { fontSize: 12, color: colors.warning, marginTop: 2, fontWeight: '700' },
  savings: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.md, backgroundColor: colors.successSoft, borderRadius: radius.sm, padding: 10 },
  savingsText: { color: colors.success, fontWeight: '700', fontSize: 14 },
  progressWrap: { gap: 10, backgroundColor: colors.oceanSoft, borderRadius: radius.md, padding: spacing.md },
  progressText: { flex: 1, fontSize: 14, color: colors.text },
  track: { height: 6, borderRadius: 3, backgroundColor: '#fff', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.ocean },
});
