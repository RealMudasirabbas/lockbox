// The app's state machine: loading → (setup | locked) → unlocked, plus auto-lock.
import { useCallback, useEffect, useRef, useState } from 'react';
import { openVaultStore } from './core/store';
import { Vault } from './core/vault';
import { loadSettings, type Settings, saveSettings } from './settings';
import { ToastProvider } from './ui/common';
import { Setup } from './ui/Setup';
import { Unlock } from './ui/Unlock';
import { VaultScreen } from './ui/VaultScreen';

type Screen = 'loading' | 'setup' | 'locked' | 'unlocked' | 'error';

export default function App() {
  const [vault, setVault] = useState<Vault | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [error, setError] = useState('');
  const [settings, setSettings] = useState<Settings>(loadSettings);

  useEffect(() => {
    openVaultStore()
      .then(async (store) => {
        const v = new Vault(store);
        setVault(v);
        setScreen((await v.exists()) ? 'locked' : 'setup');
      })
      .catch((e: Error) => {
        setError(`This browser can't store the vault (${e.message}). Private/incognito windows don't keep data.`);
        setScreen('error');
      });
  }, []);

  const lock = useCallback(() => {
    vault?.lock();
    setScreen((s) => (s === 'unlocked' ? 'locked' : s));
  }, [vault]);

  useAutoLock(screen === 'unlocked', settings.autoLockMinutes, lock);

  if (screen === 'loading' || !vault) {
    return <main className="center-screen">{screen === 'error' ? <p className="error">{error}</p> : <p className="muted">Opening…</p>}</main>;
  }
  return (
    <ToastProvider>
      {screen === 'setup' && <Setup vault={vault} onReady={() => setScreen('unlocked')} />}
      {screen === 'locked' && <Unlock vault={vault} onUnlocked={() => setScreen('unlocked')} onErased={() => setScreen('setup')} />}
      {screen === 'unlocked' && (
        <VaultScreen
          vault={vault}
          settings={settings}
          onSettings={(s) => {
            setSettings(s);
            saveSettings(s);
          }}
          onLock={lock}
          onErased={() => setScreen('setup')}
        />
      )}
    </ToastProvider>
  );
}

/**
 * Lock after `minutes` without any activity, and also when the app has been in the background that long
 * (timers are paused in background tabs on phones, so we compare clock times when it comes back).
 */
function useAutoLock(active: boolean, minutes: number, lock: () => void) {
  const last = useRef(Date.now());
  useEffect(() => {
    if (!active) return;
    last.current = Date.now();
    const limit = minutes * 60_000;
    const touch = () => (last.current = Date.now());
    const check = () => {
      if (Date.now() - last.current >= limit) lock();
    };
    const onVisible = () => (document.visibilityState === 'visible' ? check() : undefined);
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(check, 5_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [active, minutes, lock]);
}
