import {
  INFO_PAGE_KEYS,
  type AboutContent,
  type ContentKey,
  type FaqGroup,
  type InfoPageContent,
  type InfoPageKey,
  type PagesContent,
} from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma, transaction, type Db, type Tx } from '../../prisma/client.js';
import { logActivity } from '../system/audit.js';

const EMPTY_ABOUT: AboutContent = { intro: '', story: [], stats: [] };
const emptyInfo = (key: InfoPageKey): InfoPageContent => ({ title: key, intro: '', updated: '', sections: [] });

/** GET /pages: the About page, the FAQ groups and the five info pages. */
export async function getPages(db: Db = prisma): Promise<PagesContent> {
  const [pages, faqs] = await Promise.all([
    db.page.findMany(),
    db.faq.findMany({ orderBy: [{ groupPosition: 'asc' }, { position: 'asc' }] }),
  ]);
  const byKey = new Map(pages.map((page) => [page.key, page.content]));
  const groups: FaqGroup[] = [];
  for (const faq of faqs) {
    const group = groups[faq.groupPosition] ?? (groups[faq.groupPosition] = { title: faq.groupTitle, items: [] });
    group.items.push({ q: faq.question, a: faq.answer });
  }
  return {
    about: (byKey.get('about') as AboutContent | undefined) ?? EMPTY_ABOUT,
    faqs: groups.filter(Boolean),
    info: Object.fromEntries(
      INFO_PAGE_KEYS.map((key) => [key, (byKey.get(key) as InfoPageContent | undefined) ?? emptyInfo(key)]),
    ) as Record<InfoPageKey, InfoPageContent>,
  };
}

/** Replaces all FAQ rows (used by the admin editor and the seed). */
export async function writeFaqs(tx: Tx, faqs: FaqGroup[]): Promise<void> {
  await tx.faq.deleteMany();
  await tx.faq.createMany({
    data: faqs.flatMap((group, groupPosition) =>
      group.items.map((item, position) => ({
        groupTitle: group.title,
        groupPosition,
        question: item.q,
        answer: item.a,
        position,
      })),
    ),
  });
}

export async function writePage(
  tx: Tx,
  key: 'about' | InfoPageKey,
  content: AboutContent | InfoPageContent,
): Promise<void> {
  const value = content as unknown as Prisma.InputJsonValue;
  const title = 'title' in content ? content.title : 'About';
  await tx.page.upsert({ where: { key }, create: { key, title, content: value }, update: { title, content: value } });
}

async function save(actor: Express.AuthUser, key: ContentKey, write: (tx: Tx) => Promise<void>): Promise<PagesContent> {
  await transaction(async (tx) => {
    await write(tx);
    await logActivity(tx, actor, 'CONTENT_UPDATED', 'page', key, `Updated the ${key.replace(/-/g, ' ')} page`);
  });
  return getPages();
}

export const updateAbout = (actor: Express.AuthUser, about: AboutContent) =>
  save(actor, 'about', (tx) => writePage(tx, 'about', about));
export const updateFaqs = (actor: Express.AuthUser, faqs: FaqGroup[]) =>
  save(actor, 'faqs', (tx) => writeFaqs(tx, faqs));
export const updateInfoPage = (actor: Express.AuthUser, key: InfoPageKey, content: InfoPageContent) =>
  save(actor, key, (tx) => writePage(tx, key, content));
