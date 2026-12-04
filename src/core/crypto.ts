// The vault's cryptography. Design:
//
//   master password ──Argon2id(salt)──▶ KEK (key-encryption key, never stored)
//   random 256-bit DEK (data-encryption key) is stored only encrypted with the KEK
//   every entry is encrypted with the DEK using AES-256-GCM, with the entry id as
//   "additional authenticated data", so an encrypted entry can't be swapped onto another id.
//
// Changing the master password only re-encrypts the small DEK, not every entry.
// A wrong password is detected because AES-GCM decryption of the DEK fails its integrity check.
import { argon2id } from 'hash-wasm';
import { fromB64, randomBytes, toB64, utf8, wipe } from './bytes';

export interface KdfParams {
  alg: 'argon2id';
  salt: string; // base64, 16 bytes
  memoryKiB: number;
  iterations: number;
  parallelism: number;
}

export interface Sealed {
  iv: string; // base64, 12 bytes, fresh for every encryption
  ct: string; // base64 ciphertext + 16-byte GCM tag
}

export interface VaultHeader {
  format: 'lockbox-vault';
  version: 1;
  kdf: KdfParams;
  wrappedKey: Sealed;
  createdAt: string;
}

/** OWASP-recommended Argon2id settings: 64 MiB memory, 3 passes (~0.3–1 s on a phone). */
export const DEFAULT_KDF = { memoryKiB: 64 * 1024, iterations: 3, parallelism: 1 } as const;

export class WrongPasswordError extends Error {
  constructor() {
    super('Wrong master password');
    this.name = 'WrongPasswordError';
  }
}

export class CorruptDataError extends Error {
  constructor(what: string) {
    super(`${what} could not be decrypted: it was changed or damaged`);
    this.name = 'CorruptDataError';
  }
}

const AES = { name: 'AES-GCM', length: 256 } as const;

async function importAesKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  // extractable: false → the key can encrypt/decrypt but its bytes can never be read back out
  return crypto.subtle.importKey('raw', raw, AES, false, ['encrypt', 'decrypt']);
}

export async function deriveKek(password: string, kdf: KdfParams): Promise<CryptoKey> {
  if (kdf.alg !== 'argon2id') throw new Error(`Unsupported key derivation: ${kdf.alg}`);
  const raw = (await argon2id({
    password: password.normalize('NFKC'), // the same password typed on phone and PC gives the same key
    salt: fromB64(kdf.salt),
    memorySize: kdf.memoryKiB,
    iterations: kdf.iterations,
    parallelism: kdf.parallelism,
    hashLength: 32,
    outputType: 'binary',
  })) as Uint8Array<ArrayBuffer>;
  try {
    return await importAesKey(raw);
  } finally {
    wipe(raw);
  }
}

export async function seal(key: CryptoKey, plaintext: Uint8Array<ArrayBuffer>, aad?: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const params: AesGcmParams = { name: 'AES-GCM', iv, ...(aad ? { additionalData: utf8.encode(aad) } : {}) };
  const ct = new Uint8Array(await crypto.subtle.encrypt(params, key, plaintext));
  return { iv: toB64(iv), ct: toB64(ct) };
}

/** Throws a DOMException (OperationError) if the key is wrong or the data was tampered with. */
export async function open(key: CryptoKey, sealed: Sealed, aad?: string): Promise<Uint8Array<ArrayBuffer>> {
  const params: AesGcmParams = { name: 'AES-GCM', iv: fromB64(sealed.iv), ...(aad ? { additionalData: utf8.encode(aad) } : {}) };
  return new Uint8Array(await crypto.subtle.decrypt(params, key, fromB64(sealed.ct)));
}

const DEK_AAD = 'lockbox:dek:v1';

/** Creates a new vault: a random DEK protected by the master password. */
export async function createVaultKeys(
  password: string,
  kdfOptions: Partial<Omit<KdfParams, 'alg' | 'salt'>> = {},
): Promise<{ header: VaultHeader; dek: CryptoKey }> {
  const kdf: KdfParams = { alg: 'argon2id', salt: toB64(randomBytes(16)), ...DEFAULT_KDF, ...kdfOptions };
  const kek = await deriveKek(password, kdf);
  const rawDek = randomBytes(32);
  try {
    const wrappedKey = await seal(kek, rawDek, DEK_AAD);
    const dek = await importAesKey(rawDek);
    return { header: { format: 'lockbox-vault', version: 1, kdf, wrappedKey, createdAt: new Date().toISOString() }, dek };
  } finally {
    wipe(rawDek);
  }
}

async function unwrapRawDek(password: string, header: VaultHeader): Promise<Uint8Array<ArrayBuffer>> {
  if (header.format !== 'lockbox-vault' || header.version !== 1) throw new Error('Not a Lockbox vault, or a newer version');
  const kek = await deriveKek(password, header.kdf);
  try {
    return await open(kek, header.wrappedKey, DEK_AAD);
  } catch {
    throw new WrongPasswordError();
  }
}

export async function unlockVaultKey(password: string, header: VaultHeader): Promise<CryptoKey> {
  const raw = await unwrapRawDek(password, header);
  try {
    return await importAesKey(raw);
  } finally {
    wipe(raw);
  }
}

/** New master password: the same DEK, re-wrapped with a new salt and KEK. Entries stay as they are. */
export async function rewrapVaultKey(oldPassword: string, newPassword: string, header: VaultHeader): Promise<VaultHeader> {
  const raw = await unwrapRawDek(oldPassword, header);
  try {
    const kdf: KdfParams = { ...header.kdf, salt: toB64(randomBytes(16)) };
    const kek = await deriveKek(newPassword, kdf);
    return { ...header, kdf, wrappedKey: await seal(kek, raw, DEK_AAD) };
  } finally {
    wipe(raw);
  }
}
