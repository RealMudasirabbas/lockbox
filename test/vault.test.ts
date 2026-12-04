import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import { WrongPasswordError } from '../src/core/crypto';
import { blankEntry, type LoginEntry, type NoteEntry } from '../src/core/entries';
import { openVaultStore } from '../src/core/store';
import { reusedPasswords, Vault } from '../src/core/vault';

const FAST = { memoryKiB: 256, iterations: 1 };
let n = 0;
const freshVault = async () => new Vault(await openVaultStore(`test-${++n}`), FAST);
const login = (title: string, password: string) => ({ ...blankEntry('login'), title, username: 'ali', password }) as LoginEntry;

describe('Vault', () => {
  test('create → save → lock → unlock; data survives re-opening the database', async () => {
    const name = `persist-${++n}`;
    const v1 = new Vault(await openVaultStore(name), FAST);
    expect(await v1.exists()).toBe(false);
    await v1.create('master pw');
    await v1.save(login('Gmail', 'g-pass'));
    await v1.save({ ...blankEntry('note'), title: 'Bank PIN', body: '1234' } as NoteEntry);
    v1.lock();
    expect(v1.unlocked).toBe(false);
    expect(() => v1.list()).toThrow(/locked/);

    const v2 = new Vault(await openVaultStore(name), FAST); // like reopening the app
    await expect(v2.unlock('wrong')).rejects.toBeInstanceOf(WrongPasswordError);
    await v2.unlock('master pw');
    expect(v2.list().map((e) => e.title)).toEqual(['Bank PIN', 'Gmail']);
  });

  test('update and delete', async () => {
    const v = await freshVault();
    await v.create('pw');
    const e = await v.save(login('Old', 'x'));
    await v.save({ ...e, title: 'New', favorite: true });
    expect(v.get(e.id)?.title).toBe('New');
    await v.remove(e.id);
    expect(v.list()).toEqual([]);
  });

  test('change master password', async () => {
    const name = `pwchange-${++n}`;
    const v = new Vault(await openVaultStore(name), FAST);
    await v.create('first');
    await v.save(login('A', 'a'));
    await v.changePassword('first', 'second');
    const again = new Vault(await openVaultStore(name), FAST);
    await expect(again.unlock('first')).rejects.toBeInstanceOf(WrongPasswordError);
    await again.unlock('second');
    expect(again.list()).toHaveLength(1);
  });

  test('backup → restore on a new device, with the original master password', async () => {
    const phone = await freshVault();
    await phone.create('phone pw');
    await phone.save(login('Daraz', 'd'));
    const backup = JSON.parse(JSON.stringify(await phone.exportBackup())); // as if saved to a file and read back
    expect(JSON.stringify(backup)).not.toContain('Daraz');

    const pc = await freshVault();
    await expect(pc.restoreBackup(backup, 'wrong')).rejects.toBeInstanceOf(WrongPasswordError);
    await pc.restoreBackup(backup, 'phone pw');
    expect(pc.list()[0].title).toBe('Daraz');
    pc.lock();
    await pc.unlock('phone pw'); // the restored vault keeps the backup's password
    expect(pc.list()).toHaveLength(1);
  });

  test('merging a backup into another vault: new entries added, newer copies win', async () => {
    const a = await freshVault();
    await a.create('pw-a');
    const shared = await a.save(login('Shared', 'v1'));
    const onlyA = await a.save(login('Only A', 'x'));

    const b = await freshVault();
    await b.restoreBackup(JSON.parse(JSON.stringify(await a.exportBackup())), 'pw-a');
    await new Promise((r) => setTimeout(r, 5));
    await b.save({ ...(b.get(shared.id) as LoginEntry), password: 'v2' }); // edited later on device B
    await b.save(login('Only B', 'y'));

    const result = await a.mergeBackup(JSON.parse(JSON.stringify(await b.exportBackup())), 'pw-a');
    expect(result).toEqual({ added: 1, updated: 1, unchanged: 1 });
    expect((a.get(shared.id) as LoginEntry).password).toBe('v2');
    expect(a.get(onlyA.id)).toBeDefined();
    expect(a.list().map((e) => e.title).sort()).toEqual(['Only A', 'Only B', 'Shared']);
  });

  test('refuses to overwrite an existing vault, and rejects files that are not backups', async () => {
    const v = await freshVault();
    await v.create('pw');
    await expect(v.create('pw2')).rejects.toThrow(/already exists/);
    await expect(v.mergeBackup({ hello: 1 } as never, 'pw')).rejects.toThrow(/not a Lockbox backup/);
  });

  test('erase removes everything', async () => {
    const v = await freshVault();
    await v.create('pw');
    await v.save(login('A', 'a'));
    await v.erase();
    expect(await v.exists()).toBe(false);
  });
});

test('reused passwords are found', () => {
  const list = [login('A', 'same'), login('B', 'same'), login('C', 'unique')];
  const reused = reusedPasswords(list);
  expect([...reused.values()]).toEqual([[list[0].id, list[1].id]]);
});
