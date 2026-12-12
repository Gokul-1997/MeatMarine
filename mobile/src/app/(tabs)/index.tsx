import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CART_BAR_SPACE, CartBar } from '@/components/CartBar';
import { OutsideAreaNotice } from '@/components/OutsideAreaNotice';
import { ProductRailCard } from '@/components/ProductCard';
import { ErrorView, Ionicons, SectionHeader, Skeleton, type IconName } from '@/components/ui';
import { colors, hairline, radius, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { openDeeplink } from '@/lib/deeplink';
import { rupee } from '@/lib/format';
import { useDeliveryOptions, useHome, useNotifications } from '@/lib/queries';
import type { Banner, Category, DeliveryOptions, Product } from '@/lib/types';
import { useLocationStore } from '@/store/location';

const { width: SCREEN_W } = Dimensions.get('window');
const BANNER_W = SCREEN_W - spacing.lg * 2;

export default function HomeScreen() {
  const location = useLocationStore((s) => s.location);
  const canDeliver = location?.deliverable !== false;
  const home = useHome();
  const delivery = useDeliveryOptions();
  const { data: notif } = useNotifications();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView edges={['top']} style={styles.header}>
        <View style={styles.headerRow}>
          <Image source={require('@/assets/images/emblem.png')} style={styles.logo} contentFit="contain" accessibilityLabel="Meat Marine" />
          <Pressable style={{ flex: 1 }} onPress={() => router.push('/location')} accessibilityRole="button" accessibilityLabel="Change delivery location">
            <Text style={styles.deliverTo}>{canDeliver ? 'Delivering to' : 'Your location'}</Text>
            <View style={styles.locRow}>
              <Text style={styles.locTitle} numberOfLines={1}>
                {location?.title ?? 'Select location'}
              </Text>
              <Ionicons name="chevron-down" size={18} color={colors.text} />
            </View>
          </Pressable>
          <Pressable onPress={() => router.push('/notifications')} hitSlop={8} style={styles.iconBtn} accessibilityLabel="Notifications">
            <Ionicons name="notifications-outline" size={23} color={colors.text} />
            {notif?.unread ? <View style={styles.dot} /> : null}
          </Pressable>
        </View>
        <Pressable onPress={() => router.push('/search')} style={styles.search} accessibilityRole="search" accessibilityLabel="Search products">
          <Ionicons name="search" size={20} color={colors.textMuted} />
          <Text style={styles.searchText} numberOfLines={1}>
            Search fish, prawns, chicken, mutton…
          </Text>
        </Pressable>
      </SafeAreaView>

      {home.error && !home.data ? (
        <ErrorView message={errorMessage(home.error)} onRetry={() => home.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: CART_BAR_SPACE + spacing.lg }}
          refreshControl={
            <RefreshControl
              refreshing={home.isRefetching}
              onRefresh={() => {
                void home.refetch();
                void delivery.refetch();
              }}
              tintColor={colors.primary}
            />
          }>
          {canDeliver ? (
            <DeliveryPromise options={delivery.data} />
          ) : (
            <OutsideAreaNotice
              title={`We don't deliver to ${location?.title ?? 'this place'} yet`}
              message="You can still look at products and prices. To order, choose a place inside our delivery area."
              action="Change"
              onPress={() => router.push('/location')}
              style={styles.notice}
            />
          )}

          {!home.data ? (
            <HomeSkeleton />
          ) : (
            <>
              <CategoryGrid categories={home.data.categories} />
              {home.data.banners.length > 0 && <BannerCarousel banners={home.data.banners} />}

              <Rail
                title="Today's fresh catch"
                subtitle="Landed this morning · cleaned & cut on order"
                products={home.data.todaysCatch}
                onAll={() => router.push({ pathname: '/category/[slug]', params: { slug: 'fish' } })}
              />
              <Rail title="Order again" subtitle="Your favourites, one tap away" products={home.data.orderAgain} />

              {home.data.coupons.length > 0 && (
                <View style={styles.section}>
                  <SectionHeader title="Offers for you" action="All offers" onAction={() => router.push('/offers')} />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
                    {home.data.coupons.map((c) => (
                      <Pressable key={c.code} style={styles.coupon} onPress={() => router.push('/offers')}>
                        <View style={styles.couponStub}>
                          <Ionicons name="pricetag" size={20} color="#fff" />
                        </View>
                        <View style={styles.couponBody}>
                          <Text style={styles.couponTitle} numberOfLines={1}>
                            {c.title}
                          </Text>
                          <Text style={styles.couponSub} numberOfLines={1}>
                            Code <Text style={styles.couponCode}>{c.code}</Text>
                            {c.minOrderValue ? ` · above ${rupee(c.minOrderValue)}` : ''}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}

              <Rail title="Bestsellers" subtitle="Most loved by our customers" products={home.data.bestsellers} />
              <TrustRow />
            </>
          )}
        </ScrollView>
      )}

      <CartBar />
    </View>
  );
}

function DeliveryPromise({ options }: { options?: DeliveryOptions }) {
  if (!options) return <View style={styles.promiseSpacer} />;
  const nextDay = options.days.find((d) => d.slots.some((s) => s.available));
  const nextSlot = nextDay?.slots.find((s) => s.available);
  const express = options.express.available;
  const items: { icon: IconName; title: string; sub: string; color: string; bg: string }[] = [];
  if (express) {
    items.push({ icon: 'flash', title: `In ${options.express.etaMinutes} mins`, sub: 'Express delivery', color: colors.primary, bg: colors.primarySoft });
  }
  items.push(
    nextSlot
      ? { icon: 'time', title: nextSlot.label, sub: `${nextDay!.label} · next slot`, color: colors.ocean, bg: colors.oceanSoft }
      : { icon: 'time', title: 'Slots are full', sub: 'Please check again soon', color: colors.warning, bg: colors.warningSoft },
  );
  return (
    <View style={styles.promise}>
      {items.map((i) => (
        <View key={i.icon} style={styles.promiseItem}>
          <View style={[styles.promiseIcon, { backgroundColor: i.bg }]}>
            <Ionicons name={i.icon} size={18} color={i.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.promiseTitle} numberOfLines={1}>
              {i.title}
            </Text>
            <Text style={styles.promiseSub} numberOfLines={1}>
              {i.sub}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function CategoryGrid({ categories }: { categories: Category[] }) {
  return (
    <View style={styles.section}>
      <SectionHeader title="Shop by category" />
      <View style={styles.grid}>
        {categories.map((c) => (
          <Pressable
            key={c.id}
            style={({ pressed }) => [styles.cat, pressed && { opacity: 0.7 }]}
            onPress={() => router.push({ pathname: '/category/[slug]', params: { slug: c.slug } })}
            accessibilityRole="button"
            accessibilityLabel={c.name}>
            <View style={[styles.catIcon, { backgroundColor: c.color ?? colors.primarySoft }]}>
              {c.imageUrl ? (
                <Image source={{ uri: c.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <Text style={styles.catEmoji}>{c.emoji ?? '🐟'}</Text>
              )}
            </View>
            <Text style={styles.catName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {c.name}
            </Text>
            {c.localName ? (
              <Text style={styles.catLocal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                {c.localName}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function BannerCarousel({ banners }: { banners: Banner[] }) {
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<Banner>>(null);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(Math.round(e.nativeEvent.contentOffset.x / (BANNER_W + spacing.md)));
  return (
    <View style={styles.section}>
      <FlatList
        ref={listRef}
        data={banners}
        keyExtractor={(b) => b.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={BANNER_W + spacing.md}
        decelerationRate="fast"
        contentContainerStyle={styles.hList}
        onMomentumScrollEnd={onScroll}
        renderItem={({ item }) => (
          <Pressable onPress={() => openDeeplink(item.deeplink)} style={[styles.banner, { backgroundColor: item.bgColor }]} accessibilityRole="button" accessibilityLabel={item.title}>
            {item.imageUrl ? (
              <Image source={{ uri: item.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <>
                <View style={styles.bannerGlow} />
                <Image source={require('@/assets/images/emblem.png')} style={styles.bannerArt} contentFit="contain" />
                <Text style={[styles.bannerTitle, { color: item.textColor }]} numberOfLines={2}>
                  {item.title}
                </Text>
                {item.subtitle ? (
                  <Text style={[styles.bannerSub, { color: item.textColor }]} numberOfLines={2}>
                    {item.subtitle}
                  </Text>
                ) : null}
                <View style={styles.bannerCta}>
                  <Text style={styles.bannerCtaText}>Shop now</Text>
                  <Ionicons name="arrow-forward" size={14} color={colors.text} />
                </View>
              </>
            )}
          </Pressable>
        )}
      />
      {banners.length > 1 && (
        <View style={styles.dots}>
          {banners.map((b, i) => (
            <View key={b.id} style={[styles.dotItem, i === index && styles.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

function Rail({ title, subtitle, products, onAll }: { title: string; subtitle?: string; products: Product[]; onAll?: () => void }) {
  if (!products.length) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title={title} subtitle={subtitle} action={onAll ? 'See all' : undefined} onAction={onAll} />
      <FlatList
        data={products}
        keyExtractor={(p) => p.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.hList}
        renderItem={({ item }) => <ProductRailCard product={item} />}
      />
    </View>
  );
}

function TrustRow() {
  const items = [
    { icon: 'scale-outline' as const, title: 'Fair weight', sub: 'Short weight? Auto refund', onPress: () => router.push('/fair-weight') },
    { icon: 'cut-outline' as const, title: 'Cleaned your way', sub: '6+ cleaning & cut styles' },
    { icon: 'snow-outline' as const, title: 'Chilled delivery', sub: 'Packed at 0–4°C' },
    { icon: 'shield-checkmark-outline' as const, title: 'No chemicals', sub: 'No formalin, no ammonia' },
  ];
  return (
    <View style={styles.trust}>
      <Text style={styles.trustHeading}>The Meat Marine promise</Text>
      <View style={styles.trustGrid}>
        {items.map((i) => (
          <Pressable key={i.title} style={styles.trustItem} onPress={i.onPress} disabled={!i.onPress}>
            <View style={styles.trustIcon}>
              <Ionicons name={i.icon} size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.trustTitle}>{i.title}</Text>
              <Text style={styles.trustSub}>{i.sub}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function HomeSkeleton() {
  return (
    <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, marginTop: spacing.lg }}>
      <Skeleton width={160} height={20} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ alignItems: 'center', gap: 8 }}>
            <Skeleton width={72} height={72} radius={20} />
            <Skeleton width={56} height={12} />
          </View>
        ))}
      </View>
      <Skeleton height={150} radius={radius.lg} />
      <Skeleton width={190} height={20} />
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        {[0, 1].map((i) => (
          <Skeleton key={i} width={168} height={250} radius={radius.lg} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.surface, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: spacing.sm },
  logo: { width: 42, height: 42 },
  deliverTo: { color: colors.textMuted, fontSize: 12.5, fontWeight: '600' },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  locTitle: { color: colors.text, fontSize: 17, fontWeight: '800', flexShrink: 1 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted },
  dot: { position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary, borderWidth: 1.5, borderColor: '#fff' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    height: 48,
    paddingHorizontal: 14,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchText: { color: colors.textMuted, fontSize: 15, flex: 1 },
  promiseSpacer: { height: spacing.lg },
  notice: { marginHorizontal: spacing.lg, marginTop: spacing.lg },
  promise: { flexDirection: 'row', gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: spacing.lg },
  promiseItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: radius.md, padding: 10, ...hairline },
  promiseIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  promiseTitle: { fontSize: 14, fontWeight: '800', color: colors.text },
  promiseSub: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  section: { marginTop: spacing.xl + 4 },
  hList: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.sm, rowGap: spacing.lg },
  cat: { width: '25%', alignItems: 'center', paddingHorizontal: 4 },
  catIcon: { width: 74, height: 74, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  catEmoji: { fontSize: 36 },
  catName: { fontSize: 13, fontWeight: '700', color: colors.text, textAlign: 'center', marginTop: 7 },
  catLocal: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: 1 },
  banner: { width: BANNER_W, height: 156, borderRadius: radius.lg, padding: spacing.lg + 2, overflow: 'hidden', justifyContent: 'center' },
  bannerGlow: { position: 'absolute', right: -40, top: -40, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.14)' },
  bannerArt: { position: 'absolute', right: -18, bottom: -18, width: 140, height: 140 },
  bannerTitle: { fontSize: 21, fontWeight: '900', maxWidth: '64%', lineHeight: 26 },
  bannerSub: { fontSize: 13.5, marginTop: 6, maxWidth: '60%', opacity: 0.95, lineHeight: 18 },
  bannerCta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 },
  bannerCtaText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 5, marginTop: 10 },
  dotItem: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong },
  dotActive: { width: 18, backgroundColor: colors.text },
  coupon: { width: 270, flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, overflow: 'hidden', ...hairline },
  couponStub: { width: 52, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  couponBody: { flex: 1, padding: spacing.md },
  couponTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  couponSub: { fontSize: 13, color: colors.textMuted, marginTop: 3 },
  couponCode: { fontWeight: '800', color: colors.text, letterSpacing: 0.5 },
  trust: { margin: spacing.lg, marginTop: spacing.xxl, padding: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.lg, ...hairline },
  trustHeading: { fontSize: 17, fontWeight: '800', color: colors.text, marginBottom: spacing.lg },
  trustGrid: { gap: spacing.lg },
  trustItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  trustIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  trustTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  trustSub: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
});
