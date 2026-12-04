import { expect, test } from 'vitest';
import { HIBP_RANGE_URL, pwnedCount, sha1Hex } from '../src/core/breach';

test('SHA-1 hex (known value)', async () => {
  expect(await sha1Hex('password')).toBe('5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
});

test('only the first 5 hash characters are sent, with padding requested; the match happens locally', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    // what the API returns: suffix:count lines, including padding rows with count 0
    const body = ['0018A45C4D1DEF81644B54AB7F969B88D65:1', '1E4C9B93F3F0682250B6CF8331B7EE68FD8:9659365', 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0'].join('\r\n');
    return new Response(body, { status: 200 });
  }) as unknown as typeof fetch;

  expect(await pwnedCount('password', fakeFetch)).toBe(9659365);
  expect(calls[0].url).toBe(`${HIBP_RANGE_URL}5BAA6`);
  expect((calls[0].init?.headers as Record<string, string>)['Add-Padding']).toBe('true');
  expect(calls[0].init?.body).toBeUndefined(); // nothing else is sent

  calls.length = 0;
  expect(await pwnedCount('My-Secret-Unlisted-Pass-42', fakeFetch)).toBe(0);
  expect(JSON.stringify(calls)).not.toContain('My-Secret'); // the password itself never leaves the device
  expect(new URL(calls[0].url).pathname).toMatch(/^\/range\/[0-9A-F]{5}$/);
});

test('HTTP errors are reported, not treated as "safe"', async () => {
  const failing = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
  await expect(pwnedCount('x', failing)).rejects.toThrow(/503/);
});
