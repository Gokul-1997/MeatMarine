import { Redirect } from 'expo-router';
import { useLocationStore } from '@/store/location';

/** Browse-first: no forced login. We only need a delivery location to show the right store's stock. */
export default function Entry() {
  const location = useLocationStore((s) => s.location);
  return <Redirect href={location ? '/(tabs)' : '/location'} />;
}
