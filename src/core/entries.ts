// What is stored in the vault. Everything below is encrypted as one blob per entry:
// titles, usernames and tags are secret too (they reveal which sites you use).
import { fromUtf8, utf8 } from './bytes';
import { CorruptDataError, open, type Sealed, seal } from './crypto';

interface Base {
  id: string;
  title: string;
  tags: string[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LoginEntry extends Base {
  kind: 'login';
  username: string;
  password: string;
  url: string;
  notes: string;
  totp: string; // otpauth:// URI or base32 secret; '' if none
  /** Last breach check result; null = never checked. Stored encrypted like everything else. */
  breach: { count: number; checkedAt: string } | null;
}

export interface NoteEntry extends Base {
  kind: 'note';
  body: string;
}

export interface FileEntry extends Base {
  kind: 'file';
  fileName: string;
  mime: string;
  size: number;
  data: string; // base64
  notes: string;
}

export type Entry = LoginEntry | NoteEntry | FileEntry;
export type EntryKind = Entry['kind'];

export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** What sits in IndexedDB and in backup files: an id, a timestamp for merging, and ciphertext. */
export interface StoredEntry extends Sealed {
  id: string;
  updatedAt: string;
}

export function newId(): string {
  return crypto.randomUUID();
}

export function blankEntry(kind: EntryKind, now = new Date().toISOString()): Entry {
  const base = { id: newId(), title: '', tags: [], favorite: false, createdAt: now, updatedAt: now };
  switch (kind) {
    case 'login':
      return { ...base, kind, username: '', password: '', url: '', notes: '', totp: '', breach: null };
    case 'note':
      return { ...base, kind, body: '' };
    case 'file':
      return { ...base, kind, fileName: '', mime: '', size: 0, data: '', notes: '' };
  }
}

export async function encryptEntry(dek: CryptoKey, entry: Entry): Promise<StoredEntry> {
  const sealed = await seal(dek, utf8.encode(JSON.stringify(entry)), `lockbox:entry:${entry.id}`);
  return { id: entry.id, updatedAt: entry.updatedAt, ...sealed };
}

export async function decryptEntry(dek: CryptoKey, stored: StoredEntry): Promise<Entry> {
  let entry: Entry;
  try {
    entry = JSON.parse(fromUtf8.decode(await open(dek, stored, `lockbox:entry:${stored.id}`))) as Entry;
  } catch {
    throw new CorruptDataError(`Entry ${stored.id}`);
  }
  if (entry.id !== stored.id) throw new CorruptDataError(`Entry ${stored.id}`);
  return entry;
}

/** Text that search looks through. Passwords and file contents are deliberately not searchable. */
export function searchText(e: Entry): string {
  const parts = [e.title, ...e.tags];
  if (e.kind === 'login') parts.push(e.username, e.url, e.notes);
  if (e.kind === 'note') parts.push(e.body);
  if (e.kind === 'file') parts.push(e.fileName, e.notes);
  return parts.join(' ').toLowerCase();
}

export function domainOf(url: string): string {
  try {
    return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
