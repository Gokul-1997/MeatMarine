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
