import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/prisma/client.js';
import { api, app, as, reseed } from './helpers.js';

beforeAll(reseed);

describe('contact inbox (H8)', () => {
  it('a website message reaches the inbox and notifies content staff without the phone number', async () => {
    const sent = await request(app).post(api('/contact')).send({
      name: 'Sana Iqbal',
      phone: '03001234567',
      subject: 'Delivery to Gilgit',
      message: 'Do you deliver washing machines to Gilgit on installments?',
    });
    expect(sent.status).toBe(201);
    const ticketId = sent.body.ticketId as string;

    const note = await prisma.notification.findFirstOrThrow({
      where: { type: 'CONTACT_MESSAGE' },
      orderBy: { createdAt: 'desc' },
    });
    expect(note.title).toContain(ticketId);
    expect(`${note.title} ${note.message}`).not.toContain('03001234567');

    const admin = await as('admin');
    const inbox = await admin.get('/admin/contact-messages?status=NEW&search=Gilgit');
    expect(inbox.status).toBe(200);
    expect(inbox.body.items[0].ticketId).toBe(ticketId);
    expect(inbox.body.counts.NEW).toBeGreaterThanOrEqual(1);

    const id = inbox.body.items[0].id as string;
    const updated = await admin.patch(`/admin/contact-messages/${id}`, {
      status: 'REPLIED',
      internalNote: 'Called back, yes.',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.status).toBe('REPLIED');
    expect(updated.body.handledByName).toBeTruthy();
  });

  it('needs content.manage', async () => {
    const recovery = await as('recovery');
    expect((await recovery.get('/admin/contact-messages')).status).toBe(403);
    const notes = await recovery.get('/admin/notifications?type=CONTACT_MESSAGE');
    expect(notes.body.items).toHaveLength(0);
  });
});

describe('settings', () => {
  it('ratings are hidden by default and old settings get new late-fee fields', async () => {
    const res = await request(app).get(api('/settings'));
    expect(res.body.showRatings).toBe(false);
    expect(res.body.lateFee.maxAmount).toBe(0);
    expect(res.body.lateFee.charity).toBe(false);
  });
});
