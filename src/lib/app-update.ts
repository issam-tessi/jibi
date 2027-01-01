import { Platform } from 'react-native';

/** The build's main script: its name carries a hash of its contents, so a new version has a new name. */
const ENTRY = /\/_expo\/static\/js\/web\/entry-[\w-]+\.js/;
const TIMEOUT_MS = 5000;

const listeners = new Set<() => void>();
/** Tells `fn` when a newer version has been found online. */
export function onUpdateReady(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
/** Web: looks for a newer version and announces it. */
export async function lookForUpdate() {
  if (await updateAvailable()) listeners.forEach((fn) => fn());
}

/** Web: is a newer version of the app online than the one running? False when offline or unsure. */
async function updateAvailable(): Promise<boolean> {
  if (Platform.OS !== 'web') return false;
  const running = [...document.scripts].map((s) => s.src.match(ENTRY)?.[0]).find(Boolean);
  if (!running) return false;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch('/index.html', { cache: 'no-store', signal: abort.signal });
    const online = res.ok ? (await res.text()).match(ENTRY)?.[0] : undefined;
    return !!online && online !== running;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Web: loads the app again from the server, on the same screen. */
export function reloadApp() {
  if (Platform.OS === 'web') window.location.reload();
}
