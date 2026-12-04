// Where the encrypted vault lives: IndexedDB in the browser. Nothing here is ever plaintext.
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { VaultHeader } from './crypto';
import type { StoredEntry } from './entries';

interface Schema extends DBSchema {
  meta: { key: string; value: VaultHeader };
  entries: { key: string; value: StoredEntry };
}

export interface VaultStore {
  getHeader(): Promise<VaultHeader | undefined>;
  putHeader(h: VaultHeader): Promise<void>;
  allEntries(): Promise<StoredEntry[]>;
  putEntries(entries: StoredEntry[]): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  /** Replace the header and all entries in ONE transaction (restore from backup, password change). */
  replaceAll(h: VaultHeader, entries: StoredEntry[]): Promise<void>;
  erase(): Promise<void>;
}

export async function openVaultStore(name = 'lockbox'): Promise<VaultStore> {
  const db: IDBPDatabase<Schema> = await openDB<Schema>(name, 1, {
    upgrade(d) {
      d.createObjectStore('meta');
      d.createObjectStore('entries', { keyPath: 'id' });
    },
  });
  return {
    getHeader: () => db.get('meta', 'header'),
    putHeader: async (h) => void (await db.put('meta', h, 'header')),
    allEntries: () => db.getAll('entries'),
    async putEntries(entries) {
      const tx = db.transaction('entries', 'readwrite');
      await Promise.all([...entries.map((e) => tx.store.put(e)), tx.done]);
    },
    deleteEntry: (id) => db.delete('entries', id),
    async replaceAll(h, entries) {
      const tx = db.transaction(['meta', 'entries'], 'readwrite');
      await tx.objectStore('entries').clear();
      await Promise.all([tx.objectStore('meta').put(h, 'header'), ...entries.map((e) => tx.objectStore('entries').put(e)), tx.done]);
    },
    async erase() {
      const tx = db.transaction(['meta', 'entries'], 'readwrite');
      await Promise.all([tx.objectStore('meta').clear(), tx.objectStore('entries').clear(), tx.done]);
    },
  };
}
