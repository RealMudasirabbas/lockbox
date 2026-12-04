// Security report: weak, reused and breached passwords, with an optional online breach check.
import { useState } from 'react';
import { pwnedCount } from '../core/breach';
import type { Entry, LoginEntry } from '../core/entries';
import { estimateStrength } from '../core/generator';
import { reusedPasswords, type Vault } from '../core/vault';
import { Dialog } from './common';

export function SecurityDialog({ vault, onClose, onOpen, onChanged }: { vault: Vault; onClose: () => void; onOpen: (id: string) => void; onChanged: () => void }) {
  const logins = vault.list().filter((e): e is LoginEntry => e.kind === 'login' && !!e.password);
  const weak = logins.filter((e) => ['very weak', 'weak'].includes(estimateStrength(e.password).label));
  const reusedIds = new Set([...reusedPasswords(logins).values()].flat());
  const reused = logins.filter((e) => reusedIds.has(e.id));
  const breached = logins.filter((e) => (e.breach?.count ?? 0) > 0);
  const unchecked = logins.filter((e) => !e.breach);
  const [progress, setProgress] = useState<string>('');
  const [running, setRunning] = useState(false);

  async function checkAll() {
    setRunning(true);
    let done = 0;
    let failed = 0;
    for (const e of logins) {
      setProgress(`Checking ${++done} of ${logins.length}…`);
      try {
        const count = await pwnedCount(e.password);
        await vault.save({ ...e, breach: { count, checkedAt: new Date().toISOString() } });
      } catch {
        failed++;
      }
    }
    setRunning(false);
    setProgress(failed ? `Done, but ${failed} could not be checked (are you online?).` : 'Done.');
    onChanged();
  }

  return (
    <Dialog title="Security check" onClose={onClose}>
      <div className="score-grid">
        <Score n={breached.length} label="breached" bad />
        <Score n={reused.length} label="reused" bad />
        <Score n={weak.length} label="weak" bad />
        <Score n={logins.length} label="logins" />
      </div>

      <section className="stack">
        <h3>Check for data breaches</h3>
        <p className="muted small">
          Uses the free <i>Have I Been Pwned</i> service. Only the first 5 characters of each password's SHA-1 hash are sent, never the password, and the
          match is done on this device. {unchecked.length > 0 && `${unchecked.length} passwords not checked yet.`}
        </p>
        <button className="primary" onClick={checkAll} disabled={running || logins.length === 0}>
          {running ? 'Checking…' : 'Check all passwords'}
        </button>
        {progress && <p role="status">{progress}</p>}
      </section>

      <Group title="Found in data breaches: change these first" list={breached} onOpen={onOpen} />
      <Group title="Reused passwords" list={reused} onOpen={onOpen} />
      <Group title="Weak passwords" list={weak} onOpen={onOpen} />
      {!breached.length && !reused.length && !weak.length && <p className="ok">✔ No problems found.</p>}
    </Dialog>
  );
}

function Score({ n, label, bad = false }: { n: number; label: string; bad?: boolean }) {
  return (
    <div className={`score ${bad && n ? 'bad' : ''}`}>
      <b>{n}</b>
      <span>{label}</span>
    </div>
  );
}

function Group({ title, list, onOpen }: { title: string; list: Entry[]; onOpen: (id: string) => void }) {
  if (!list.length) return null;
  return (
    <section>
      <h3>{title}</h3>
      <ul className="plain-list">
        {list.map((e) => (
          <li key={e.id}>
            <button className="link" onClick={() => onOpen(e.id)}>
              {e.title}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
