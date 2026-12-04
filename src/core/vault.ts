// The vault service: create, unlock, lock, save entries, change password, backup and restore.
// The UI talks only to this class; it never sees keys.
import { createVaultKeys, rewrapVaultKey, unlockVaultKey, type VaultHeader } from './crypto';
import { decryptEntry, type Entry, encryptEntry, type StoredEntry } from './entries';
import type { VaultStore } from './store';

export interface BackupFile {
  format: 'lockbox-backup';
  version: 1;
  exportedAt: string;
  header: VaultHeader;
  entries: StoredEntry[];
}

export type KdfOptions = Parameters<typeof createVaultKeys>[1];

export class Vault {
  private dek: CryptoKey | null = null;
  private header: VaultHeader | null = null;
  private entries = new Map<string, Entry>();
  private store: VaultStore;
  private kdfOptions: KdfOptions;

  constructor(store: VaultStore, kdfOptions: KdfOptions = {}) {
    this.store = store;
    this.kdfOptions = kdfOptions;
  }

  async exists(): Promise<boolean> {
    return (await this.store.getHeader()) !== undefined;
  }

  get unlocked(): boolean {
    return this.dek !== null;
  }

  async create(password: string): Promise<void> {
    if (await this.exists()) throw new Error('A vault already exists on this device');
    const { header, dek } = await createVaultKeys(password, this.kdfOptions);
    await this.store.putHeader(header);
    this.header = header;
    this.dek = dek;
    this.entries.clear();
  }

  /** Throws WrongPasswordError on a wrong password. */
  async unlock(password: string): Promise<void> {
    const header = await this.store.getHeader();
    if (!header) throw new Error('No vault on this device');
    const dek = await unlockVaultKey(password, header);
    const decrypted = await Promise.all((await this.store.allEntries()).map((s) => decryptEntry(dek, s)));
    this.header = header;
    this.dek = dek;
    this.entries = new Map(decrypted.map((e) => [e.id, e]));
  }

  /** Forget the key and every decrypted entry. */
  lock(): void {
    this.dek = null;
    this.entries = new Map();
  }

  private key(): CryptoKey {
    if (!this.dek) throw new Error('The vault is locked');
    return this.dek;
  }

  list(): Entry[] {
    this.key();
    return [...this.entries.values()].sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title));
  }

  get(id: string): Entry | undefined {
    this.key();
    return this.entries.get(id);
  }

  async save(entry: Entry): Promise<Entry> {
    const saved = { ...entry, updatedAt: new Date().toISOString() } as Entry;
    await this.store.putEntries([await encryptEntry(this.key(), saved)]);
    this.entries.set(saved.id, saved);
    return saved;
  }

  async saveMany(list: Entry[]): Promise<void> {
    const key = this.key();
    await this.store.putEntries(await Promise.all(list.map((e) => encryptEntry(key, e))));
    for (const e of list) this.entries.set(e.id, e);
  }

  async remove(id: string): Promise<void> {
    this.key();
    await this.store.deleteEntry(id);
    this.entries.delete(id);
  }

  async changePassword(oldPassword: string, newPassword: string): Promise<void> {
    this.key();
    const header = await rewrapVaultKey(oldPassword, newPassword, this.header!);
    await this.store.putHeader(header);
    this.header = header;
  }

  /** The backup is the encrypted vault as-is: opening it needs the master password it was made with. */
  async exportBackup(): Promise<BackupFile> {
    this.key();
    return { format: 'lockbox-backup', version: 1, exportedAt: new Date().toISOString(), header: this.header!, entries: await this.store.allEntries() };
  }

  /** On a device with no vault yet: the backup becomes the vault (same master password). */
  async restoreBackup(backup: BackupFile, password: string): Promise<void> {
    if (await this.exists()) throw new Error('A vault already exists on this device');
    checkBackup(backup);
    const dek = await unlockVaultKey(password, backup.header); // throws WrongPasswordError
    const decrypted = await Promise.all(backup.entries.map((s) => decryptEntry(dek, s)));
    await this.store.replaceAll(backup.header, backup.entries);
    this.header = backup.header;
    this.dek = dek;
    this.entries = new Map(decrypted.map((e) => [e.id, e]));
  }

  /** Into an unlocked vault: entries are re-encrypted with this vault's key; the newer copy of each entry wins. */
  async mergeBackup(backup: BackupFile, backupPassword: string): Promise<{ added: number; updated: number; unchanged: number }> {
    const key = this.key();
    checkBackup(backup);
    const otherKey = await unlockVaultKey(backupPassword, backup.header);
    const incoming = await Promise.all(backup.entries.map((s) => decryptEntry(otherKey, s)));
    const result = { added: 0, updated: 0, unchanged: 0 };
    const toSave: Entry[] = [];
    for (const e of incoming) {
      const mine = this.entries.get(e.id);
      if (!mine) result.added++;
      else if (e.updatedAt > mine.updatedAt) result.updated++;
      else {
        result.unchanged++;
        continue;
      }
      toSave.push(e);
    }
    await this.store.putEntries(await Promise.all(toSave.map((e) => encryptEntry(key, e))));
    for (const e of toSave) this.entries.set(e.id, e);
    return result;
  }

  async erase(): Promise<void> {
    await this.store.erase();
    this.lock();
    this.header = null;
  }
}

function checkBackup(b: BackupFile): void {
  if (b?.format !== 'lockbox-backup' || b.version !== 1 || !b.header || !Array.isArray(b.entries)) {
    throw new Error('This is not a Lockbox backup file');
  }
}

/** Passwords used for more than one login: a leak of one site exposes the others. */
export function reusedPasswords(entries: Entry[]): Map<string, string[]> {
  const byPassword = new Map<string, string[]>();
  for (const e of entries) {
    if (e.kind !== 'login' || !e.password) continue;
    byPassword.set(e.password, [...(byPassword.get(e.password) ?? []), e.id]);
  }
  return new Map([...byPassword].filter(([, ids]) => ids.length > 1));
}
