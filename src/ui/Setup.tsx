// First start: create a vault, or restore one from a backup file.
import { useState } from 'react';
import { WrongPasswordError } from '../core/crypto';
import { estimateStrength } from '../core/generator';
import type { BackupFile, Vault } from '../core/vault';
import { PasswordInput, StrengthMeter } from './common';

export function Setup({ vault, onReady }: { vault: Vault; onReady: () => void }) {
  const [mode, setMode] = useState<'create' | 'restore'>('create');
  return (
    <main className="center-screen">
      <div className="card narrow">
        <div className="logo" aria-hidden>
          🔐
        </div>
        <h1>Lockbox</h1>
        <p className="muted">Your passwords and secrets, encrypted on this device. No account, no cloud.</p>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'create'} onClick={() => setMode('create')}>
            New vault
          </button>
          <button role="tab" aria-selected={mode === 'restore'} onClick={() => setMode('restore')}>
            Restore backup
          </button>
        </div>
        {mode === 'create' ? <Create vault={vault} onReady={onReady} /> : <Restore vault={vault} onReady={onReady} />}
      </div>
    </main>
  );
}

function Create({ vault, onReady }: { vault: Vault; onReady: () => void }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const strength = estimateStrength(pw);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 10) return setError('Use at least 10 characters. A short sentence works well: "Chai at 5 with Ali!"');
    if (['very weak', 'weak'].includes(strength.label)) return setError('This master password is too easy to guess.');
    if (pw !== pw2) return setError('The two passwords are different.');
    setBusy(true);
    try {
      await vault.create(pw);
      await navigator.storage?.persist?.().catch(() => false); // ask the browser not to evict the vault
      onReady();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <PasswordInput label="Master password" value={pw} onChange={setPw} autoFocus autoComplete="new-password" />
      <StrengthMeter password={pw} />
      <PasswordInput label="Type it again" value={pw2} onChange={setPw2} autoComplete="new-password" />
      <label className="check">
        <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
        <span>
          I understand that <b>nobody can recover this password</b>, not even the app's maker. If I forget it, the vault is lost. I'll keep a backup.
        </span>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={!understood || busy}>
        {busy ? 'Creating…' : 'Create vault'}
      </button>
    </form>
  );
}

function Restore({ vault, onReady }: { vault: Vault; onReady: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError('Choose a backup file first.');
    setBusy(true);
    setError('');
    try {
      const backup = JSON.parse(await file.text()) as BackupFile;
      await vault.restoreBackup(backup, pw);
      onReady();
    } catch (err) {
      setError(err instanceof WrongPasswordError ? 'Wrong master password for this backup.' : err instanceof SyntaxError ? 'This is not a Lockbox backup file.' : (err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <label className="field">
        <span>Backup file (.lockbox)</span>
        <input type="file" accept=".lockbox,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <PasswordInput label="The master password of that backup" value={pw} onChange={setPw} autoComplete="current-password" />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy || !pw}>
        {busy ? 'Restoring…' : 'Restore'}
      </button>
    </form>
  );
}
