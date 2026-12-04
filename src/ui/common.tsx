// Small shared UI pieces: toasts, copying secrets, password fields, the strength meter, dialogs.
import { createContext, type ReactNode, use, useCallback, useEffect, useId, useRef, useState } from 'react';
import { estimateStrength } from '../core/generator';

// ---------- toasts ----------
type Toast = { id: number; text: string };
const ToastContext = createContext<(text: string) => void>(() => {});
export const useToast = () => use(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3000);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

// ---------- copying secrets ----------
let clearTimer: ReturnType<typeof setTimeout> | undefined;

/** Copies text and wipes the clipboard after `seconds`, unless something else was copied meanwhile. */
export async function copySecret(text: string, seconds: number): Promise<void> {
  await navigator.clipboard.writeText(text);
  clearTimeout(clearTimer);
  clearTimer = setTimeout(async () => {
    try {
      if ((await navigator.clipboard.readText()) !== text) return; // the user copied something else
    } catch {
      /* reading the clipboard isn't allowed here: clear it anyway */
    }
    await navigator.clipboard.writeText('').catch(() => {});
  }, seconds * 1000);
}

export function CopyButton({ value, label, seconds, secret = true }: { value: string; label: string; seconds: number; secret?: boolean }) {
  const toast = useToast();
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      disabled={!value}
      onClick={async () => {
        try {
          if (secret) await copySecret(value, seconds);
          else await navigator.clipboard.writeText(value);
          toast(secret ? `${label} copied: clears in ${seconds} s` : `${label} copied`);
        } catch {
          toast('Copying is blocked in this browser');
        }
      }}
    >
      ⧉
    </button>
  );
}

// ---------- password input with show/hide ----------
export function PasswordInput(props: {
  id?: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  autoComplete?: string;
  extra?: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  const autoId = useId();
  const id = props.id ?? autoId;
  // The <label> covers only the text, so the field's accessible name is exactly the label
  // (not "Password 👁 🎲" from the buttons beside it).
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <div className="input-row">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          autoFocus={props.autoFocus}
          autoComplete={props.autoComplete ?? 'off'}
          spellCheck={false}
          autoCapitalize="off"
          className="mono"
        />
        <button type="button" className="icon-btn" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown((s) => !s)}>
          {shown ? '🙈' : '👁'}
        </button>
        {props.extra}
      </div>
    </div>
  );
}

// ---------- strength meter ----------
export function StrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const s = estimateStrength(password);
  const level = ['very weak', 'weak', 'fair', 'strong', 'very strong'].indexOf(s.label);
  return (
    <div className="strength" data-level={level}>
      <div className="bar">
        <i style={{ width: `${((level + 1) / 5) * 100}%` }} />
      </div>
      <small>
        {s.label} · about {s.bits} bits{s.hints.length ? ` · ${s.hints[0]}` : ''}
      </small>
    </div>
  );
}

// ---------- dialog ----------
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    // No d.close() on clean-up: calling it fires the "close" event, which would tell the parent the
    // user dismissed the dialog. React (StrictMode, in development) runs this effect twice, so the
    // dialog closed itself immediately. When the parent really removes the dialog, the browser takes
    // it off the screen anyway.
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      onClose={onClose}
      aria-label={title}
      // a click on the dimmed area around the box (which is the <dialog> element itself) closes it
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

/** Save a Blob as a download. */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const today = () => new Date().toISOString().slice(0, 10);
