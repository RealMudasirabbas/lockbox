// Settings: auto-lock, clipboard, master password, backup/restore, CSV import, erase.
import { useState } from 'react';
import { WrongPasswordError } from '../core/crypto';
import { importPasswordCsv } from '../core/csv-import';
import { estimateStrength } from '../core/generator';
import type { BackupFile, Vault } from '../core/vault';
import { type Settings } from '../settings';
import { Dialog, downloadBlob, PasswordInput, StrengthMeter, today, useToast } from './common';
import { EraseDialog } from './Unlock';

export function SettingsDialog({ vault, settings, onSettings, onClose, onChanged, onErased }: {
  vault: Vault;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onClose: () => void;
  onChanged: () => void;
  onErased: () => void;
}) {
  const toast = useToast();
  const [section, setSection] = useState<'main' | 'password' | 'import-backup' | 'import-csv' | 'erase'>('main');

  if (section === 'password') return <ChangePassword vault={vault} onDone={() => setSection('main')} />;
  // After an import, close Settings so the newly imported entries are visible straight away.
  const afterImport = () => {
    onChanged();
    onClose();
  };
  if (section === 'import-backup') return <ImportBackup vault={vault} onDone={afterImport} onCancel={() => setSection('main')} />;
  if (section === 'import-csv') return <ImportCsv vault={vault} onDone={afterImport} onCancel={() => setSection('main')} />;
  if (section === 'erase') return <EraseDialog vault={vault} onClose={() => setSection('main')} onErased={onErased} />;

  return (
    <Dialog title="Settings" onClose={onClose}>
      <section className="stack">
        <h3>Safety</h3>
        <label className="field">
          <span>Lock automatically after</span>
          <select value={settings.autoLockMinutes} onChange={(e) => onSettings({ ...settings, autoLockMinutes: Number(e.target.value) })}>
            {[1, 2, 5, 15, 30, 60].map((m) => (
              <option key={m} value={m}>
                {m} minute{m > 1 ? 's' : ''} without activity
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Clear copied passwords from the clipboard after</span>
          <select value={settings.clipboardSeconds} onChange={(e) => onSettings({ ...settings, clipboardSeconds: Number(e.target.value) })}>
            {[10, 20, 30, 60, 120].map((s) => (
              <option key={s} value={s}>
                {s} seconds
              </option>
            ))}
          </select>
        </label>
        <button className="secondary" onClick={() => setSection('password')}>
          Change master password…
        </button>
      </section>

      <section className="stack">
        <h3>Backup</h3>
        <p className="muted small">
          The backup file is encrypted exactly like the vault: it needs your master password. Keep a copy off this device (Google Drive, a USB stick). Use it to move
          your vault to another phone or PC.
        </p>
        <button
          className="primary"
          onClick={async () => {
            const backup = await vault.exportBackup();
            downloadBlob(new Blob([JSON.stringify(backup)], { type: 'application/json' }), `lockbox-backup-${today()}.lockbox`);
            localStorage.setItem('lockbox:lastBackup', new Date().toISOString());
            toast('Backup saved to your downloads');
          }}
        >
          Save a backup file
        </button>
        <button className="secondary" onClick={() => setSection('import-backup')}>
          Add entries from a backup…
        </button>
        <button className="secondary" onClick={() => setSection('import-csv')}>
          Import from Chrome / Edge / Firefox / Bitwarden (CSV)…
        </button>
      </section>

      <section className="stack">
        <h3>Danger zone</h3>
        <button className="danger-btn" onClick={() => setSection('erase')}>
          Erase this vault…
        </button>
      </section>
      <p className="muted small">Lockbox 1.0 · AES-256-GCM, Argon2id · everything stays on this device.</p>
    </Dialog>
  );
}

function ChangePassword({ vault, onDone }: { vault: Vault; onDone: () => void }) {
  const toast = useToast();
  const [old, setOld] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Change master password" onClose={onDone}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (pw.length < 10 || ['very weak', 'weak'].includes(estimateStrength(pw).label)) return setError('Choose a stronger new password (10+ characters).');
          if (pw !== pw2) return setError('The new passwords are different.');
          setBusy(true);
          try {
            await vault.changePassword(old, pw);
            toast('Master password changed. Make a new backup: old backups still use the old password.');
            onDone();
          } catch (err) {
            setBusy(false);
            setError(err instanceof WrongPasswordError ? 'The current password is wrong.' : (err as Error).message);
          }
        }}
      >
        <PasswordInput label="Current master password" value={old} onChange={setOld} autoComplete="current-password" autoFocus />
        <PasswordInput label="New master password" value={pw} onChange={setPw} autoComplete="new-password" />
        <StrengthMeter password={pw} />
        <PasswordInput label="New password again" value={pw2} onChange={setPw2} autoComplete="new-password" />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? 'Changing…' : 'Change password'}
        </button>
      </form>
    </Dialog>
  );
}

function ImportBackup({ vault, onDone, onCancel }: { vault: Vault; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Add entries from a backup" onClose={onCancel}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!file) return setError('Choose a backup file.');
          setBusy(true);
          try {
            const r = await vault.mergeBackup(JSON.parse(await file.text()) as BackupFile, pw);
            toast(`${r.added} added, ${r.updated} updated, ${r.unchanged} already up to date`);
            onDone();
          } catch (err) {
            setBusy(false);
            setError(err instanceof WrongPasswordError ? 'Wrong master password for this backup.' : err instanceof SyntaxError ? 'Not a Lockbox backup file.' : (err as Error).message);
          }
        }}
      >
        <p className="muted small">Entries you don't have are added. If both have the same entry, the newer version is kept.</p>
        <input type="file" accept=".lockbox,application/json" aria-label="Backup file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <PasswordInput label="Master password of that backup" value={pw} onChange={setPw} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy || !pw}>
          {busy ? 'Importing…' : 'Import'}
        </button>
      </form>
    </Dialog>
  );
}

function ImportCsv({ vault, onDone, onCancel }: { vault: Vault; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const [error, setError] = useState('');
  return (
    <Dialog title="Import passwords from a browser" onClose={onCancel}>
      <ol className="small">
        <li>
          Chrome / Edge: open <code>chrome://password-manager/settings</code> (Edge: <code>edge://wallet/passwords</code>) → <b>Export passwords</b>.
        </li>
        <li>Firefox: <code>about:logins</code> → ⋯ → <b>Export passwords</b>. Bitwarden: Tools → Export vault → .csv.</li>
        <li>Choose the file below.</li>
      </ol>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="CSV file"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            const r = importPasswordCsv(await f.text());
            await vault.saveMany(r.entries);
            toast(`Imported ${r.entries.length} logins from ${r.format}${r.skipped ? ` (${r.skipped} skipped)` : ''}`);
            onDone();
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      />
      {error && <p className="error" role="alert">{error}</p>}
      <p className="warning small">⚠ The exported CSV file contains all your passwords in plain text. <b>Delete it</b> (and empty the Recycle Bin) after importing.</p>
    </Dialog>
  );
}
