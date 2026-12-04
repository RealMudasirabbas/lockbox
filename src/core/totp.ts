// Two-factor codes (TOTP, RFC 6238), the same 6-digit codes Google Authenticator shows.

export type TotpAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512';

export interface TotpConfig {
  secret: Uint8Array<ArrayBuffer>;
  digits: number;
  period: number;
  algorithm: TotpAlgorithm;
  issuer: string;
  account: string;
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(input: string): Uint8Array<ArrayBuffer> {
  const clean = input.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  if (!clean || /[^A-Z2-7]/.test(clean)) throw new Error('Not a valid 2FA secret (expected letters A–Z and digits 2–7)');
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** Accepts an otpauth:// URI (what QR codes contain) or a bare base32 secret. */
export function parseTotp(input: string): TotpConfig {
  const text = input.trim();
  if (!text.toLowerCase().startsWith('otpauth://')) {
    return { secret: base32Decode(text), digits: 6, period: 30, algorithm: 'SHA-1', issuer: '', account: '' };
  }
  const url = new URL(text);
  if (url.host.toLowerCase() !== 'totp') throw new Error('Only time-based codes (TOTP) are supported');
  const p = url.searchParams;
  const label = decodeURIComponent(url.pathname.replace(/^\//, ''));
  const [labelIssuer, account] = label.includes(':') ? label.split(/:(.*)/s, 2) : ['', label];
  const algo = (p.get('algorithm') ?? 'SHA1').toUpperCase().replace('SHA', 'SHA-');
  if (!['SHA-1', 'SHA-256', 'SHA-512'].includes(algo)) throw new Error(`Unsupported algorithm ${algo}`);
  const digits = Number(p.get('digits') ?? 6);
  const period = Number(p.get('period') ?? 30);
  if (![6, 7, 8].includes(digits) || !(period >= 1 && period <= 300)) throw new Error('Unsupported digits or period');
  return {
    secret: base32Decode(p.get('secret') ?? ''),
    digits,
    period,
    algorithm: algo as TotpAlgorithm,
    issuer: p.get('issuer') ?? labelIssuer,
    account: account ?? '',
  };
}

/** The code for a given moment (milliseconds since 1970). */
export async function totpAt(cfg: TotpConfig, timeMs: number): Promise<string> {
  const counter = Math.floor(timeMs / 1000 / cfg.period);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setBigUint64(0, BigInt(counter)); // 8-byte big-endian counter
  const key = await crypto.subtle.importKey('raw', cfg.secret, { name: 'HMAC', hash: cfg.algorithm }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const offset = mac[mac.length - 1] & 0x0f; // dynamic truncation
  const bin = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(bin % 10 ** cfg.digits).padStart(cfg.digits, '0');
}

export function secondsLeft(cfg: Pick<TotpConfig, 'period'>, timeMs: number): number {
  return cfg.period - (Math.floor(timeMs / 1000) % cfg.period);
}
