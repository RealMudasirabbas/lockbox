// Have I Been Pwned "Pwned Passwords" check with k-anonymity:
// only the first 5 characters of the password's SHA-1 hash leave the device. The service returns
// every leaked hash that starts with them (padded with fake ones), and the match happens locally.
import { toHex, utf8 } from './bytes';

export const HIBP_RANGE_URL = 'https://api.pwnedpasswords.com/range/';

export async function sha1Hex(text: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-1', utf8.encode(text)))).toUpperCase();
}

/** How many times the password appears in known breaches (0 = not found). */
export async function pwnedCount(password: string, fetchFn: typeof fetch = fetch): Promise<number> {
  const hash = await sha1Hex(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  const res = await fetchFn(HIBP_RANGE_URL + prefix, { headers: { 'Add-Padding': 'true' } });
  if (!res.ok) throw new Error(`Breach check failed (HTTP ${res.status})`);
  for (const line of (await res.text()).split('\n')) {
    const [s, count] = line.trim().split(':');
    if (s === suffix) return Number(count) || 0; // padding rows have count 0
  }
  return 0;
}
