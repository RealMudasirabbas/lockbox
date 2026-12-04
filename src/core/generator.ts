// Password generator and strength estimate. All randomness comes from crypto.getRandomValues.

export interface GeneratorOptions {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  avoidAmbiguous: boolean; // skip l, 1, I, O, 0 … which are easy to misread
}

export const DEFAULT_GENERATOR: GeneratorOptions = { length: 20, lower: true, upper: true, digits: true, symbols: true, avoidAmbiguous: true };

const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/~',
};
const AMBIGUOUS = /[lI1O0o]/g;

/** Uniform random integer in [0, max): rejection sampling avoids the modulo bias of `random % max`. */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32) throw new RangeError('max out of range');
  const limit = 2 ** 32 - (2 ** 32 % max);
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

export function generatePassword(opts: GeneratorOptions = DEFAULT_GENERATOR): string {
  const chosen = (Object.keys(SETS) as (keyof typeof SETS)[])
    .filter((k) => opts[k])
    .map((k) => (opts.avoidAmbiguous ? SETS[k].replace(AMBIGUOUS, '') : SETS[k]));
  if (!chosen.length) throw new Error('Choose at least one character type');
  const length = Math.min(128, Math.max(chosen.length, Math.floor(opts.length)));
  const all = chosen.join('');
  // one character from every chosen set, then fill, then shuffle (Fisher–Yates)
  const chars = chosen.map((set) => set[randomInt(set.length)]);
  while (chars.length < length) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

// A short list of the most-used passwords; anything here (or a small variation) is "very weak".
const COMMON = new Set(
  'password 123456 12345678 123456789 1234567890 qwerty abc123 111111 123123 password1 iloveyou admin welcome monkey dragon letmein football baseball sunshine princess qwerty123 1q2w3e4r 654321 superman pakistan pakistan123 lahore karachi islamabad 786786 786 bismillah cricket'.split(' '),
);

export type StrengthLabel = 'very weak' | 'weak' | 'fair' | 'strong' | 'very strong';

/** A rough entropy estimate in bits (character pool × length) with penalties for common patterns. */
export function estimateStrength(pw: string): { bits: number; label: StrengthLabel; hints: string[] } {
  const hints: string[] = [];
  if (!pw) return { bits: 0, label: 'very weak', hints: ['Empty'] };
  const lowered = pw.toLowerCase();
  if (COMMON.has(lowered) || COMMON.has(lowered.replace(/[\d!@#$]+$/, ''))) {
    return { bits: 5, label: 'very weak', hints: ['This is one of the most common passwords'] };
  }
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^a-zA-Z\d]/.test(pw)) pool += 33;
  let bits = pw.length * Math.log2(Math.max(pool, 2));
  if (/(.)\1{2,}/.test(pw)) {
    bits *= 0.75;
    hints.push('Avoid repeated characters');
  }
  if (/(0123|1234|2345|3456|4567|5678|6789|abcd|qwer|asdf)/i.test(pw)) {
    bits *= 0.75;
    hints.push('Avoid sequences like 1234 or qwer');
  }
  if (/^[a-z]+\d{1,4}$/i.test(pw)) {
    bits *= 0.7;
    hints.push('A word plus a few digits is easy to guess');
  }
  if (pw.length < 12) hints.push('Use at least 12 characters');
  const label: StrengthLabel = bits < 28 ? 'very weak' : bits < 45 ? 'weak' : bits < 65 ? 'fair' : bits < 90 ? 'strong' : 'very strong';
  return { bits: Math.round(bits), label, hints };
}
