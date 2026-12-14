import { router } from 'expo-router';
import { useCart } from '@/store/cart';

/** Banner / notification deeplinks: "category/fish", "product/<slug>", "coupon/CODE", "page/fair-weight", "order/<id>" */
export function openDeeplink(link: string | null | undefined) {
  if (!link) return;
  const [type, value] = link.trim().replace(/^\/+/, '').split('/');
  if (!value) return;
  switch (type) {
    case 'category':
      return router.push({ pathname: '/category/[slug]', params: { slug: value } });
    case 'product':
      return router.push({ pathname: '/product/[slug]', params: { slug: value } });
    case 'order':
      return router.push({ pathname: '/order/[id]', params: { id: value } });
    case 'coupon':
      useCart.getState().applyCoupon(value);
      return router.push('/offers');
    case 'page':
      if (value === 'fair-weight') return router.push('/fair-weight');
      return;
    default:
      return;
  }
}
