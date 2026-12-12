import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { Ionicons, type IconName } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useCartCount } from '@/store/cart';

type TabIconProps = { color: ColorValue; focused: boolean; size: number };

function TabIcon({ name, active, color, focused, size }: TabIconProps & { name: IconName; active: IconName }) {
  return <Ionicons name={focused ? active : name} size={size - 2} color={color as string} />;
}

const icon = (name: IconName, active: IconName) => {
  const render = (p: TabIconProps) => <TabIcon name={name} active={active} {...p} />;
  return render;
};

export default function TabsLayout() {
  const cartCount = useCartCount();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarStyle: { borderTopColor: colors.border },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="categories" options={{ title: 'Categories', tabBarIcon: icon('grid-outline', 'grid') }} />
      <Tabs.Screen
        name="cart"
        options={{
          title: 'Cart',
          tabBarIcon: icon('basket-outline', 'basket'),
          tabBarBadge: cartCount > 0 ? cartCount : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.primary, fontSize: 10, fontWeight: '700' },
        }}
      />
      <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: icon('receipt-outline', 'receipt') }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: icon('person-outline', 'person') }} />
    </Tabs>
  );
}
