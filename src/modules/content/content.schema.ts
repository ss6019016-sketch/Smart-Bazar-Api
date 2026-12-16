import { z } from 'zod';
import { INFO_PAGE_KEYS } from '../../contracts/index.js';

const text = (max: number) => z.string().trim().max(max);

export const aboutSchema = {
  body: z.object({
    intro: text(2000),
    story: z.array(text(4000)).max(30),
    stats: z.array(z.object({ value: text(40), label: text(100) })).max(12),
  }),
};

export const faqsSchema = {
  body: z
    .array(
      z.object({
        title: text(150).min(1, 'Every FAQ group needs a title, and every question needs an answer.'),
        items: z
          .array(
            z.object({
              q: text(500).min(1, 'Every FAQ group needs a title, and every question needs an answer.'),
              a: text(4000).min(1, 'Every FAQ group needs a title, and every question needs an answer.'),
            }),
          )
          .max(100),
      }),
    )
    .max(30),
};

export const infoPageSchema = {
  params: z.object({ key: z.enum(INFO_PAGE_KEYS, { message: 'Page not found' }) }),
  body: z.object({
    title: text(150).min(1, 'The page needs a title.'),
    intro: text(2000),
    updated: text(60),
    sections: z
      .array(
        z.object({
          heading: text(200),
          paragraphs: z.array(text(4000)).max(50).optional(),
          list: z.array(text(1000)).max(100).optional(),
        }),
      )
      .max(50),
  }),
};
