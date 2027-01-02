// Mailbox between Claude and the app. The app's data lives on the phone, which nothing can call, so:
//   - the app (while open) posts a copy of the areas its owner shares and collects the edits waiting for it;
//   - Claude reads that copy and leaves edits through MCP tools.
//
// Keys: the app makes a random device key. Claude's key is sha256('claude:' + device key), so the address given
// to Claude can read that copy and queue edits, but can't pose as the app. Each key pair has its own mailbox.
import { DurableObject } from 'cloudflare:workers';

import { handleRpc } from './mcp.js';

const MAX_BODY = 8_000_000;
/** What one stored value may weigh (the platform stops at 2 MB). */
const MAX_AREA = 1_900_000;
const AREAS = ['smoking', 'money', 'people', 'gym', 'food', 'prayer'];
const MAX_PENDING = 300;
const KEEP_RESULTS = 200;
/** A mailbox its app stopped using is erased. */
const EXPIRES_MS = 90 * 86_400_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};
const json = (body, status = 200) => Response.json(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } });
const KEY = /^[0-9a-f]{64}$/;

async function claudeKeyOf(deviceKey) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`claude:${deviceKey}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Body as JSON, or undefined when it's too big or isn't JSON. */
async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const mailbox = (key) => env.MAILBOX.get(env.MAILBOX.idFromName(key));

    if (pathname === '/app') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      const deviceKey = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
      if (!KEY.test(deviceKey)) return json({ error: 'Missing or invalid key' }, 401);
      const box = mailbox(await claudeKeyOf(deviceKey));
      if (request.method === 'DELETE') {
        await box.erase();
        return json({ ok: true });
      }
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      const body = await readJson(request);
      if (!body || typeof body !== 'object') return json({ error: 'Invalid body' }, 400);
      return json(await box.sync(body));
    }

    // Claude's key comes in the address (custom connectors) or as a bearer token (calling it as an API).
    // People paste the whole address where the key belongs, so the key at its end counts too.
    const bearer = pathname === '/mcp' ? (request.headers.get('Authorization')?.match(/(?:^|[\s/])([0-9a-f]{64})\s*$/)?.[1] ?? '') : null;
    if (bearer === '') return json({ error: 'Missing or invalid key' }, 401);
    const claudeKey = bearer ?? pathname.match(/^\/mcp\/([0-9a-f]{64})$/)?.[1];
    if (claudeKey) {
      if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
      const box = mailbox(claudeKey);
      if (!(await box.exists())) return json({ error: 'Not found' }, 404);
      const message = await readJson(request);
      if (!message || typeof message !== 'object' || Array.isArray(message))
        return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Expected one JSON-RPC message' } }, 400);
      const reply = await handleRpc(message, box);
      return reply ? json(reply) : new Response(null, { status: 202 });
    }

    return json({ error: 'Not found' }, 404);
  },
};

export class Mailbox extends DurableObject {
  async exists() {
    return (await this.ctx.storage.get('syncedAt')) !== undefined;
  }

  /**
   * The app's visit: takes the areas that changed and the results of edits it applied, returns the edits still
   * waiting and the shared areas it has no copy of. Areas no longer shared are erased.
   */
  async sync({ v, timeZone, shared = [], areas = {}, results = [] }) {
    const store = this.ctx.storage;
    const now = new Date().toISOString();
    await store.put('syncedAt', now);
    await store.setAlarm(Date.now() + EXPIRES_MS);
    // A bare check that a relay is here, or an app from before areas existed: it can't apply today's edits.
    if (v !== 2) return { edits: [] };

    let edits = (await store.get('edits')) ?? [];
    const done = new Map(results.map((r) => [r.id, r]));
    const finished = edits
      .filter((e) => done.has(e.id))
      .map((e) => ({ id: e.id, summary: e.summary, ok: !!done.get(e.id).ok, message: done.get(e.id).message, at: now }));
    if (finished.length) {
      edits = edits.filter((e) => !done.has(e.id));
      await store.put({ edits, results: [...finished.reverse(), ...((await store.get('results')) ?? [])].slice(0, KEEP_RESULTS) });
    }

    const wanted = AREAS.filter((a) => shared.includes(a));
    await store.put('meta', { timeZone, shared: wanted });
    await store.delete(['snapshot', ...AREAS.filter((a) => !wanted.includes(a)).map((a) => `area:${a}`)]);
    for (const a of wanted) {
      if (!areas[a]) continue;
      if (JSON.stringify(areas[a]).length > MAX_AREA) areas[a] = { too_big: true };
      await store.put(`area:${a}`, areas[a]);
    }
    const held = await store.list({ prefix: 'area:' });
    return { edits, missing: wanted.filter((a) => !held.has(`area:${a}`)) };
  }

  async read() {
    const all = await this.ctx.storage.get(['meta', 'syncedAt', 'edits', 'results', ...AREAS.map((a) => `area:${a}`)]);
    return {
      meta: all.get('meta') ?? null,
      areas: Object.fromEntries(AREAS.filter((a) => all.has(`area:${a}`)).map((a) => [a, all.get(`area:${a}`)])),
      syncedAt: all.get('syncedAt') ?? null,
      edits: all.get('edits') ?? [],
      results: all.get('results') ?? [],
    };
  }

  async queue(edit) {
    const edits = (await this.ctx.storage.get('edits')) ?? [];
    if (edits.length >= MAX_PENDING) return false;
    await this.ctx.storage.put('edits', [...edits, edit]);
    return true;
  }

  /** Takes back edits the app hasn't collected. Returns the ids that were still waiting. */
  async cancel(ids) {
    const edits = (await this.ctx.storage.get('edits')) ?? [];
    const hit = edits.filter((e) => ids.includes(e.id)).map((e) => e.id);
    if (hit.length) await this.ctx.storage.put('edits', edits.filter((e) => !hit.includes(e.id)));
    return hit;
  }

  async erase() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  alarm() {
    return this.erase();
  }
}
