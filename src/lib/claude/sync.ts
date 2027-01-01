import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

import { applyEdit, type Edit } from '@/lib/claude/apply';
import { DEFAULT_AREAS, type Area } from '@/lib/claude/areas';
import { buildAreas } from '@/lib/claude/snapshot';

/**
 * The app's side of the Claude relay (relay/). While the app is open it sends a copy of the areas the person
 * shares and applies the edits Claude left. Nothing is sent unless the person connects Claude in Settings.
 */
const KEEP_APPLIED = 300;
const TIMEOUT_MS = 20_000;

export type Connection = { url: string; deviceKey: string; claudeUrl: string; areas: Area[] };
/** An edit that was handled, kept to report it and to show it in Settings. */
export type AppliedEdit = { id: string; summary: string; ok: boolean; message: string; at: string; reported?: boolean };

const connectionKey = (userId: string) => `jibi.claude.${userId}`;
const appliedKey = (userId: string) => `jibi.claude.applied.${userId}`;

export async function readConnection(userId: string): Promise<Connection | null> {
  const raw = await AsyncStorage.getItem(connectionKey(userId)).catch(() => null);
  return raw ? { areas: DEFAULT_AREAS, ...(JSON.parse(raw) as Connection) } : null;
}

export async function readApplied(userId: string): Promise<AppliedEdit[]> {
  const raw = await AsyncStorage.getItem(appliedKey(userId)).catch(() => null);
  return raw ? (JSON.parse(raw) as AppliedEdit[]) : [];
}

const saveApplied = (userId: string, list: AppliedEdit[]) => AsyncStorage.setItem(appliedKey(userId), JSON.stringify(list.slice(0, KEEP_APPLIED)));

/** "jibi-relay.me.workers.dev/" → "https://jibi-relay.me.workers.dev"; null if it isn't a usable address. */
export function normalizeRelayUrl(text: string): string | null {
  const typed = text.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
    const local = url.hostname === 'localhost';
    if (url.protocol !== 'https:' && !local) return null;
    return local || url.hostname.includes('.') ? url.origin : null;
  } catch {
    return null;
  }
}

/** Makes new keys for a relay. Claude's key is derived one way, so its address can't be used to pose as the app. */
export async function createConnection(url: string): Promise<Connection> {
  const deviceKey = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const claudeKey = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `claude:${deviceKey}`);
  return { url, deviceKey, claudeUrl: `${url}/mcp/${claudeKey}`, areas: DEFAULT_AREAS };
}

export const saveConnection = (userId: string, c: Connection) => AsyncStorage.setItem(connectionKey(userId), JSON.stringify(c));
export const forgetConnection = (userId: string) => AsyncStorage.multiRemove([connectionKey(userId), appliedKey(userId)]);

async function call(c: Connection, method: 'POST' | 'DELETE', body?: string) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${c.url}/app`, {
      method,
      headers: { Authorization: `Bearer ${c.deviceKey}`, 'Content-Type': 'application/json' },
      body,
      signal: abort.signal,
    });
    if (!res.ok) throw new Error(`The relay answered ${res.status}.`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Proves a relay answers at this address, without sending any data. */
export const checkRelay = async (c: Connection) => {
  const reply = await call(c, 'POST', '{}');
  if (!Array.isArray(reply?.edits)) throw new Error('Not a relay');
};

/** Erases everything the relay holds for this connection. */
export const eraseRemote = (c: Connection) => call(c, 'DELETE');

/** What the relay is known to hold, so unchanged areas aren't sent again. */
export type Sent = Map<Area, string>;

/**
 * One visit to the relay: sends the areas that changed (when `changed`) and the results of the edits applied since
 * the last visit, then applies the edits waiting. Returns true when it applied any: the caller reloads the app's
 * data and syncs again, which sends the results together with the updated data.
 */
export async function syncOnce(userId: string, c: Connection, sent: Sent, changed: boolean, isCurrent: () => boolean): Promise<boolean> {
  const before = await readApplied(userId);
  const unreported = before.filter((a) => !a.reported);

  const areas = changed || unreported.length || sent.size < c.areas.length ? await buildAreas(c.areas) : new Map<Area, string>();
  for (const [area, json] of areas) if (sent.get(area) === json) areas.delete(area);
  if (!isCurrent()) return false;

  const head = JSON.stringify({
    v: 2,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    shared: c.areas,
    results: unreported.map(({ id, ok, message }) => ({ id, ok, message })),
  });
  // The areas are already JSON text: put them in as they are.
  const body = `${head.slice(0, -1)},"areas":{${[...areas].map(([a, json]) => `"${a}":${json}`).join(',')}}}`;
  const reply = (await call(c, 'POST', body)) as { edits: Edit[]; missing?: Area[] };
  if (!isCurrent()) return false;

  for (const [area, json] of areas) sent.set(area, json);
  // Areas the relay doesn't have after all go out again next time (an older relay doesn't say: assume none arrived).
  for (const area of reply.missing ?? c.areas) sent.delete(area);

  let applied = before.map((a) => (unreported.includes(a) ? { ...a, reported: true } : a));
  if (unreported.length) await saveApplied(userId, applied);

  const waiting = reply.edits.filter((e) => !applied.some((a) => a.id === e.id));
  for (const edit of waiting) {
    if (!isCurrent()) return false;
    let ok = true;
    let message = 'Done.';
    try {
      await applyEdit(edit, c.areas);
    } catch (e) {
      ok = false;
      message = e instanceof Error ? e.message : String(e);
    }
    applied = [{ id: edit.id, summary: edit.summary, ok, message, at: new Date().toISOString() }, ...applied];
    await saveApplied(userId, applied);
  }
  return waiting.length > 0;
}
