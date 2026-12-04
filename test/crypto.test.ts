import { argon2id } from 'hash-wasm';
import { describe, expect, test } from 'vitest';
import { fromB64, toB64, utf8 } from '../src/core/bytes';
import { createVaultKeys, open, rewrapVaultKey, seal, unlockVaultKey, WrongPasswordError } from '../src/core/crypto';
import { blankEntry, decryptEntry, encryptEntry, type LoginEntry } from '../src/core/entries';

const FAST = { memoryKiB: 256, iterations: 1 }; // tests only: real vaults use 64 MiB × 3 passes

test('Argon2id matches the RFC 9106 reference implementation (known-answer test)', async () => {
  // Reference values from the official argon2 CLI: password "password", salt "somesalt", t=2, m=64 MiB, p=1
  const hex = await argon2id({ password: 'password', salt: 'somesalt', iterations: 2, memorySize: 65536, parallelism: 1, hashLength: 32, outputType: 'hex' });
  expect(hex).toBe('09316115d5cf24ed5a15a31a3ba326e5cf32edc24702987c02b6566f61913cf7');
});

describe('vault keys', () => {
  test('the right password unlocks; a wrong one is rejected', async () => {
    const { header, dek } = await createVaultKeys('correct horse battery staple', FAST);
    const sealed = await seal(dek, utf8.encode('hello'));
    const again = await unlockVaultKey('correct horse battery staple', header);
    expect(new TextDecoder().decode(await open(again, sealed))).toBe('hello');
    await expect(unlockVaultKey('Correct horse battery staple', header)).rejects.toBeInstanceOf(WrongPasswordError);
  });

  test('the stored header contains no key material in clear text', async () => {
    const { header } = await createVaultKeys('pw-123456789', FAST);
    expect(header.kdf.alg).toBe('argon2id');
    expect(fromB64(header.kdf.salt)).toHaveLength(16);
    expect(fromB64(header.wrappedKey.iv)).toHaveLength(12);
    expect(fromB64(header.wrappedKey.ct)).toHaveLength(32 + 16); // the 256-bit key + GCM tag, encrypted
    expect(JSON.stringify(header)).not.toContain('pw-123456789');
  });

  test('keys cannot be exported from memory', async () => {
    const { dek } = await createVaultKeys('pw', FAST);
    expect(dek.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', dek)).rejects.toThrow();
  });

  test('same password, different vaults → different salts and keys', async () => {
    const a = await createVaultKeys('same', FAST);
    const b = await createVaultKeys('same', FAST);
    expect(a.header.kdf.salt).not.toBe(b.header.kdf.salt);
    const sealed = await seal(a.dek, utf8.encode('x'));
    await expect(open(b.dek, sealed)).rejects.toThrow();
  });

  test('Unicode passwords are normalised (é typed two different ways is the same password)', async () => {
    const { header } = await createVaultKeys('café', FAST);
    await expect(unlockVaultKey('café', header)).resolves.toBeDefined();
  });

  test('changing the password keeps old data readable and stops the old password', async () => {
    const { header, dek } = await createVaultKeys('old password', FAST);
    const sealed = await seal(dek, utf8.encode('secret'));
    const newHeader = await rewrapVaultKey('old password', 'new password', header);
    expect(newHeader.kdf.salt).not.toBe(header.kdf.salt);
    const dek2 = await unlockVaultKey('new password', newHeader);
    expect(new TextDecoder().decode(await open(dek2, sealed))).toBe('secret');
    await expect(unlockVaultKey('old password', newHeader)).rejects.toBeInstanceOf(WrongPasswordError);
    await expect(rewrapVaultKey('not the old one', 'x', header)).rejects.toBeInstanceOf(WrongPasswordError);
  });
});

describe('entries', () => {
  async function setup() {
    const { dek } = await createVaultKeys('pw', FAST);
    const e = { ...blankEntry('login'), title: 'Gmail', username: 'ali@example.com', password: 'S3cret!' } as LoginEntry;
    return { dek, e, stored: await encryptEntry(dek, e) };
  }

  test('round trip, with nothing readable in the stored form', async () => {
    const { dek, e, stored } = await setup();
    expect(await decryptEntry(dek, stored)).toEqual(e);
    const json = JSON.stringify(stored);
    for (const secret of ['Gmail', 'ali@example.com', 'S3cret!']) expect(json).not.toContain(secret);
  });

  test('every save uses a fresh IV, so identical entries look different', async () => {
    const { dek, e, stored } = await setup();
    const again = await encryptEntry(dek, e);
    expect(again.iv).not.toBe(stored.iv);
    expect(again.ct).not.toBe(stored.ct);
  });

  test('tampering with even one bit is detected', async () => {
    const { dek, stored } = await setup();
    const bytes = fromB64(stored.ct);
    bytes[5] ^= 1;
    await expect(decryptEntry(dek, { ...stored, ct: toB64(bytes) })).rejects.toThrow(/changed or damaged/);
  });

  test('an encrypted entry cannot be moved onto another entry id', async () => {
    const { dek, stored } = await setup();
    await expect(decryptEntry(dek, { ...stored, id: crypto.randomUUID() })).rejects.toThrow(/changed or damaged/);
  });
});
