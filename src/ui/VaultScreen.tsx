// The unlocked vault: search, filters, the list, and the detail/editor panel.
import { useMemo, useState } from 'react';
import { blankEntry, domainOf, type Entry, type EntryKind, searchText } from '../core/entries';
import { reusedPasswords, type Vault } from '../core/vault';
import type { Settings } from '../settings';
import { Dialog, useToast } from './common';
import { EntryEditor } from './EntryEditor';
import { EntryView } from './EntryView';
import { GeneratorDialog } from './Generator';
import { SecurityDialog } from './Security';
import { SettingsDialog } from './Settings';

type Filter = 'all' | EntryKind | 'favorite';
type Panel = { mode: 'view'; id: string } | { mode: 'edit'; entry: Entry; isNew: boolean } | null;

export function VaultScreen({ vault, settings, onSettings, onLock, onErased }: {
  vault: Vault;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onLock: () => void;
  onErased: () => void;
}) {
  const toast = useToast();
  const [version, setVersion] = useState(0); // bump to re-read the vault after changes
  const refresh = () => setVersion((v) => v + 1);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [panel, setPanel] = useState<Panel>(null);
  const [dialog, setDialog] = useState<'generator' | 'security' | 'settings' | 'new' | null>(null);

  const all = useMemo(() => vault.list(), [vault, version]);
  const reusedIds = useMemo(() => new Set([...reusedPasswords(all).values()].flat()), [all]);
  const shown = all.filter((e) => {
    if (filter === 'favorite' && !e.favorite) return false;
    if (filter !== 'all' && filter !== 'favorite' && e.kind !== filter) return false;
    return !query.trim() || searchText(e).includes(query.trim().toLowerCase());
  });
  const current = panel?.mode === 'view' ? all.find((e) => e.id === panel.id) : undefined;
  const lastBackup = localStorage.getItem('lockbox:lastBackup');
  const needsBackup = all.length > 0 && (!lastBackup || Date.now() - Date.parse(lastBackup) > 30 * 86_400_000);

  return (
    <div className={`vault ${panel ? 'has-panel' : ''}`}>
      <header className="topbar">
        <span className="brand">🔐 Lockbox</span>
        <input type="search" className="search" placeholder="Search" aria-label="Search the vault" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="icon-btn" aria-label="Password generator" title="Generator" onClick={() => setDialog('generator')}>
          🎲
        </button>
        <button className="icon-btn" aria-label="Security check" title="Security" onClick={() => setDialog('security')}>
          🛡
        </button>
        <button className="icon-btn" aria-label="Settings" title="Settings" onClick={() => setDialog('settings')}>
          ⚙
        </button>
        <button className="icon-btn" aria-label="Lock now" title="Lock" onClick={onLock}>
          🔒
        </button>
      </header>

      <section className="list-pane">
        {needsBackup && (
          <button className="banner" onClick={() => setDialog('settings')}>
            💾 {lastBackup ? 'Your last backup is over a month old.' : 'You have no backup yet.'} Save one in Settings.
          </button>
        )}
        <div className="chips" role="group" aria-label="Filter">
          {(
            [
              ['all', 'All'],
              ['login', 'Logins'],
              ['note', 'Notes'],
              ['file', 'Files'],
              ['favorite', '★'],
            ] as const
          ).map(([f, label]) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {label}
            </button>
          ))}
        </div>
        {all.length === 0 ? (
          <div className="empty">
            <p>Your vault is empty.</p>
            <p className="muted small">Add your first login with the + button, or import from your browser in Settings.</p>
          </div>
        ) : shown.length === 0 ? (
          <p className="empty muted">Nothing matches.</p>
        ) : (
          <ul className="entries" aria-label="Entries">
            {shown.map((e) => (
              <li key={e.id}>
                <button className={`entry ${panel?.mode === 'view' && panel.id === e.id ? 'active' : ''}`} onClick={() => setPanel({ mode: 'view', id: e.id })}>
                  <span className="avatar" aria-hidden>
                    {e.kind === 'note' ? '📝' : e.kind === 'file' ? '📎' : (e.title[0] ?? domainOf(e.url)[0] ?? '?').toUpperCase()}
                  </span>
                  <span className="entry-text">
                    <b>
                      {e.favorite && '★ '}
                      {e.title || '(untitled)'}
                    </b>
                    <small>{e.kind === 'login' ? e.username || domainOf(e.url) : e.kind === 'file' ? e.fileName : 'Secure note'}</small>
                  </span>
                  {e.kind === 'login' && ((e.breach?.count ?? 0) > 0 || reusedIds.has(e.id)) && (
                    <span className="flag" title="Security warning" aria-label="Security warning">
                      ⚠
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button className="fab" aria-label="Add" onClick={() => setDialog('new')}>
          +
        </button>
      </section>

      <section className="detail-pane">
        {panel?.mode === 'edit' ? (
          <EntryEditor
            key={panel.entry.id}
            initial={panel.entry}
            isNew={panel.isNew}
            clipboardSeconds={settings.clipboardSeconds}
            onCancel={() => setPanel(panel.isNew ? null : { mode: 'view', id: panel.entry.id })}
            onSave={async (e) => {
              const saved = await vault.save(e);
              refresh();
              setPanel({ mode: 'view', id: saved.id });
              toast('Saved');
            }}
            onDelete={async () => {
              await vault.remove(panel.entry.id);
              refresh();
              setPanel(null);
              toast('Deleted');
            }}
          />
        ) : current ? (
          <EntryView
            key={current.id}
            entry={current}
            reused={reusedIds.has(current.id)}
            clipboardSeconds={settings.clipboardSeconds}
            onEdit={() => setPanel({ mode: 'edit', entry: current, isNew: false })}
            onBack={() => setPanel(null)}
          />
        ) : (
          <div className="placeholder muted">Select an entry</div>
        )}
      </section>

      {dialog === 'new' && (
        <Dialog title="Add to the vault" onClose={() => setDialog(null)}>
          <div className="choices" role="menu" aria-label="Add">
            {(
              [
                ['login', '🔑 Login', 'Website or app password, with 2FA'],
                ['note', '📝 Secure note', 'Recovery codes, PINs, Wi-Fi, keys'],
                ['file', '📎 File', 'ID card scan, documents (up to 5 MB)'],
              ] as const
            ).map(([kind, label, hint]) => (
              <button
                key={kind}
                role="menuitem"
                onClick={() => {
                  setDialog(null);
                  setPanel({ mode: 'edit', entry: blankEntry(kind), isNew: true });
                }}
              >
                <b>{label}</b>
                <small>{hint}</small>
              </button>
            ))}
          </div>
          <button className="secondary" onClick={() => setDialog(null)}>
            Cancel
          </button>
        </Dialog>
      )}
      {dialog === 'generator' && <GeneratorDialog onClose={() => setDialog(null)} clipboardSeconds={settings.clipboardSeconds} />}
      {dialog === 'security' && (
        <SecurityDialog
          vault={vault}
          onClose={() => setDialog(null)}
          onChanged={refresh}
          onOpen={(id) => {
            setDialog(null);
            setPanel({ mode: 'view', id });
          }}
        />
      )}
      {dialog === 'settings' && (
        <SettingsDialog vault={vault} settings={settings} onSettings={onSettings} onClose={() => setDialog(null)} onChanged={refresh} onErased={onErased} />
      )}
    </div>
  );
}
