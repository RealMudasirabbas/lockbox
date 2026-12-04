import { describe, expect, test } from 'vitest';
import { utf8 } from '../src/core/bytes';
import { base32Decode, parseTotp, secondsLeft, type TotpConfig, totpAt } from '../src/core/totp';

// RFC 6238 Appendix B test vectors (8 digits, 30 s period).
const SEEDS = {
  'SHA-1': '12345678901234567890',
  'SHA-256': '12345678901234567890123456789012',
  'SHA-512': '1234567890123456789012345678901234567890123456789012345678901234',
} as const;
const VECTORS: [number, Record<keyof typeof SEEDS, string>][] = [
  [59, { 'SHA-1': '94287082', 'SHA-256': '46119246', 'SHA-512': '90693936' }],
  [1111111109, { 'SHA-1': '07081804', 'SHA-256': '68084774', 'SHA-512': '25091201' }],
  [1111111111, { 'SHA-1': '14050471', 'SHA-256': '67062674', 'SHA-512': '99943326' }],
  [1234567890, { 'SHA-1': '89005924', 'SHA-256': '91819424', 'SHA-512': '93441116' }],
  [2000000000, { 'SHA-1': '69279037', 'SHA-256': '90698825', 'SHA-512': '38618901' }],
  [20000000000, { 'SHA-1': '65353130', 'SHA-256': '77737706', 'SHA-512': '47863826' }],
];

describe('RFC 6238 test vectors', () => {
  for (const algorithm of Object.keys(SEEDS) as (keyof typeof SEEDS)[]) {
    test(algorithm, async () => {
      const cfg: TotpConfig = { secret: utf8.encode(SEEDS[algorithm]), digits: 8, period: 30, algorithm, issuer: '', account: '' };
      for (const [t, expected] of VECTORS) expect(await totpAt(cfg, t * 1000)).toBe(expected[algorithm]);
    });
  }
});

test('base32 decoding (RFC 4648), ignoring spaces, dashes, case and padding', () => {
  expect(new TextDecoder().decode(base32Decode('MZXW6YTBOI======'))).toBe('foobar');
  expect(new TextDecoder().decode(base32Decode('mzxw 6ytb-oi'))).toBe('foobar');
  expect(() => base32Decode('NOT BASE32 1!')).toThrow(/Not a valid 2FA secret/);
});

test('otpauth URIs from QR codes', () => {
  const cfg = parseTotp('otpauth://totp/GitHub:ali%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&digits=6&period=30');
  expect(cfg).toMatchObject({ issuer: 'GitHub', account: 'ali@example.com', digits: 6, period: 30, algorithm: 'SHA-1' });
  expect(parseTotp('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&algorithm=SHA256').algorithm).toBe('SHA-256');
  expect(parseTotp('JBSW Y3DP EHPK 3PXP').digits).toBe(6); // a bare secret typed by hand
  expect(() => parseTotp('otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP')).toThrow(/time-based/);
});

test('a known Google Authenticator example code', async () => {
  // Secret JBSWY3DPEHPK3PXP at Unix time 0 → counter 0
  expect(await totpAt(parseTotp('JBSWY3DPEHPK3PXP'), 0)).toBe('282760');
});

test('seconds left in the current period', () => {
  expect(secondsLeft({ period: 30 }, 0)).toBe(30);
  expect(secondsLeft({ period: 30 }, 29_000)).toBe(1);
  expect(secondsLeft({ period: 30 }, 31_000)).toBe(29);
});
