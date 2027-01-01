import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

import { allBrands } from '@/lib/cigarettes';
import type { Tables } from '@/lib/database.types';
import { addDays, toISODate, today } from '@/lib/dates';
import { db } from '@/lib/db';
import { spreadOverDay } from '@/lib/smoke-times';

/**
 * The app's side of the Claude relay (relay/). While the app is open it sends a copy of the smoking log and
 * applies the edits Claude left. Nothing is sent unless the person connects Claude in Settings.
 */

/** Days of smokes Claude can see and change. */
const WINDOW_DAYS = 90;
const KEEP_APPLIED = 200;
const TIMEOUT_MS = 15_000;

export type Connection = { url: string; deviceKey: string; claudeUrl: string };
/** An edit that was handled, kept so it is never applied twice and can be shown in Settings. */
export type AppliedEdit = { id: string; summary: string; ok: boolean; message: string; at: string; reported?: boolean };

type Edit = { id: string; summary: string } & (
  | { kind: 'add'; date: string; time: string | null; count: number; brand: string; fromStash: boolean; packId: string | null; note: string | null }
  | { kind: 'update'; smokeId: string; at?: string; brand?: string; fromStash?: boolean; note?: string | null }
  | { kind: 'delete'; smokeIds: string[] }
);

export type PackLeftInfo = { id: string; brand: string; left: number; bought_on: string };

const connectionKey = (userId: string) => `jibi.claude.${userId}`;
const appliedKey = (userId: string) => `jibi.claude.applied.${userId}`;

export async function readConnection(userId: string): Promise<Connection | null> {
  const raw = await AsyncStorage.getItem(connectionKey(userId)).catch(() => null);
  return raw ? (JSON.parse(raw) as Connection) : null;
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
  return { url, deviceKey, claudeUrl: `${url}/mcp/${claudeKey}` };
}

export const saveConnection = (userId: string, c: Connection) => AsyncStorage.setItem(connectionKey(userId), JSON.stringify(c));
export const forgetConnection = (userId: string) => AsyncStorage.multiRemove([connectionKey(userId), appliedKey(userId)]);

async function call(c: Connection, method: 'POST' | 'DELETE', body?: unknown) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${c.url}/app`, {
      method,
      headers: { Authorization: `Bearer ${c.deviceKey}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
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
  const reply = await call(c, 'POST', {});
  if (!Array.isArray(reply?.edits)) throw new Error('Not a relay');
};

/** Erases everything the relay holds for this connection. */
export const eraseRemote = (c: Connection) => call(c, 'DELETE');

const two = (n: number) => String(n).padStart(2, '0');
function localMinute(iso: string) {
  const d = new Date(iso);
  return `${toISODate(d)}T${two(d.getHours())}:${two(d.getMinutes())}`;
}
function fromLocal(minute: string) {
  const [y, m, d, h, min] = minute.split(/[-T:]/).map(Number);
  return new Date(y, m - 1, d, h, min);
}

/** What Claude sees: smokes, brands and packs. No payments, prices or people. */
async function buildSnapshot(stock: Record<string, number>, packs: PackLeftInfo[]) {
  const since = addDays(today(), -WINDOW_DAYS);
  const { data, error } = await db
    .from('cig_smokes')
    .select('*')
    .is('given_item', null)
    .gte('smoked_at', fromLocal(`${since}T00:00`).toISOString())
    .order('smoked_at', { ascending: false });
  if (error) throw new Error(error.message);
  const brands = allBrands([...Object.keys(stock), ...data.map((s) => s.brand)]);
  const names = new Map(brands.map((b) => [b.id, b.name]));
  return {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    since,
    smokes: data.map((s) => ({
      id: s.id,
      at: localMinute(s.smoked_at),
      brand: s.brand,
      brand_name: names.get(s.brand),
      from_stash: s.from_stash,
      ...(s.pack_id && { pack_id: s.pack_id }),
      ...(s.note && { note: s.note }),
    })),
    brands: brands.map((b) => ({ id: b.id, name: b.name, left: stock[b.id] ?? 0 })),
    packs: packs.filter((p) => p.left > 0),
  };
}

async function stockOf(brand: string) {
  const { data, error } = await db.from('cig_stock').select('*').eq('brand', brand);
  if (error) throw new Error(error.message);
  return data[0]?.left_count ?? 0;
}

const must = async (op: PromiseLike<{ error: { message: string } | null }>) => {
  const { error } = await op;
  if (error) throw new Error(error.message);
};

/** Applies one edit by the same rules as the app's own screens. Throws with the reason when it can't. */
async function applyEdit(edit: Edit, packs: PackLeftInfo[]): Promise<string> {
  if (edit.kind === 'add') {
    // Fixed ids: if the app closed right after writing, the retry finds the rows instead of adding them again.
    const ids = Array.from({ length: edit.count }, (_, i) => `${edit.id}-${i}`);
    const { data: already } = await db.from('cig_smokes').select('id').eq('id', ids[0]);
    if (already?.length) return 'Logged.';

    if (edit.fromStash) {
      const left = await stockOf(edit.brand);
      if (left < edit.count) throw new Error(`Only ${Math.max(0, left)} left in the stash.`);
      if (edit.packId) {
        const pack = packs.find((p) => p.id === edit.packId);
        if (!pack || pack.left < edit.count) throw new Error(`Only ${pack?.left ?? 0} left in that pack.`);
      }
    }
    const times = edit.time ? [fromLocal(`${edit.date}T${edit.time}`).toISOString()] : spreadOverDay(edit.date, edit.count);
    await must(
      db.from('cig_smokes').insert(
        times.map((smoked_at, i) => ({
          id: ids[i],
          brand: edit.brand,
          smoked_at,
          note: edit.note ?? 'Logged later',
          pack_id: edit.packId,
          from_stash: edit.fromStash,
        }))
      )
    );
    return 'Logged.';
  }

  if (edit.kind === 'update') {
    const { data } = await db.from('cig_smokes').select('*').eq('id', edit.smokeId).is('given_item', null);
    const smoke = data?.[0];
    if (!smoke) throw new Error('That cigarette is no longer in the log.');
    const brand = edit.brand ?? smoke.brand;
    const fromStash = edit.fromStash ?? smoke.from_stash;
    const takesNew = fromStash && (!smoke.from_stash || brand !== smoke.brand);
    if (takesNew && (await stockOf(brand)) < 1) throw new Error('None of that brand left in the stash.');
    await must(
      db
        .from('cig_smokes')
        .update({
          brand,
          from_stash: fromStash,
          pack_id: fromStash && brand === smoke.brand ? smoke.pack_id : null,
          ...(edit.at && { smoked_at: fromLocal(edit.at).toISOString() }),
          ...(edit.note !== undefined && { note: edit.note }),
        })
        .eq('id', smoke.id)
    );
    return 'Changed.';
  }

  if (edit.kind === 'delete') {
    for (const id of edit.smokeIds) await must(db.from('cig_smokes').delete().eq('id', id).is('given_item', null));
    return 'Deleted.';
  }

  throw new Error('This version of the app doesn’t know that kind of edit. Update the app.');
}

/**
 * One visit to the relay. Returns true when an edit was handled: the caller then reloads the cigarettes and
 * syncs again, which reports the results together with the updated log.
 */
export async function syncOnce(userId: string, c: Connection, stock: Record<string, number>, packs: PackLeftInfo[], isCurrent: () => boolean): Promise<boolean> {
  const before = await readApplied(userId);
  const unreported = before.filter((a) => !a.reported);
  const snapshot = await buildSnapshot(stock, packs);
  if (!isCurrent()) return false;
  const { edits } = (await call(c, 'POST', { snapshot, results: unreported.map(({ id, ok, message }) => ({ id, ok, message })) })) as { edits: Edit[] };
  if (!isCurrent()) return false;

  let applied = before.map((a) => (unreported.includes(a) ? { ...a, reported: true } : a));
  if (unreported.length) await saveApplied(userId, applied);

  // One edit per visit: the next one is checked against fresh stock and pack counts.
  const edit = edits.find((e) => !applied.some((a) => a.id === e.id));
  if (!edit) return false;
  let ok = true;
  let message: string;
  try {
    message = await applyEdit(edit, packs);
  } catch (e) {
    ok = false;
    message = e instanceof Error ? e.message : String(e);
  }
  applied = [{ id: edit.id, summary: edit.summary, ok, message, at: new Date().toISOString() }, ...applied];
  await saveApplied(userId, applied);
  return true;
}
