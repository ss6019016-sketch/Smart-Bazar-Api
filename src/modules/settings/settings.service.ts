import type { SiteSettings } from '../../contracts/index.js';
import { DEFAULT_SETTINGS } from '../../domain/default-settings.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction, type Db } from '../../prisma/client.js';
import { logActivity } from '../system/audit.js';

const KEY = 'site';

/** The site settings (stored values over the defaults, so new fields always have a value). */
export async function getSettings(db: Db = prisma): Promise<SiteSettings> {
  const row = await db.siteSetting.findUnique({ where: { key: KEY } });
  const stored = (row?.value ?? {}) as Partial<SiteSettings>;
  const defaults = structuredClone(DEFAULT_SETTINGS);
  // Nested objects are merged too, so settings saved before a field existed get its default.
  return { ...defaults, ...stored, lateFee: { ...defaults.lateFee, ...stored.lateFee } };
}

export async function updateSettings(actor: Express.AuthUser, settings: SiteSettings): Promise<SiteSettings> {
  const value = settings as unknown as Prisma.InputJsonValue;
  await transaction(async (tx) => {
    await tx.siteSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
    await logActivity(tx, actor, 'SETTINGS_UPDATED', 'settings', KEY, 'Updated site settings');
  });
  return getSettings();
}
