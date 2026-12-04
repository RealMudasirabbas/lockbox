// The lock screen. After repeated wrong passwords it makes you wait a little longer each time.
import { useEffect, useState } from 'react';
import { WrongPasswordError } from '../core/crypto';
import type { Vault } from '../core/vault';
import { Dialog, PasswordInput } from './common';

const FAILS_KEY = 'lockbox:fails';

export function Unlock({ vault, onUnlocked, onErased }: { vault: Vault; onUnlocked: () => void; onErased: () => void }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fails, setFails] = useState(() => Number(sessionStorage.getItem(FAILS_KEY) ?? 0));
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [erasing, setErasing] = useState(false);

  useEffect(() => {
    if (waitUntil <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [waitUntil]);
  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pw || wait) return;
    setBusy(true);
    setError('');
    try {
      await vault.unlock(pw);
      sessionStorage.removeItem(FAILS_KEY);
      setPw('');
      onUnlocked();
    } catch (err) {
      setBusy(false);
      if (!(err instanceof WrongPasswordError)) return setError((err as Error).message);
      const n = fails + 1;
      setFails(n);
      sessionStorage.setItem(FAILS_KEY, String(n));
      setError('Wrong master password.');
      if (n >= 3) {
        const until = Date.now() + Math.min(2 ** (n - 3) * 5, 300) * 1000; // 5 s, 10 s, 20 s … up to 5 min
        setWaitUntil(until);
        setNow(Date.now());
      }
    }
  }

  return (
    <main className="center-screen">
      <form className="card narrow stack" onSubmit={submit}>
        <div className="logo" aria-hidden>
          🔒
        </div>
        <h1>Lockbox is locked</h1>
        <PasswordInput label="Master password" value={pw} onChange={setPw} autoFocus autoComplete="current-password" />
        {error && (
          <p className="error" role="alert">
            {error}
            {wait > 0 && ` Try again in ${wait} s.`}
          </p>
        )}
        <button className="primary" disabled={busy || !pw || wait > 0}>
          {busy ? 'Unlocking…' : 'Unlock'}
        </button>
        <button type="button" className="link danger" onClick={() => setErasing(true)}>
          Forgot it? Erase this vault…
        </button>
      </form>
      {erasing && <EraseDialog vault={vault} onClose={() => setErasing(false)} onErased={onErased} />}
    </main>
  );
}

export function EraseDialog({ vault, onClose, onErased }: { vault: Vault; onClose: () => void; onErased: () => void }) {
  const [typed, setTyped] = useState('');
  return (
    <Dialog title="Erase the vault?" onClose={onClose}>
      <p>
        This deletes <b>every password and secret</b> on this device. There is no undo. If you have a backup file, you can restore it afterwards with its master password.
      </p>
      <label className="field">
        <span>Type ERASE to confirm</span>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      </label>
      <button
        className="danger-btn"
        disabled={typed !== 'ERASE'}
        onClick={async () => {
          await vault.erase();
          sessionStorage.removeItem(FAILS_KEY);
          onErased();
        }}
      >
        Erase everything
      </button>
    </Dialog>
  );
}
