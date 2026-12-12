import { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/**
 * A colour that fades to transparent, laid over a photo so text next to it stays readable.
 * `to` is the side that ends transparent.
 */
export function Fade({
  color,
  to = 'right',
  from = 1,
  style,
}: {
  color: string;
  to?: 'right' | 'bottom' | 'top';
  /** opacity at the solid side */
  from?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const id = `fade${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const end = to === 'right' ? { x2: '1', y2: '0' } : to === 'bottom' ? { x2: '0', y2: '1' } : { x2: '0', y2: '0' };
  const start = to === 'top' ? { x1: '0', y1: '1' } : { x1: '0', y1: '0' };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} {...start} {...end}>
            <Stop offset="0" stopColor={color} stopOpacity={from} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
