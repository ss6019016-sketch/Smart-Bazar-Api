import { z } from 'zod';
import { WHATSAPP_TEMPLATE_KEYS, type SiteSettings, type WhatsappTemplateKey } from '../../contracts/index.js';

const text = (max: number) => z.string().trim().max(max);
const url = z.string().trim().max(2000);

const templates = z.object(
  Object.fromEntries(WHATSAPP_TEMPLATE_KEYS.map((key) => [key, text(1000)])) as Record<
    WhatsappTemplateKey,
    z.ZodString
  >,
);

/** Body of PUT /admin/settings: the complete SiteSettings document. */
export const siteSettingsSchema = z.object({
  storeName: text(100).min(1, 'Store name is required.'),
  tagline: text(200),
  logoUrl: url,
  faviconUrl: url,
  phoneDisplay: text(30),
  phoneSecondary: text(30),
  whatsappNumber: z
    .string()
    .trim()
    .regex(/^92\d{10}$/, 'WhatsApp number must be in international format, e.g. 923001234567.'),
  email: z.union([z.literal(''), z.email('Enter a valid email address.')]),
  address: text(300),
  hours: text(200),
  social: z.object({ facebook: url, instagram: url, tiktok: url, youtube: url }),
  announcement: z.object({ enabled: z.boolean(), text: text(300) }),
  showRatings: z.boolean().default(false),
  deliveryCities: z
    .array(
      z.object({
        name: text(60).min(1, 'Every delivery city needs a name and a charge of 0 or more.'),
        charge: z.number().int().min(0, 'Every delivery city needs a name and a charge of 0 or more.'),
      }),
    )
    .min(1, 'Every delivery city needs a name and a charge of 0 or more.')
    .max(200),
  defaultTenures: z.array(z.number().int().min(1).max(60)).min(1, 'Choose at least one tenure.').max(24),
  defaultAdvancePercent: z.number().min(0).max(100),
  markup: z.object({ basePercent: z.number().min(0).max(200), perMonthPercent: z.number().min(0).max(50) }),
  lateFee: z.object({
    enabled: z.boolean(),
    type: z.enum(['FIXED', 'PERCENT']),
    value: z.number().min(0).max(1_000_000),
    graceDays: z.number().int().min(0).max(365),
    maxAmount: z.number().int().min(0).max(1_000_000).default(0),
    charity: z.boolean().default(false),
  }),
  seo: z.object({ title: text(200), description: text(500) }),
  whatsappTemplates: templates,
}) satisfies z.ZodType<SiteSettings>;

export const updateSettingsSchema = { body: siteSettingsSchema };
