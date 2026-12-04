// Read-only view of one entry, with copy buttons. Secrets stay hidden until you tap "show".
import { useState } from 'react';
import { fromB64 } from '../core/bytes';
import { domainOf, type Entry } from '../core/entries';
import { estimateStrength } from '../core/generator';
import { CopyButton, downloadBlob } from './common';
import { TotpCode } from './Totp';

export function EntryView({ entry, clipboardSeconds, reused, onEdit, onBack }: { entry: Entry; clipboardSeconds: number; reused: boolean; onEdit: () => void; onBack: () => void }) {
  const [shown, setShown] = useState(false);
  return (
    <article className="detail" aria-label={entry.title}>
      <header className="detail-head">
        <button className="icon-btn back" aria-label="Back to list" onClick={onBack}>
          ←
        </button>
        <h2>
          {entry.favorite && <span aria-label="Favourite">★ </span>}
          {entry.title || '(untitled)'}
        </h2>
        <button className="secondary" onClick={onEdit}>
          Edit
        </button>
      </header>

      {entry.kind === 'login' && (
        <dl className="props">
          <Row label="Username">
            <span className="mono">{entry.username || '—'}</span>
            <CopyButton value={entry.username} label="Username" seconds={clipboardSeconds} secret={false} />
          </Row>
          <Row label="Password">
            <span className="mono" data-testid="password-value">
              {entry.password ? (shown ? entry.password : '••••••••••••') : '—'}
            </span>
            <button className="icon-btn" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown((s) => !s)}>
              {shown ? '🙈' : '👁'}
            </button>
            <CopyButton value={entry.password} label="Password" seconds={clipboardSeconds} />
          </Row>
          {entry.password && <PasswordWarnings entry={entry} reused={reused} />}
          {entry.totp && (
            <Row label="2FA code">
              <TotpCode secret={entry.totp} clipboardSeconds={clipboardSeconds} />
            </Row>
          )}
          {entry.url && (
            <Row label="Website">
              <a href={/^https?:\/\//i.test(entry.url) ? entry.url : `https://${entry.url}`} target="_blank" rel="noopener noreferrer">
                {domainOf(entry.url) || entry.url}
              </a>
            </Row>
          )}
          {entry.notes && (
            <Row label="Notes">
              <p className="pre">{entry.notes}</p>
            </Row>
          )}
        </dl>
      )}

      {entry.kind === 'note' && (
        <div className="note-body">
          {shown ? <p className="pre">{entry.body || '(empty)'}</p> : <button className="secondary" onClick={() => setShown(true)}>Show note</button>}
          <CopyButton value={entry.body} label="Note" seconds={clipboardSeconds} />
        </div>
      )}

      {entry.kind === 'file' && (
        <dl className="props">
          <Row label="File">
            <span>
              {entry.fileName} · {formatBytes(entry.size)}
            </span>
            <button className="secondary" onClick={() => downloadBlob(new Blob([fromB64(entry.data)], { type: entry.mime || 'application/octet-stream' }), entry.fileName)}>
              Save a copy
            </button>
          </Row>
          {entry.notes && (
            <Row label="Notes">
              <p className="pre">{entry.notes}</p>
            </Row>
          )}
        </dl>
      )}

      {entry.tags.length > 0 && (
        <p className="tags">
          {entry.tags.map((t) => (
            <span key={t} className="tag">
              #{t}
            </span>
          ))}
        </p>
      )}
      <p className="muted small">Last changed {new Date(entry.updatedAt).toLocaleString()}</p>
    </article>
  );
}

function PasswordWarnings({ entry, reused }: { entry: Extract<Entry, { kind: 'login' }>; reused: boolean }) {
  const strength = estimateStrength(entry.password);
  const warnings: string[] = [];
  if (entry.breach && entry.breach.count > 0) warnings.push(`Found in ${entry.breach.count.toLocaleString()} data breaches: change it`);
  if (reused) warnings.push('Used for other logins too');
  if (['very weak', 'weak'].includes(strength.label)) warnings.push(`Password is ${strength.label}`);
  if (!warnings.length) return null;
  return (
    <div className="warning" role="note">
      {warnings.map((w) => (
        <div key={w}>⚠ {w}</div>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="prop">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
