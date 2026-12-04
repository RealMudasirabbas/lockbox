import { expect, test } from 'vitest';
import { estimateStrength, generatePassword, randomInt } from '../src/core/generator';

test('length and every chosen character type are respected', () => {
  for (let i = 0; i < 200; i++) {
    const pw = generatePassword({ length: 16, lower: true, upper: true, digits: true, symbols: true, avoidAmbiguous: false });
    expect(pw).toHaveLength(16);
    expect(pw).toMatch(/[a-z]/);
    expect(pw).toMatch(/[A-Z]/);
    expect(pw).toMatch(/\d/);
    expect(pw).toMatch(/[^a-zA-Z\d]/);
  }
});

test('options: digits only, and no ambiguous characters', () => {
  expect(generatePassword({ length: 8, lower: false, upper: false, digits: true, symbols: false, avoidAmbiguous: false })).toMatch(/^\d{8}$/);
  for (let i = 0; i < 200; i++) {
    expect(generatePassword({ length: 40, lower: true, upper: true, digits: true, symbols: false, avoidAmbiguous: true })).not.toMatch(/[lI1O0o]/);
  }
  expect(() => generatePassword({ length: 10, lower: false, upper: false, digits: false, symbols: false, avoidAmbiguous: false })).toThrow();
});

test('passwords do not repeat', () => {
  const seen = new Set(Array.from({ length: 1000 }, () => generatePassword()));
  expect(seen.size).toBe(1000);
});

test('randomInt is unbiased (each of 6 values ~1/6 of 60,000 draws)', () => {
  const counts = new Array(6).fill(0);
  for (let i = 0; i < 60_000; i++) counts[randomInt(6)]++;
  for (const c of counts) expect(Math.abs(c - 10_000)).toBeLessThan(500); // > 5 standard deviations
});

test('strength estimate', () => {
  expect(estimateStrength('password').label).toBe('very weak');
  expect(estimateStrength('Pakistan123').label).toBe('very weak'); // common word + digits
  expect(estimateStrength('ali1234').label).toBe('very weak');
  expect(estimateStrength('Lahore-Chai-Bus-92').label).toMatch(/strong/);
  expect(estimateStrength(generatePassword()).label).toBe('very strong');
  expect(estimateStrength('aaaaaaaaaaaaaaaa').hints).toContain('Avoid repeated characters');
});
