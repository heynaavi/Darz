// The things that make Darz behave like an app on her phone: it installs to the home screen,
// opens without the browser bar, opens with no network, and keeps the screen awake at the scale.
import { useSyncExternalStore } from 'react';

let prompt: any = null;
let installed = false;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

export const isStandalone = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);

export function startApp() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; tell(); });
  window.addEventListener('appinstalled', () => { prompt = null; installed = true; tell(); });

  // Only the built app registers the worker; in development it would serve stale files.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* app still works online */ }); });
  }

  // Hands are busy with the child and the scale: do not let the screen sleep mid-visit.
  let lock: any = null;
  const wake = async () => {
    try {
      if (document.visibilityState !== 'visible' || lock) return;
      lock = await (navigator as any).wakeLock?.request('screen');
      lock?.addEventListener?.('release', () => { lock = null; });
    } catch { /* not allowed or not supported: nothing to do */ }
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pointerdown', wake, { once: true });
}

type InstallState = 'can' | 'done' | 'ios' | 'no';
const state = (): InstallState => {
  if (isStandalone() || installed) return 'done';
  if (prompt) return 'can';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  return 'no';
};

export function useInstall() {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, state, () => 'no' as InstallState);
  const install = async () => {
    if (!prompt) return;
    prompt.prompt();
    try { await prompt.userChoice; } catch { /* dismissed */ }
    prompt = null;
    tell();
  };
  return { state: s, install };
}
