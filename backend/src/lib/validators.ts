import { z } from 'zod';

/** Accepts 9876543210, +919876543210, 919876543210, 09876543210 → "9876543210" */
export const phoneSchema = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10 digit mobile number'));

export const idSchema = z.string().min(1).max(64);

export const cartItemsSchema = z
  .array(
    z.object({
      variantId: idSchema,
      cutOptionId: idSchema.nullish(),
      quantity: z.number().int().min(1).max(20),
    }),
  )
  .min(1, 'Your cart is empty')
  .max(50);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

type WithoutDefault<S> = S extends z.ZodDefault<infer Inner> ? Inner : S;
type PatchShape<T extends z.ZodRawShape> = { [K in keyof T]: z.ZodOptional<WithoutDefault<T[K]>> };

/**
 * The update (PATCH) version of a create schema: every field optional and without its default value, so an update
 * changes only the fields it sends. Zod 4's .partial() keeps .default() values, which would quietly reset every
 * field the request left out (for example switching a coupon off also cleared "first order only").
 */
export function patchSchema<T extends z.ZodRawShape>(schema: z.ZodObject<T>): z.ZodObject<PatchShape<T>> {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    const inner = field instanceof z.ZodDefault ? (field.unwrap() as z.ZodType) : (field as z.ZodType);
    shape[key] = inner.optional();
  }
  return z.object(shape) as unknown as z.ZodObject<PatchShape<T>>;
}

/** "Seer Fish (Vanjaram)" → "seer-fish-vanjaram"; letters other than a–z are dropped. */
export function slugify(text: string, fallback: string) {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || fallback;
}
