import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { kindVisual } from '@/constants/theme';
import { ProductArt } from './ProductArt';

/** Product photo, or illustrated placeholder art until real photos are uploaded. */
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
  if (!uri || failed) return <ProductArt slug={slug} kind={kind} emojiSize={emojiSize} style={style} />;
  const visual = kindVisual[kind ?? 'FISH'] ?? kindVisual.FISH;
  return (
    <View style={[styles.box, { backgroundColor: visual.bg }, style]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} onError={() => setFailed(true)} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
});
