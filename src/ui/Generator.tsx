// The password generator, as a dialog. "Use" hands the password to the entry being edited.
import { useState } from 'react';
import { DEFAULT_GENERATOR, generatePassword, type GeneratorOptions } from '../core/generator';
import { CopyButton, Dialog, StrengthMeter } from './common';

const KEY = 'lockbox:generator';

export function GeneratorDialog({ onClose, onUse, clipboardSeconds }: { onClose: () => void; onUse?: (pw: string) => void; clipboardSeconds: number }) {
  const [opts, setOpts] = useState<GeneratorOptions>(() => {
    try {
      return { ...DEFAULT_GENERATOR, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      return DEFAULT_GENERATOR;
    }
  });
  const [pw, setPw] = useState(() => safeGenerate(opts));

  function update(patch: Partial<GeneratorOptions>) {
    const next = { ...opts, ...patch };
    if (!next.lower && !next.upper && !next.digits && !next.symbols) return; // keep at least one type
    setOpts(next);
    setPw(safeGenerate(next));
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }

  return (
    <Dialog title="Password generator" onClose={onClose}>
      <div className="generated">
        <output className="mono" aria-label="Generated password">
          {pw}
        </output>
        <CopyButton value={pw} label="Password" seconds={clipboardSeconds} />
        <button type="button" className="icon-btn" aria-label="New password" onClick={() => setPw(safeGenerate(opts))}>
          ↻
        </button>
      </div>
      <StrengthMeter password={pw} />
      <label className="field">
        <span>Length: {opts.length}</span>
        <input type="range" min={8} max={64} value={opts.length} onChange={(e) => update({ length: Number(e.target.value) })} />
      </label>
      <div className="checks">
        {(
          [
            ['lower', 'a–z'],
            ['upper', 'A–Z'],
            ['digits', '0–9'],
            ['symbols', '!@#…'],
            ['avoidAmbiguous', 'No look-alikes (l 1 I O 0)'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="check">
            <input type="checkbox" checked={opts[k]} onChange={(e) => update({ [k]: e.target.checked })} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {onUse && (
        <button
          className="primary"
          onClick={() => {
            onUse(pw);
            onClose();
          }}
        >
          Use this password
        </button>
      )}
    </Dialog>
  );
}

function safeGenerate(o: GeneratorOptions): string {
  try {
    return generatePassword(o);
  } catch {
    return generatePassword(DEFAULT_GENERATOR);
  }
}
