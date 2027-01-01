import { z } from 'zod';
import { idParam, isoDateTime } from '../../utils/zod.js';

export const campaignInput = z
  .object({
    title: z.string().trim().min(1, 'Campaign title is required.').max(150),
    subtitle: z.string().trim().max(500).default(''),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    discountPercent: z
      .number()
      .int()
      .min(0, 'Discount must be between 0 and 90%.')
      .max(90, 'Discount must be between 0 and 90%.'),
    productIds: z.array(z.string().min(1).max(100)).max(500).default([]),
    bannerImage: z.string().trim().max(2000).default(''),
    badgeImage: z.string().trim().max(2000).default(''),
    isActive: z.boolean().default(true),
  })
  .refine((c) => new Date(c.endsAt) > new Date(c.startsAt), {
    message: 'The end time must be after the start time.',
    path: ['endsAt'],
  });

export const campaignIdSchema = { params: idParam('campaignId') };
export const createCampaignSchema = { body: campaignInput };
export const updateCampaignSchema = { params: idParam('campaignId'), body: campaignInput };
