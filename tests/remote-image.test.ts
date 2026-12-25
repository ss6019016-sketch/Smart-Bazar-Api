import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorHandler } from '../src/middlewares/error-handler.js';
import { MAX_REMOTE_BYTES, fetchRemoteImage, isPublicAddress } from '../src/modules/uploads/remote-image.js';
import { uploadRoutes } from '../src/modules/uploads/uploads.routes.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
/** Lets the tests reach their own server on this computer. */
const local = { address: () => true, port: () => true };
let server: http.Server;
let base = '';

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const send = (status: number, headers: http.OutgoingHttpHeaders, body?: Buffer | string) =>
      res.writeHead(status, headers).end(body);
    if (req.url === '/ok.png') return send(200, { 'Content-Type': 'image/png' }, PNG);
    if (req.url === '/moved') return send(302, { Location: '/ok.png' });
    if (req.url === '/to-metadata') return send(302, { Location: 'http://169.254.169.254/latest' });
    if (req.url === '/loop') return send(302, { Location: '/loop' });
    if (req.url === '/page') return send(200, { 'Content-Type': 'text/html' }, '<html></html>');
    if (req.url === '/fake.png') return send(200, { 'Content-Type': 'image/png' }, '<svg onload="alert(1)"/>');
    if (req.url === '/doc') return send(200, { 'Content-Type': 'image/png' }, '%PDF-1.7');
    if (req.url === '/big') return send(200, {}, Buffer.concat([PNG, Buffer.alloc(MAX_REMOTE_BYTES)]));
    if (req.url === '/big-chunked') {
      res.write(PNG);
      return res.end(Buffer.alloc(MAX_REMOTE_BYTES));
    }
    if (req.url === '/forbidden') return send(403, {});
    return send(404, {});
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe('isPublicAddress', () => {
  it.each(['8.8.8.8', '104.16.1.1', '172.32.0.1', '2606:4700::1111'])('allows %s', (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
  });
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    'fe80::1',
    'fd00::1',
    '64:ff9b::7f00:1',
    '2002:7f00:1::',
    'localhost',
  ])('blocks %s', (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });
});

describe('fetchRemoteImage', () => {
  it('returns the picture, also after a redirect and from a Google Images link', async () => {
    const google = `https://www.google.com/imgres?imgurl=${encodeURIComponent(`${base}/ok.png`)}&q=phone`;
    for (const url of [`${base}/ok.png`, `${base}/moved`, google]) {
      expect(await fetchRemoteImage(url, local)).toEqual({ bytes: PNG, type: 'image/png' });
    }
  });

  it.each([
    ['/page', 415, /web page/],
    ['/fake.png', 415, /PNG, JPG and WEBP/],
    ['/doc', 415, /PNG, JPG and WEBP/],
    ['/big', 413, /4 MB/],
    ['/big-chunked', 413, /4 MB/],
    ['/forbidden', 422, /does not allow/],
    ['/missing', 422, /No picture/],
    ['/loop', 422, /redirects/],
  ])('refuses %s', async (path, statusCode, message) => {
    await expect(fetchRemoteImage(base + path, local)).rejects.toMatchObject({
      statusCode,
      message: expect.stringMatching(message),
    });
  });

  it('never opens private addresses, by name, by number or through a redirect', async () => {
    const port = new URL(base).port;
    const anyPort = { address: isPublicAddress, port: () => true };
    for (const url of [
      `${base}/ok.png`,
      `http://127.0.0.1:${port}/ok.png`,
      `http://2130706433:${port}/ok.png`,
      `http://[::1]:${port}/`,
    ]) {
      await expect(fetchRemoteImage(url, anyPort)).rejects.toMatchObject({
        statusCode: 422,
        message: /cannot be used/,
      });
    }
    const start = { address: (ip: string) => ip !== '169.254.169.254', port: () => true };
    await expect(fetchRemoteImage(`${base}/to-metadata`, start)).rejects.toMatchObject({ message: /cannot be used/ });
  });

  it('refuses other ports, schemes and embedded passwords', async () => {
    for (const url of ['http://example.com:8080/a.png', 'ftp://example.com/a.png', 'https://a:b@example.com/a.png']) {
      await expect(fetchRemoteImage(url)).rejects.toMatchObject({ statusCode: 422, message: /cannot be used/ });
    }
  });
});

describe('POST /from-url', () => {
  const app = express().use(express.json(), uploadRoutes, errorHandler);

  it('validates the link and blocks private addresses', async () => {
    for (const url of ['', 'photo.png', 'data:image/png;base64,AAAA', 'http://localhost/a.png']) {
      const res = await request(app).post('/from-url').send({ url });
      expect(res.status).toBe(422);
      expect(res.body.message).toBeTruthy();
    }
  });
});
