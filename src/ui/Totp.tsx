// A live 2FA code with a countdown, like an authenticator app.
import { useEffect, useMemo, useState } from 'react';
import { parseTotp, secondsLeft, totpAt } from '../core/totp';
import { CopyButton } from './common';

export function TotpCode({ secret, clipboardSeconds }: { secret: string; clipboardSeconds: number }) {
  const cfg = useMemo(() => {
    try {
      return parseTotp(secret);
    } catch {
      return null;
    }
  }, [secret]);
  const [now, setNow] = useState(Date.now());
  const [code, setCode] = useState('');

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const period = cfg ? Math.floor(now / 1000 / cfg.period) : 0;
  useEffect(() => {
    if (cfg) totpAt(cfg, now).then(setCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute only when the period changes
  }, [cfg, period]);

  if (!cfg) return <span className="error">Invalid 2FA secret</span>;
  const left = secondsLeft(cfg, now);
  const half = Math.ceil(code.length / 2);
  return (
    <span className="totp">
      <span className="mono code" aria-label="2FA code">
        {code.slice(0, half)} {code.slice(half)}
      </span>
      <span className={`countdown ${left <= 5 ? 'low' : ''}`} aria-label={`${left} seconds left`}>
        {left}s
      </span>
      <CopyButton value={code} label="2FA code" seconds={clipboardSeconds} />
    </span>
  );
}
