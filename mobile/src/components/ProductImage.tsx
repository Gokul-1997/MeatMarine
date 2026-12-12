import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { kindVisual } from '@/constants/theme';
import { productPhoto } from '@/lib/photos';
import { ProductArt } from './ProductArt';

/**
 * Product photo: the shop's own upload first, then the bundled placeholder photo for this product,
 * then illustrated art.
 */
export function ProductImage({
  uri,
  kind,
  slug,
  style,
  emojiSize = 44,
}: {
  uri: string | null | undefined;
  kind: string | null | undefined;
  slug?: string | null;
  style?: StyleProp<ViewStyle>;
  emojiSize?: number;
}) {
  const [failed, setFailed] = useState(false);
  const bundled = productPhoto(slug);
  const source = uri && !failed ? { uri } : bundled;
  if (!source) return <ProductArt slug={slug} kind={kind} emojiSize={emojiSize} style={style} />;
  const visual = kindVisual[kind ?? 'FISH'] ?? kindVisual.FISH;
  return (
    <View style={[styles.box, { backgroundColor: visual.bg }, style]}>
      <Image
        source={source}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={uri ? 150 : 0}
        onError={() => setFailed(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
});
