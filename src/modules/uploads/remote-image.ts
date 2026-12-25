import { lookup as dnsLookup } from 'node:dns';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { HttpError, fail } from '../../utils/http-error.js';
import { detectType } from './uploads.service.js';

/**
 * Downloads a picture from a link pasted in the admin panel.
 *
 * The server opens an address someone typed, so it must never reach anything private (localhost, the
 * hosting provider's metadata address, a local network). The check runs on the address the socket really
 * connects to, for every redirect, so a DNS name that changes its answer cannot slip past it.
 */

/** Vercel refuses response bodies over 4.5 MB. */
export const MAX_REMOTE_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 4;
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blockedV4.addSubnet(net, prefix, 'ipv4');
}
// IPv6: only global unicast is public, minus the ranges in it that are reserved or wrap an IPv4 address.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const blockedV6 = new BlockList();
blockedV6.addSubnet('2001::', 23, 'ipv6');
blockedV6.addSubnet('2001:db8::', 32, 'ipv6');
blockedV6.addSubnet('2002::', 16, 'ipv6');
blockedV6.addSubnet('3fff::', 20, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, 'ipv4');
  if (family === 6) return globalV6.check(address, 'ipv6') && !blockedV6.check(address, 'ipv6');
  return false;
}

/** What may be contacted. Only the tests pass another guard, to reach their own local server. */
export interface RemoteGuard {
  address: (ip: string) => boolean;
  port: (port: string) => boolean;
}
/** URL.port is empty for the default port (80 / 443). */
const PUBLIC_ONLY: RemoteGuard = { address: isPublicAddress, port: (port) => port === '' };

const blocked = (): HttpError => new HttpError(422, 'This link cannot be used. Paste a link to a public website.');

/** Google Images result links carry the address of the real picture in `imgurl`. */
function unwrap(url: URL): URL {
  const inner = /(^|\.)google\.[a-z.]+$/.test(url.hostname) && url.pathname === '/imgres' && url.searchParams.get('imgurl');
  return inner && URL.canParse(inner) ? new URL(inner) : url;
}

function get(url: URL, guard: RemoteGuard, signal: AbortSignal): Promise<IncomingMessage> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || !guard.port(url.port)) throw blocked();
  // Node does not call `lookup` for a literal IP address.
  if (isIP(host) && !guard.address(host)) throw blocked();

  const lookup: LookupFunction = (hostname, options, done) => {
    dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return done(error, '', 0);
      const first = addresses[0];
      if (!first || !addresses.every(({ address }) => guard.address(address))) return done(blocked(), '', 0);
      if (options.all) return done(null, addresses);
      done(null, first.address, first.family);
    });
  };
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    client
      .get(
        url,
        {
          agent: false,
          lookup,
          signal,
          headers: {
            Accept: 'image/webp,image/png,image/jpeg;q=0.9',
            'Accept-Encoding': 'identity',
            'User-Agent': 'Mozilla/5.0 (compatible; ImageImport/1.0)',
          },
        },
        resolve,
      )
      .on('error', reject);
  });
}

async function readBody(res: IncomingMessage): Promise<Buffer> {
  const tooLarge = 'This picture is larger than 4 MB. Save it on your computer and upload the file instead.';
  if (Number(res.headers['content-length']) > MAX_REMOTE_BYTES) {
    res.destroy();
    fail(413, tooLarge);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of res as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_REMOTE_BYTES) fail(413, tooLarge);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function download(link: string, guard: RemoteGuard): Promise<{ bytes: Buffer; type: string }> {
  let url = unwrap(new URL(link));
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await get(url, guard, signal);
    const status = res.statusCode ?? 0;
    const location = res.headers.location;
    if (status >= 300 && status < 400 && location && URL.canParse(location, url.href)) {
      res.destroy();
      url = new URL(location, url);
      continue;
    }
    if (status !== 200) {
      res.destroy();
      fail(
        422,
        status === 401 || status === 403 || status === 429
          ? 'That website does not allow its picture to be copied by link. Save the picture and upload the file instead.'
          : 'No picture was found at this link. Check the link and try again.',
      );
    }
    if (/^text\/html/i.test(res.headers['content-type'] ?? '')) {
      res.destroy();
      fail(415, 'This is a link to a web page, not to a picture. Right-click the picture, choose "Copy image address" and paste that.');
    }
    const bytes = await readBody(res);
    let ext = '';
    try {
      ext = detectType(bytes);
    } catch {
      // Not a type we know: same answer as for a known type that is not a photo.
    }
    const type = TYPES[ext] ?? fail(415, 'Only PNG, JPG and WEBP pictures can be added by link.');
    return { bytes, type };
  }
  return fail(422, 'This link redirects too many times. Open the picture and copy its address again.');
}

export async function fetchRemoteImage(link: string, guard = PUBLIC_ONLY): Promise<{ bytes: Buffer; type: string }> {
  try {
    return await download(link, guard);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    // DNS, TLS, connection and time-out errors: the link is at fault, not this server.
    return fail(422, 'Could not open this link. Check it, or save the picture and upload the file instead.');
  }
}
