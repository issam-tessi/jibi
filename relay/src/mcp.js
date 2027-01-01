// The MCP side (Streamable HTTP, stateless, plain JSON answers). Edits are only checked and queued here:
// the app has the final say when it applies them (src/lib/claude-sync.ts).

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26'];

const DATE = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const TIME = { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' };
const NOTE = { type: 'string', maxLength: 280 };

const QUEUED = 'The change is queued and reaches the phone the next time the app is open.';

const TOOLS = [
  {
    name: 'get_smoking_log',
    title: 'Read smoking log',
    description:
      'Reads the smoking log as of the app’s last sync: cigarettes smoked (with the ids the other tools need), daily totals, what is left in the stash per brand and per pack, edits still waiting for the app, and how recent edits went. Dates and times are in the person’s own time zone. Covers the last 90 days; defaults to the last 7. Call it before changing or deleting anything.',
    inputSchema: {
      type: 'object',
      properties: { from: { ...DATE, description: 'First day, YYYY-MM-DD' }, to: { ...DATE, description: 'Last day, YYYY-MM-DD' } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'log_cigarettes',
    title: 'Log cigarettes',
    description: `Adds smoked cigarettes. With a time, logs one at that moment; with only a date, spreads them over that day; with neither, logs them as smoked today. They come out of the stash unless from_stash is false. ${QUEUED}`,
    inputSchema: {
      type: 'object',
      properties: {
        count: { type: 'integer', minimum: 1, maximum: 100, default: 1 },
        date: { ...DATE, description: 'YYYY-MM-DD, default today' },
        time: { ...TIME, description: 'HH:MM, 24-hour. Only with count 1.' },
        brand: { type: 'string', description: 'Brand name or id from get_smoking_log. Default: the last brand smoked.' },
        from_stash: { type: 'boolean', default: true, description: 'False for cigarettes that weren’t the person’s own (bummed, bought single).' },
        pack_id: { type: 'string', description: 'A specific pack from get_smoking_log. Default: the oldest pack of the brand.' },
        note: NOTE,
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'update_cigarette',
    title: 'Change a logged cigarette',
    description: `Changes the time, brand, source or note of one logged cigarette. Only what you pass changes. ${QUEUED}`,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        date: DATE,
        time: TIME,
        brand: { type: 'string' },
        from_stash: { type: 'boolean' },
        note: { ...NOTE, description: 'Empty text removes the note.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'delete_cigarettes',
    title: 'Delete logged cigarettes',
    description: `Deletes logged cigarettes by id; those from the stash go back into it. There is no undo once the app has applied it. ${QUEUED}`,
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 100 } },
      required: ['ids'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'cancel_edits',
    title: 'Cancel waiting edits',
    description: 'Takes back queued edits the app hasn’t collected yet. Edits already applied can’t be cancelled.',
    inputSchema: {
      type: 'object',
      properties: { edit_ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 200 } },
      required: ['edit_ids'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

/** A mistake in the arguments: told to Claude as the tool's answer. */
class Refusal extends Error {}
const refuse = (message) => {
  throw new Refusal(message);
};

/** Answers one JSON-RPC message; null for notifications and responses. */
export async function handleRpc(message, box) {
  const { id, method, params } = message;
  if (id === undefined || !method) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, text) => ({ jsonrpc: '2.0', id, error: { code, message: text } });

  if (method === 'initialize')
    return ok({
      protocolVersion: PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'my-gta', title: 'My GTA', version: '1.0.0' },
      instructions:
        'My GTA is a personal tracker whose data lives on the person’s phone. You read a copy from the app’s last sync, and your edits wait until the app is next open. Never say an edit is done until get_smoking_log lists it under recent_edits with ok: true; until then say it is waiting for the app.',
    });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params?.name);
    if (!tool) return fail(-32602, `Unknown tool: ${params?.name}`);
    try {
      const args = params.arguments ?? {};
      check(args, tool.inputSchema);
      const result = await HANDLERS[tool.name](args, box);
      return ok({ content: [{ type: 'text', text: JSON.stringify(result) }] });
    } catch (e) {
      if (e instanceof Refusal) return ok({ content: [{ type: 'text', text: e.message }], isError: true });
      throw e;
    }
  }
  return fail(-32601, `Unknown method: ${method}`);
}

/** Checks arguments against the small part of JSON Schema the tools use. */
function check(value, schema, name = 'arguments') {
  const isType = {
    object: (v) => typeof v === 'object' && v !== null && !Array.isArray(v),
    array: Array.isArray,
    string: (v) => typeof v === 'string',
    integer: Number.isInteger,
    boolean: (v) => typeof v === 'boolean',
  }[schema.type];
  if (!isType(value)) refuse(`${name} must be of type ${schema.type}.`);
  if (schema.type === 'object') {
    for (const key of schema.required ?? []) if (value[key] === undefined) refuse(`${key} is required.`);
    for (const [key, v] of Object.entries(value)) {
      if (!Object.hasOwn(schema.properties, key)) refuse(`Unknown argument: ${key}.`);
      check(v, schema.properties[key], key);
    }
  }
  if (schema.type === 'array') {
    if (value.length < schema.minItems || value.length > schema.maxItems) refuse(`${name} takes ${schema.minItems} to ${schema.maxItems} items.`);
    for (const v of value) check(v, schema.items, name);
  }
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) refuse(`${name} has the wrong format.`);
  if (schema.maxLength && value.length > schema.maxLength) refuse(`${name} is longer than ${schema.maxLength} characters.`);
  if (value < schema.minimum || value > schema.maximum) refuse(`${name} must be between ${schema.minimum} and ${schema.maximum}.`);
}

const isDay = (d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
const shift = (d, days) => new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Now in the person's time zone, as YYYY-MM-DDTHH:MM. */
function localNow(timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

async function load(box) {
  const state = await box.read();
  if (!state.snapshot) refuse('The app hasn’t sent its data yet. Ask the person to open My GTA once.');
  return { ...state, now: localNow(state.snapshot.timeZone) };
}

function findBrand(snapshot, text) {
  const wanted = text.trim().toLowerCase();
  const hit = snapshot.brands.find((b) => b.id.toLowerCase() === wanted || b.name.toLowerCase() === wanted);
  return hit ?? refuse(`Unknown brand “${text}”. Brands: ${snapshot.brands.map((b) => b.name).join(', ')}.`);
}

function findSmoke(snapshot, id) {
  return snapshot.smokes.find((s) => s.id === id) ?? refuse(`No logged cigarette with id ${id}. Call get_smoking_log for current ids.`);
}

function checkMoment(date, time, now) {
  if (!isDay(date)) refuse(`${date} is not a real date.`);
  if (date > now.slice(0, 10) || (time && `${date}T${time}` > now)) refuse(`That is in the future (it is ${now.replace('T', ' ')} for them).`);
}

async function queue(box, state, edit) {
  const full = { ...edit, id: crypto.randomUUID(), queuedAt: new Date().toISOString() };
  if (!(await box.queue(full))) refuse('Too many edits are already waiting. The person needs to open the app first.');
  return { status: 'queued', edit_id: full.id, change: full.summary, app_last_synced: state.syncedAt, next: QUEUED };
}

const HANDLERS = {
  async get_smoking_log(args, box) {
    const { snapshot, syncedAt, edits, results, now } = await load(box);
    const to = args.to ?? now.slice(0, 10);
    if (!isDay(to)) refuse(`${to} is not a real date.`);
    const from = args.from ?? shift(to, -6);
    if (!isDay(from)) refuse(`${from} is not a real date.`);
    if (from > to) refuse('from is after to.');
    const smokes = snapshot.smokes.filter((s) => s.at.slice(0, 10) >= from && s.at.slice(0, 10) <= to);
    const perDay = {};
    for (const s of smokes) perDay[s.at.slice(0, 10)] = (perDay[s.at.slice(0, 10)] ?? 0) + 1;
    return {
      now,
      time_zone: snapshot.timeZone,
      app_last_synced: syncedAt,
      log_starts: snapshot.since,
      from,
      to,
      total: smokes.length,
      per_day: perDay,
      cigarettes: smokes,
      stash: snapshot.brands.filter((b) => b.left > 0),
      packs: snapshot.packs,
      waiting_edits: edits.map((e) => ({ edit_id: e.id, change: e.summary, queued_at: e.queuedAt })),
      recent_edits: results.map((r) => ({ edit_id: r.id, change: r.summary, ok: r.ok, message: r.message, at: r.at })),
    };
  },

  async log_cigarettes(args, box) {
    const state = await load(box);
    const { snapshot, now } = state;
    const count = args.count ?? 1;
    const date = args.date ?? now.slice(0, 10);
    if (args.time && count !== 1) refuse('A time only works with count 1. Log them one by one, or leave the time out to spread them over the day.');
    checkMoment(date, args.time, now);

    let brand = args.brand ? findBrand(snapshot, args.brand) : null;
    const fromStash = args.from_stash ?? true;
    if (args.pack_id) {
      if (!fromStash) refuse('A pack is part of the stash: leave out pack_id or from_stash.');
      const pack = snapshot.packs.find((p) => p.id === args.pack_id) ?? refuse('No pack with that id has cigarettes left.');
      if (brand && brand.id !== pack.brand) refuse('That pack is a different brand.');
      brand = snapshot.brands.find((b) => b.id === pack.brand);
    }
    brand ??= snapshot.brands.find((b) => b.id === snapshot.smokes[0]?.brand) ?? refuse('Nothing smoked recently to take the brand from: say which brand.');

    return queue(box, state, {
      kind: 'add',
      date,
      time: args.time ?? null,
      count,
      brand: brand.id,
      fromStash,
      packId: args.pack_id ?? null,
      note: args.note?.trim() || null,
      summary: `Log ${count} ${brand.name} on ${date}${args.time ? ` at ${args.time}` : ''}${fromStash ? '' : ' (not from the stash)'}`,
    });
  },

  async update_cigarette(args, box) {
    const state = await load(box);
    const smoke = findSmoke(state.snapshot, args.id);
    const edit = { kind: 'update', smokeId: smoke.id };
    const parts = [];
    if (args.date || args.time) {
      const date = args.date ?? smoke.at.slice(0, 10);
      const time = args.time ?? smoke.at.slice(11, 16);
      checkMoment(date, time, state.now);
      edit.at = `${date}T${time}`;
      parts.push(`time to ${date} ${time}`);
    }
    if (args.brand !== undefined) {
      const brand = findBrand(state.snapshot, args.brand);
      edit.brand = brand.id;
      parts.push(`brand to ${brand.name}`);
    }
    if (args.from_stash !== undefined) {
      edit.fromStash = args.from_stash;
      parts.push(args.from_stash ? 'source to the stash' : 'source to not from the stash');
    }
    if (args.note !== undefined) {
      edit.note = args.note.trim() || null;
      parts.push(edit.note ? 'note' : 'note removed');
    }
    if (!parts.length) refuse('Nothing to change.');
    return queue(box, state, { ...edit, summary: `Change the ${smoke.brand_name} of ${smoke.at.replace('T', ' ')}: ${parts.join(', ')}` });
  },

  async delete_cigarettes(args, box) {
    const state = await load(box);
    const smokes = [...new Set(args.ids)].map((id) => findSmoke(state.snapshot, id));
    const days = [...new Set(smokes.map((s) => s.at.slice(0, 10)))].sort();
    return queue(box, state, {
      kind: 'delete',
      smokeIds: smokes.map((s) => s.id),
      summary: `Delete ${smokes.length} logged on ${days.length > 3 ? `${days.length} days` : days.join(', ')}`,
    });
  },

  async cancel_edits(args, box) {
    const cancelled = await box.cancel(args.edit_ids);
    return {
      cancelled,
      not_waiting: args.edit_ids.filter((id) => !cancelled.includes(id)),
      // The app may have collected an edit seconds ago and be applying it now.
      note: 'If the app was open just now it may already have applied a cancelled edit: check get_smoking_log.',
    };
  },
};
