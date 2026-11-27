import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { normalizeItemColors } from '@stylim/shared';
export const category = z.enum(['TOP', 'BOTTOM', 'SHOES', 'GLASSES']);
export const id = z.string().min(1).max(100);
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
    'Invalid date',
  );
export const image = z
  .object({
    base64: z.string().min(1).max(8_400_000),
    mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
    filename: z.string().max(200).optional(),
  })
  .strict();
export const upload = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    category: category.optional(),
    image: image.optional(),
    useMock: z.boolean().optional(),
    externalProcessingConsent: z.boolean().optional(),
    metadataAnalysisConsent: z.boolean().optional(),
  })
  .strict()
  .refine((v) => v.image || v.useMock, 'image or useMock is required');
export const selection = z.object({
  topId: id.nullable().default(null),
  bottomId: id.nullable().default(null),
  shoesId: id.nullable().default(null),
  glassesId: id.nullable().default(null),
});
export const itemPatch = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    category: category.optional(),
    colors: z
      .array(z.string().max(30))
      .max(5)
      .transform((colors, ctx) => {
        try {
          return normalizeItemColors(colors);
        } catch (error) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: error instanceof Error ? error.message : 'Geçersiz renk.',
          });
          return z.NEVER;
        }
      })
      .optional(),
    subcategory: z.string().trim().min(1).max(40).optional(),
    pattern: z.string().trim().min(1).max(40).optional(),
    fit: z.string().trim().min(1).max(40).optional(),
    length: z.string().trim().min(1).max(40).optional(),
    warmthLevel: z.number().int().min(1).max(5).optional(),
    waterproof: z.boolean().optional(),
    seasonTags: z
      .array(z.enum(['spring', 'summer', 'autumn', 'winter']))
      .max(4)
      .optional(),
    favorite: z.boolean().optional(),
    purchasePrice: z.number().nonnegative().max(1_000_000).optional(),
    purchaseDate: date.optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
  })
  .strict();
export const lookbook = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().max(500).default(''),
    outfitIds: z.array(id).max(100).default([]),
  })
  .strict();
export const trip = z
  .object({
    name: z.string().trim().min(1).max(100),
    destination: z.string().trim().min(1).max(100),
    startDate: date,
    endDate: date,
    outfits: z
      .array(z.object({ outfitId: id, date }))
      .max(100)
      .default([]),
  })
  .strict();
export function parse<Output, Def extends z.ZodTypeDef, Input>(
  schema: z.ZodType<Output, Def, Input>,
  body: unknown,
): Output {
  const result = schema.safeParse(body);
  if (!result.success)
    throw new BadRequestException({ message: 'Validation failed', details: result.error.flatten() });
  return result.data;
}
