import { z } from 'zod';
import { BANNER_PLACEMENTS } from '../../contracts/index.js';
import { idParam, isoDateTime } from '../../utils/zod.js';

const text = (max: number) => z.string().trim().max(max);

export const bannerInput = z
  .object({
    placement: z.enum(BANNER_PLACEMENTS),
    categorySlug: text(100).optional(),
    eyebrow: text(100).default(''),
    title: text(200).min(1, 'A banner needs a title and a desktop image.'),
    subtitle: text(500).default(''),
    ctaLabel: text(60).default(''),
    link: z.object({
      commands: z.array(text(200)).min(1).max(10),
      queryParams: z.record(z.string(), text(200)).optional(),
    }),
    image: text(2000).min(1, 'A banner needs a title and a desktop image.'),
    imageMobile: text(2000).optional(),
    imageAlt: text(300).default(''),
    imageWidth: z.number().int().min(1).max(10_000),
    imageHeight: z.number().int().min(1).max(10_000),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(100_000).default(0),
    startsAt: isoDateTime.nullable().default(null),
    endsAt: isoDateTime.nullable().default(null),
  })
  .refine((b) => !b.startsAt || !b.endsAt || new Date(b.endsAt) > new Date(b.startsAt), {
    message: 'The end date must be after the start date.',
    path: ['endsAt'],
  });

export const bannerIdSchema = { params: idParam('bannerId') };
export const createBannerSchema = { body: bannerInput };
export const updateBannerSchema = { params: idParam('bannerId'), body: bannerInput };
export const reorderBannersSchema = { body: z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(500) }) };
