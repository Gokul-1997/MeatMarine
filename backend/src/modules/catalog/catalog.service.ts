import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';

export const productInclude = {
  category: { select: { slug: true, name: true } },
  variants: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
  cutOptions: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

/** variantId -> quantity in stock at the store */
export async function stockMap(storeId: string | undefined, variantIds: string[]) {
  if (!storeId || variantIds.length === 0) return null;
  const rows = await prisma.inventory.findMany({
    where: { storeId, variantId: { in: variantIds } },
    select: { variantId: true, quantity: true },
  });
  return new Map(rows.map((r) => [r.variantId, r.quantity]));
}

export function serializeProduct(p: ProductWithRelations, stock: Map<string, number> | null) {
  const variants = p.variants.map((v) => {
    const qty = stock ? (stock.get(v.id) ?? 0) : null;
    return {
      id: v.id,
      label: v.label,
      grossWeightG: v.grossWeightG,
      netWeightG: v.netWeightG,
      pieces: v.pieces,
      serves: v.serves,
      mrp: v.mrp,
      price: v.price,
      pricePerKg: Math.round((v.price * 1000) / v.grossWeightG / 100) * 100, // whole rupees
      inStock: qty === null ? true : qty > 0,
      lowStock: qty !== null && qty > 0 && qty <= 3,
    };
  });
  const discountPercent = variants[0] && variants[0].mrp > variants[0].price
    ? Math.round(((variants[0].mrp - variants[0].price) / variants[0].mrp) * 100)
    : 0;
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    localName: p.localName,
    description: p.description,
    kind: p.kind,
    source: p.source,
    category: p.category,
    imageUrl: p.imageUrls[0] ?? null,
    imageUrls: p.imageUrls,
    tags: p.tags,
    isBestseller: p.isBestseller,
    isTodaysCatch: p.isTodaysCatch,
    catchNote: p.catchNote,
    ratingAvg: Math.round(p.ratingAvg * 10) / 10,
    ratingCount: p.ratingCount,
    discountPercent,
    inStock: variants.some((v) => v.inStock),
    variants,
    cutOptions: p.cutOptions.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      yieldPercent: c.yieldPercent,
      extraPrice: c.extraPrice,
      isDefault: c.isDefault,
    })),
  };
}

export async function listProducts(where: Prisma.ProductWhereInput, storeId?: string, take = 60) {
  const products = await prisma.product.findMany({
    // a hidden category hides its products everywhere (search, home, related)
    where: { isActive: true, category: { isActive: true }, ...where },
    include: productInclude,
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    take,
  });
  const stock = await stockMap(
    storeId,
    products.flatMap((p) => p.variants.map((v) => v.id)),
  );
  return products
    .map((p) => serializeProduct(p, stock))
    .sort((a, b) => Number(b.inStock) - Number(a.inStock)); // out-of-stock items go last
}
