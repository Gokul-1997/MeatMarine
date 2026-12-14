import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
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
import { Fade } from '@/components/Fade';
import { OutsideAreaNotice } from '@/components/OutsideAreaNotice';
import { ProductRailCard } from '@/components/ProductCard';
import { ErrorView, Ionicons, SectionHeader, Skeleton, type IconName } from '@/components/ui';
import { colors, radius, softShadow, spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { openDeeplink } from '@/lib/deeplink';
import { rupee } from '@/lib/format';
import { bannerPhoto, categoryPhoto } from '@/lib/photos';
import { useDeliveryOptions, useHome, useNotifications } from '@/lib/queries';
import type { Banner, Category, CouponSummary, DeliveryOptions, Product } from '@/lib/types';
import { useLocationStore } from '@/store/location';

const { width: SCREEN_W } = Dimensions.get('window');
const BANNER_W = SCREEN_W - spacing.lg * 2;
const BANNER_GAP = spacing.md;
const SEARCH_HINTS = ['Vanjaram', 'Prawns', 'Chicken curry cut', 'Nethili', 'Mutton', 'Sankara', 'Nandu'];

export default function HomeScreen() {
  const location = useLocationStore((s) => s.location);
  const canDeliver = location?.deliverable !== false;
  const home = useHome();
  const delivery = useDeliveryOptions();
  const { data: notif } = useNotifications();

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <SafeAreaView edges={['top']} style={styles.header}>
        <View style={styles.headerRow}>
          <Image source={require('@/assets/images/emblem.png')} style={styles.logo} contentFit="contain" accessibilityLabel="Meat Marine" />
          <Pressable style={{ flex: 1 }} onPress={() => router.push('/location')} accessibilityRole="button" accessibilityLabel="Change delivery location">
            <View style={styles.locRow}>
              <Ionicons name="location" size={16} color={colors.primary} />
              <Text style={styles.locTitle} numberOfLines={1}>
                {location?.title ?? 'Select location'}
              </Text>
              <Ionicons name="chevron-down" size={17} color={colors.text} />
            </View>
            <Text style={styles.locSub} numberOfLines={1}>
              {canDeliver ? location?.subtitle || 'Tap to choose where to deliver' : 'Outside our delivery area · browsing only'}
            </Text>
          </Pressable>
          <Pressable onPress={() => router.push('/notifications')} hitSlop={8} style={styles.iconBtn} accessibilityLabel="Notifications">
            <Ionicons name="notifications-outline" size={22} color={colors.text} />
            {notif?.unread ? <View style={styles.dot} /> : null}
          </Pressable>
        </View>
        <SearchBar />
        {canDeliver ? <DeliveryStrip options={delivery.data} /> : null}
      </SafeAreaView>

      {home.error && !home.data ? (
        <ErrorView message={errorMessage(home.error)} error={home.error} onRetry={() => home.refetch()} />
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
          {!canDeliver && (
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
              {home.data.banners.length > 0 && <BannerCarousel banners={home.data.banners} />}
              <CategoryGrid categories={home.data.categories} />

              <Rail
                title="Today's fresh catch"
                subtitle="Landed this morning · cleaned & cut on order"
                products={home.data.todaysCatch}
                onAll={() => router.push({ pathname: '/category/[slug]', params: { slug: 'fish' } })}
              />
              <Rail title="Order again" subtitle="Your favourites, one tap away" products={home.data.orderAgain} />
              {home.data.coupons.length > 0 && <Offers coupons={home.data.coupons} />}
              <Rail title="Bestsellers" subtitle="Most loved by our customers" products={home.data.bestsellers} />
              <PromiseSection />
              <Footer />
            </>
          )}
        </ScrollView>
      )}

      <CartBar />
    </View>
  );
}

/** Looks like a search box; opens the search screen. The suggestion changes every few seconds. */
function SearchBar() {
  const [hint, setHint] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setHint((h) => (h + 1) % SEARCH_HINTS.length), 2600);
    return () => clearInterval(t);
  }, []);
  return (
    <Pressable onPress={() => router.push('/search')} style={styles.search} accessibilityRole="search" accessibilityLabel="Search products">
      <Ionicons name="search" size={20} color={colors.textMuted} />
      <Text style={styles.searchText} numberOfLines={1}>
        Search for <Text style={styles.searchHint}>&quot;{SEARCH_HINTS[hint]}&quot;</Text>
      </Text>
    </Pressable>
  );
}

function DeliveryStrip({ options }: { options?: DeliveryOptions }) {
  if (!options) return <View style={styles.stripSpacer} />;
  const day = options.days.find((d) => d.slots.some((s) => s.available));
  const slot = day?.slots.find((s) => s.available);
  const parts: { icon: IconName; color: string; strong: string; text: string }[] = [];
  if (options.express.available) parts.push({ icon: 'flash', color: colors.bolt, strong: `${options.express.etaMinutes} min`, text: 'express delivery' });
  if (day && slot) parts.push({ icon: 'time', color: colors.ocean, strong: slot.label, text: day.label.toLowerCase() });
  if (!parts.length) parts.push({ icon: 'time', color: colors.warning, strong: 'Slots are full', text: 'check again soon' });
  return (
    <View style={styles.strip}>
      {parts.map((p, i) => (
        <View key={p.icon + i} style={[styles.stripItem, i > 0 && styles.stripDivider]}>
          <Ionicons name={p.icon} size={15} color={p.color} />
          <Text style={styles.stripText} numberOfLines={1}>
            <Text style={styles.stripStrong}>{p.strong}</Text> {p.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

function BannerCarousel({ banners }: { banners: Banner[] }) {
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<Banner>>(null);
  const dragging = useRef(false);
  const step = BANNER_W + BANNER_GAP;

  // move on every few seconds, unless the customer is swiping
  useEffect(() => {
    if (banners.length < 2) return;
    const t = setInterval(() => {
      if (dragging.current) return;
      setIndex((i) => {
        const next = (i + 1) % banners.length;
        listRef.current?.scrollToOffset({ offset: next * step, animated: true });
        return next;
      });
    }, 4500);
    return () => clearInterval(t);
  }, [banners.length, step]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragging.current = false;
    setIndex(Math.round(e.nativeEvent.contentOffset.x / step));
  };

  return (
    <View style={styles.bannerSection}>
      <FlatList
        ref={listRef}
        data={banners}
        keyExtractor={(b) => b.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={styles.hList}
        onScrollBeginDrag={() => (dragging.current = true)}
        onMomentumScrollEnd={onScrollEnd}
        renderItem={({ item }) => <BannerCard banner={item} />}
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

function BannerCard({ banner }: { banner: Banner }) {
  const photo = banner.imageUrl ? null : bannerPhoto(banner.deeplink);
  return (
    <Pressable
      onPress={() => openDeeplink(banner.deeplink)}
      style={({ pressed }) => [styles.banner, { backgroundColor: banner.bgColor }, pressed && { opacity: 0.94 }]}
      accessibilityRole="button"
      accessibilityLabel={banner.title}>
      {banner.imageUrl ? (
        <Image source={{ uri: banner.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : (
        <>
          {photo ? (
            <View style={styles.bannerPhotoWrap}>
              <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" />
              <Fade color={banner.bgColor} to="right" style={{ right: '45%' }} />
            </View>
          ) : (
            <>
              <View style={styles.bannerGlow} />
              <Image source={require('@/assets/images/emblem.png')} style={styles.bannerArt} contentFit="contain" />
            </>
          )}
          <View style={styles.bannerText}>
            <Text style={[styles.bannerTitle, { color: banner.textColor }]} numberOfLines={2}>
              {banner.title}
            </Text>
            {banner.subtitle ? (
              <Text style={[styles.bannerSub, { color: banner.textColor }]} numberOfLines={2}>
                {banner.subtitle}
              </Text>
            ) : null}
            <View style={styles.bannerCta}>
              <Text style={styles.bannerCtaText}>{banner.deeplink?.startsWith('coupon/') ? 'Grab offer' : banner.deeplink?.startsWith('page/') ? 'Know more' : 'Shop now'}</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.text} />
            </View>
          </View>
        </>
      )}
    </Pressable>
  );
}

function CategoryGrid({ categories }: { categories: Category[] }) {
  return (
    <View style={styles.section}>
      <SectionHeader title="Shop by category" subtitle="Fresh every morning, cleaned your way" />
      <View style={styles.grid}>
        {categories.map((c) => {
          const photo = c.imageUrl ? { uri: c.imageUrl } : categoryPhoto(c.slug);
          return (
            <Pressable
              key={c.id}
              style={({ pressed }) => [styles.cat, pressed && { opacity: 0.7 }]}
              onPress={() => router.push({ pathname: '/category/[slug]', params: { slug: c.slug } })}
              accessibilityRole="button"
              accessibilityLabel={c.name}>
              <View style={[styles.catRing, { backgroundColor: c.color ?? colors.primarySoft }]}>
                {photo ? (
                  <Image source={photo} style={styles.catPhoto} contentFit="cover" transition={c.imageUrl ? 150 : 0} />
                ) : (
                  <Text style={styles.catEmoji}>{c.emoji ?? '🐟'}</Text>
                )}
              </View>
              <Text style={styles.catName} numberOfLines={2}>
                {c.name}
              </Text>
              {c.localName ? (
                <Text style={styles.catLocal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {c.localName}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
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
        contentContainerStyle={[styles.hList, { gap: spacing.lg }]}
        renderItem={({ item }) => <ProductRailCard product={item} />}
      />
    </View>
  );
}

function Offers({ coupons }: { coupons: CouponSummary[] }) {
  return (
    <View style={styles.section}>
      <SectionHeader title="Offers for you" action="All offers" onAction={() => router.push('/offers')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
        {coupons.map((c) => (
          <Pressable key={c.code} style={styles.coupon} onPress={() => router.push('/offers')} accessibilityRole="button" accessibilityLabel={`${c.title}, code ${c.code}`}>
            <View style={styles.couponStub}>
              <Ionicons name="pricetag" size={20} color="#fff" />
            </View>
            <View style={styles.couponBody}>
              <Text style={styles.couponTitle} numberOfLines={1}>
                {c.title}
              </Text>
              <Text style={styles.couponSub} numberOfLines={1}>
                Use code <Text style={styles.couponCode}>{c.code}</Text>
              </Text>
              {c.minOrderValue ? <Text style={styles.couponMin}>On orders above {rupee(c.minOrderValue)}</Text> : null}
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function PromiseSection() {
  const items: { icon: IconName; title: string; sub: string; onPress?: () => void }[] = [
    { icon: 'scale-outline', title: 'Fair weight', sub: 'Short weight? Auto refund', onPress: () => router.push('/fair-weight') },
    { icon: 'cut-outline', title: 'Cleaned your way', sub: '6+ cleaning & cut styles' },
    { icon: 'snow-outline', title: 'Chilled delivery', sub: 'Packed at 0–4°C' },
    { icon: 'shield-checkmark-outline', title: 'No chemicals', sub: 'No formalin, no ammonia' },
  ];
  return (
    <View style={styles.section}>
      <SectionHeader title="The Meat Marine promise" />
      <View style={styles.promiseGrid}>
        {items.map((i) => (
          <Pressable key={i.title} style={styles.promiseItem} onPress={i.onPress} disabled={!i.onPress} accessibilityRole={i.onPress ? 'button' : 'text'}>
            <View style={styles.promiseIcon}>
              <Ionicons name={i.icon} size={22} color={colors.primary} />
            </View>
            <Text style={styles.promiseTitle}>{i.title}</Text>
            <Text style={styles.promiseSub}>{i.sub}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Footer() {
  return (
    <View style={styles.footer}>
      <Text style={styles.footerBig}>Fresh from{'\n'}our shop to{'\n'}your kitchen</Text>
      <View style={styles.footerBrand}>
        <Image source={require('@/assets/images/emblem.png')} style={styles.footerLogo} contentFit="contain" />
        <Text style={styles.footerText}>Meat & Marine · Fish Market</Text>
      </View>
    </View>
  );
}

function HomeSkeleton() {
  return (
    <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg, marginTop: spacing.lg }}>
      <Skeleton height={168} radius={radius.lg} />
      <Skeleton width={180} height={22} style={{ marginTop: spacing.sm }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ alignItems: 'center', gap: 8 }}>
            <Skeleton width={74} height={74} radius={37} />
            <Skeleton width={56} height={12} />
          </View>
        ))}
      </View>
      <Skeleton width={200} height={22} style={{ marginTop: spacing.sm }} />
      <View style={{ flexDirection: 'row', gap: spacing.lg }}>
        {[0, 1].map((i) => (
          <View key={i} style={{ gap: 10 }}>
            <Skeleton width={236} height={175} radius={radius.md} />
            <Skeleton width={160} height={16} />
            <Skeleton width={110} height={14} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.surface, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: spacing.sm },
  logo: { width: 40, height: 40 },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  locTitle: { color: colors.text, fontSize: 17, fontWeight: '700', flexShrink: 1, marginLeft: 1 },
  locSub: { color: colors.textMuted, fontSize: 12.5, marginTop: 1 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted },
  dot: { position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary, borderWidth: 1.5, borderColor: '#fff' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 12,
    height: 46,
    paddingHorizontal: 14,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchText: { color: colors.textMuted, fontSize: 15, flex: 1 },
  searchHint: { color: colors.text, fontWeight: '500' },
  strip: { flexDirection: 'row', marginTop: 10 },
  stripSpacer: { height: 10 + 18 },
  stripItem: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingRight: 12 },
  stripDivider: { paddingLeft: 12, borderLeftWidth: 1, borderLeftColor: colors.border },
  stripText: { fontSize: 13, color: colors.textMuted, flexShrink: 1 },
  stripStrong: { color: colors.text, fontWeight: '700' },
  notice: { marginHorizontal: spacing.lg, marginTop: spacing.lg },

  section: { marginTop: spacing.xxl + 2 },
  hList: { paddingHorizontal: spacing.lg, gap: BANNER_GAP, paddingBottom: 4 },

  bannerSection: { marginTop: spacing.lg },
  banner: { width: BANNER_W, height: 172, borderRadius: radius.lg, overflow: 'hidden', justifyContent: 'center' },
  bannerPhotoWrap: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '58%' },
  bannerGlow: { position: 'absolute', right: -40, top: -40, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.14)' },
  bannerArt: { position: 'absolute', right: -16, bottom: -16, width: 140, height: 140 },
  bannerText: { paddingHorizontal: spacing.lg + 2, maxWidth: '62%' },
  bannerTitle: { fontSize: 21, fontWeight: '700', lineHeight: 26, letterSpacing: -0.3 },
  bannerSub: { fontSize: 13, marginTop: 6, opacity: 0.95, lineHeight: 18 },
  bannerCta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 },
  bannerCtaText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 5, marginTop: 10 },
  dotItem: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong },
  dotActive: { width: 18, backgroundColor: colors.primary },

  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.sm, rowGap: spacing.lg },
  cat: { width: '25%', alignItems: 'center', paddingHorizontal: 3 },
  catRing: { width: 78, height: 78, borderRadius: 39, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 3, borderColor: '#fff', ...softShadow },
  catPhoto: { width: '100%', height: '100%' },
  catEmoji: { fontSize: 36 },
  catName: { fontSize: 13, fontWeight: '600', color: colors.text, textAlign: 'center', marginTop: 8, lineHeight: 17 },
  catLocal: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: 1 },

  coupon: { width: 286, flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  couponStub: { width: 54, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  couponBody: { flex: 1, paddingHorizontal: spacing.md, paddingVertical: 12 },
  couponTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  couponSub: { fontSize: 13, color: colors.textMuted, marginTop: 3 },
  couponCode: { fontWeight: '700', color: colors.primaryDark, letterSpacing: 0.5 },
  couponMin: { fontSize: 12, color: colors.textFaint, marginTop: 2 },

  promiseGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.lg, gap: spacing.md },
  promiseItem: { width: (SCREEN_W - spacing.lg * 2 - spacing.md) / 2, backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: spacing.md + 2 },
  promiseIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  promiseTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginTop: 10 },
  promiseSub: { fontSize: 12.5, color: colors.textMuted, marginTop: 2, lineHeight: 17 },

  footer: { paddingHorizontal: spacing.lg + 4, paddingTop: 44, paddingBottom: spacing.lg },
  footerBig: { fontSize: 34, fontWeight: '700', color: '#D9DBE0', lineHeight: 39, letterSpacing: -0.6 },
  footerBrand: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: spacing.lg },
  footerLogo: { width: 24, height: 24, opacity: 0.85 },
  footerText: { fontSize: 13, color: colors.textFaint, fontWeight: '600' },
});
