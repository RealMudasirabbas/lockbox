// Create or edit an entry. One form, fields depending on the kind.
import { useCallback, useEffect, useState } from 'react';
import { toB64 } from '../core/bytes';
import { type Entry, MAX_FILE_BYTES } from '../core/entries';
import { parseTotp } from '../core/totp';
import { PasswordInput, StrengthMeter } from './common';
import { formatBytes } from './EntryView';
import { GeneratorDialog } from './Generator';

export function EntryEditor({ initial, isNew, clipboardSeconds, onSave, onCancel, onDelete }: {
  initial: Entry;
  isNew: boolean;
  clipboardSeconds: number;
  onSave: (e: Entry) => Promise<void>;
  onCancel: () => void;
  onDelete: () => Promise<void>;
}) {
  const [e, setE] = useState<Entry>(initial);
  const [tags, setTags] = useState(initial.tags.join(', '));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [generator, setGenerator] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<Entry>) => setE((cur) => ({ ...cur, ...patch }) as Entry);
  const dirty = JSON.stringify(e) !== JSON.stringify(initial) || tags !== initial.tags.join(', ');

  /** Leave the form; if something was typed, ask first so a mis-tap doesn't lose it. */
  const cancel = useCallback(() => {
    if (dirty && !window.confirm('Discard your changes?')) return;
    onCancel();
  }, [dirty, onCancel]);

  // Esc cancels too (unless a dialog such as the generator is open: Esc closes that first).
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !document.querySelector('dialog[open]')) cancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancel]);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!e.title.trim()) return setError('Give it a name.');
    if (e.kind === 'login' && e.totp.trim()) {
      try {
        parseTotp(e.totp);
      } catch (err) {
        return setError(`2FA secret: ${(err as Error).message}`);
      }
    }
    if (e.kind === 'file' && !e.data) return setError('Choose a file.');
    setBusy(true);
    try {
      const cleanTags = [...new Set(tags.split(',').map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))];
      const changedPassword = e.kind === 'login' && initial.kind === 'login' && e.password !== initial.password;
      await onSave({ ...e, title: e.title.trim(), tags: cleanTags, ...(changedPassword ? { breach: null } : {}) } as Entry);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setError(`That file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_FILE_BYTES)}.`);
    setError('');
    const data = toB64(new Uint8Array(await file.arrayBuffer()));
    set({ fileName: file.name, mime: file.type, size: file.size, data, title: e.title || file.name } as Partial<Entry>);
  }

  return (
    <form className="detail stack" onSubmit={submit} aria-label={isNew ? 'New entry' : 'Edit entry'}>
      {/* Pinned to the top while scrolling, on every screen size, so Cancel and Save are always reachable. */}
      <header className="detail-head sticky">
        <h2>{isNew ? `New ${e.kind === 'login' ? 'login' : e.kind === 'note' ? 'secure note' : 'file'}` : 'Edit'}</h2>
        <button type="button" className="secondary" onClick={cancel}>
          Cancel
        </button>
        <button className="primary" disabled={busy}>
          Save
        </button>
      </header>

      <label className="field">
        <span>Name</span>
        <input value={e.title} onChange={(x) => set({ title: x.target.value })} autoFocus={isNew} placeholder={e.kind === 'login' ? 'e.g. Gmail' : ''} />
      </label>

      {e.kind === 'login' && (
        <>
          <label className="field">
            <span>Username or email</span>
            <input value={e.username} onChange={(x) => set({ username: x.target.value })} autoComplete="off" autoCapitalize="off" spellCheck={false} />
          </label>
          <PasswordInput
            label="Password"
            value={e.password}
            onChange={(v) => set({ password: v })}
            extra={
              <button type="button" className="icon-btn" aria-label="Generate a password" title="Generate" onClick={() => setGenerator(true)}>
                🎲
              </button>
            }
          />
          <StrengthMeter password={e.password} />
          <label className="field">
            <span>Website</span>
            <input value={e.url} onChange={(x) => set({ url: x.target.value })} inputMode="url" autoCapitalize="off" placeholder="example.com" />
          </label>
          <label className="field">
            <span>2FA secret (optional)</span>
            <input
              value={e.totp}
              onChange={(x) => set({ totp: x.target.value })}
              placeholder="otpauth://… or the setup key, e.g. JBSW Y3DP EHPK 3PXP"
              autoCapitalize="off"
              spellCheck={false}
              className="mono"
            />
            <small className="muted">When a site shows a 2FA QR code, choose "can't scan?" to see the setup key, and paste it here.</small>
          </label>
          <label className="field">
            <span>Notes</span>
            <textarea rows={3} value={e.notes} onChange={(x) => set({ notes: x.target.value })} />
          </label>
        </>
      )}

      {e.kind === 'note' && (
        <label className="field">
          <span>Secret note</span>
          <textarea rows={10} value={e.body} onChange={(x) => set({ body: x.target.value })} placeholder="Recovery codes, bank PINs, Wi-Fi passwords…" />
        </label>
      )}

      {e.kind === 'file' && (
        <>
          <label className="field">
            <span>File (up to {formatBytes(MAX_FILE_BYTES)})</span>
            <input type="file" onChange={(x) => pickFile(x.target.files?.[0])} />
            {e.fileName && (
              <small className="muted">
                {e.fileName} · {formatBytes(e.size)}
              </small>
            )}
          </label>
          <label className="field">
            <span>Notes</span>
            <textarea rows={3} value={e.notes} onChange={(x) => set({ notes: x.target.value })} />
          </label>
        </>
      )}

      <label className="field">
        <span>Tags (comma separated)</span>
        <input value={tags} onChange={(x) => setTags(x.target.value)} placeholder="work, bank" />
      </label>
      <label className="check">
        <input type="checkbox" checked={e.favorite} onChange={(x) => set({ favorite: x.target.checked })} />
        <span>Favourite (shown first)</span>
      </label>

      {error && <p className="error" role="alert">{error}</p>}

      {!isNew &&
        (confirmDelete ? (
          <div className="warning">
            Delete “{initial.title}” for good?{' '}
            <button type="button" className="danger-btn" onClick={onDelete}>
              Yes, delete
            </button>{' '}
            <button type="button" className="secondary" onClick={() => setConfirmDelete(false)}>
              No
            </button>
          </div>
        ) : (
          <button type="button" className="link danger" onClick={() => setConfirmDelete(true)}>
            Delete this entry…
          </button>
        ))}

      {generator && <GeneratorDialog onClose={() => setGenerator(false)} onUse={(pw) => set({ password: pw })} clipboardSeconds={clipboardSeconds} />}
    </form>
  );
}
