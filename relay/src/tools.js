// Claude's tools. Reading answers from the copy the app last sent. Changing something only checks and queues it:
// the app has the final say when it applies the edit (src/lib/claude/apply.ts, same tool names).

/** A mistake in the arguments: told to Claude as the tool's answer. */
export class Refusal extends Error {}
export const refuse = (message) => {
  throw new Refusal(message);
};

// ---- Schema pieces ---------------------------------------------------------------------------------

const str = (description, maxLength = 100) => ({ type: 'string', minLength: 1, maxLength, description });
const opt = (description, maxLength = 280) => ({ type: 'string', maxLength, description });
const int = (minimum, maximum, description) => ({ type: 'integer', minimum, maximum, ...(description && { description }) });
const flag = (description) => ({ type: 'boolean', description });
const oneOf = (values, description) => ({ type: 'string', enum: values, ...(description && { description }) });
const list = (items, maxItems, description) => ({ type: 'array', items, minItems: 1, maxItems, ...(description && { description }) });
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const ID = str('Id from the matching get_ tool');
const DAY = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const DATE = { ...DAY, description: 'YYYY-MM-DD, default today; never in the future' };
const TIME = { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$', description: 'HH:MM, 24-hour, their local time' };
const AMOUNT = { type: 'number', minimum: 0.001, maximum: 10_000_000, description: 'In whole currency units with decimals: 12.5 is 12 DT 500' };
const POT = oneOf(['card', 'cash', 'savings']);
const NOTE = opt('Free text');
const NEW_NOTE = opt('Empty text removes it');
const EMOJI = str('One emoji', 16);
const BRAND = str('Brand name or id from get_smoking', 40);
const CATEGORY = str('Category name or id from get_money; a subcategory is "Parent · Child"');
const RANGE = { from: { ...DAY, description: 'First day' }, to: { ...DAY, description: 'Last day, default today' } };

const SET = obj({
  type: oneOf(['warmup', 'working', 'failure', 'drop'], 'Default working'),
  weight_kg: { type: 'number', minimum: 0, maximum: 1000, description: 'For bodyweight exercises the extra weight; for assisted ones the help' },
  reps: int(1, 1000),
  seconds: int(1, 86_400, 'For cardio and timed exercises'),
  speed_kmh: { type: 'number', minimum: 0, maximum: 60 },
  incline: { type: 'number', minimum: 0, maximum: 100, description: 'Incline % or machine level' },
  repeat: int(1, 20, 'This same set, this many times'),
});
const exercises = (planned) =>
  list(
    obj(
      {
        name: str('Use the name from get_gym (include_exercises) when it exists', 60),
        kind: oneOf(['weights', 'bodyweight', 'assisted', 'cardio', 'timed'], 'Only for an exercise the app doesn’t know: how it is logged'),
        ...(planned && { note: opt('How they do it'), optional: flag('Not needed for the routine to count as done') }),
        sets: list(SET, 50),
      },
      ['name', 'sets']
    ),
    40
  );

const QUEUED = 'The change is queued and reaches the phone the next time the app is open.';

export const TOOLS = [];
/** name → (args, box) => result */
export const HANDLERS = {};

const LABELS = { smoking: 'Smoking', money: 'Money', people: 'People', gym: 'Gym', food: 'Food', prayer: 'Prayer' };

/** What a tool works with: the shared data, the person's "now", and lookups that refuse clearly. */
async function open(box, areas) {
  const state = await box.read();
  if (!state.meta) refuse('The app hasn’t sent its data yet. Ask the person to close My GTA fully and open it again.');
  for (const a of areas) need(state, a);
  return { ...state, now: localNow(state.meta.timeZone) };
}
function need(state, area) {
  if (!state.meta.shared.includes(area)) refuse(`${LABELS[area]} isn’t shared. The person can switch it on in My GTA: Settings > Claude > ${LABELS[area]}.`);
  const data = state.areas[area];
  if (!data) refuse(`${LABELS[area]} was just switched on: ask the person to keep the app open for a moment.`);
  if (data.too_big) refuse(`There is too much ${LABELS[area]} data to share.`);
  return data;
}

/** Now in the person's time zone, as YYYY-MM-DDTHH:MM. */
function localNow(timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const isDay = (d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
const shift = (d, days) => new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The day asked for (default today), refusing impossible and future ones. */
function day(s, date, time) {
  const d = date ?? s.now.slice(0, 10);
  if (!isDay(d)) refuse(`${d} is not a real date.`);
  if (d > s.now.slice(0, 10) || (time && `${d}T${time}` > s.now)) refuse(`That is in the future (it is ${s.now.replace('T', ' ')} for them).`);
  return d;
}
/** A new date and/or time for something that happened `at`; undefined when neither changes. */
function newMoment(s, at, { date, time }) {
  if (!date && !time) return undefined;
  const t = time ?? at.slice(11, 16);
  return `${day(s, date ?? at.slice(0, 10), t)}T${t}`;
}
function range(s, args, days, since) {
  const to = args.to ?? s.now.slice(0, 10);
  const from = args.from ?? days(to);
  for (const d of [from, to]) if (!isDay(d)) refuse(`${d} is not a real date.`);
  if (from > to) refuse('from is after to.');
  return { from, to, has: (d) => d.slice(0, 10) >= from && d.slice(0, 10) <= to, ...(from < since && { note: `The copy only goes back to ${since}.` }) };
}

const byId = (items, id, what) => items.find((x) => x.id === id) ?? refuse(`No ${what} with id ${id}. Read the current ids first.`);

/**
 * Finds something by id or name. A subcategory also answers to its own name when that is unique. Something being
 * added by an edit that is still waiting is passed on by name; the app finds it once that edit is applied.
 */
function find(s, items, wanted, what, adder) {
  const key = wanted.trim().replace(/\s*[›>/]\s*/g, ' · ').toLowerCase();
  const hit = items.find((x) => x.id === wanted) ?? items.find((x) => x.name.toLowerCase() === key);
  if (hit) return hit;
  const leaf = items.filter((x) => x.name.split(' · ').at(-1).toLowerCase() === key);
  if (leaf.length === 1) return leaf[0];
  if (leaf.length > 1) refuse(`Which one? ${leaf.map((x) => x.name).join(', ')}.`);
  const waiting = s.edits.find((e) => e.tool === adder && (e.args.parent_name ? `${e.args.parent_name} · ${e.args.name}` : e.args.name).toLowerCase() === key);
  if (waiting) return { id: key, name: wanted.trim() };
  refuse(`No ${what} “${wanted}”. There are: ${items.map((x) => x.name).slice(0, 60).join(', ') || 'none yet'}.`);
}
const category = (s, wanted) => find(s, need(s, 'money').categories, wanted, 'category', 'add_category');
const person = (s, wanted) => find(s, need(s, 'people').people, wanted, 'person', 'add_person');
const bill = (s, wanted) => find(s, need(s, 'money').bills, wanted, 'bill', 'add_bill');
const routine = (s, wanted) => find(s, need(s, 'gym').routines, wanted, 'routine', 'save_routine');
function brand(s, wanted, allowNew) {
  const brands = need(s, 'smoking').brands;
  const key = wanted.trim().toLowerCase();
  const hit = brands.find((b) => b.id.toLowerCase() === key || b.name.toLowerCase() === key);
  if (hit) return hit;
  const close = brands.filter((b) => b.name.toLowerCase().includes(key));
  if (!allowNew) refuse(`Unknown brand “${wanted}”. ${close.length ? `Did they mean: ${close.map((b) => b.name).join(', ')}?` : `Brands: ${brands.map((b) => b.name).join(', ')}.`}`);
  if (wanted.trim().length > 33) refuse('That brand name is too long.');
  return { id: `custom:${wanted.trim()}`, name: wanted.trim(), left: 0 };
}

const PENDING = (s) => s.edits.map((e) => ({ edit_id: e.id, change: e.summary, queued_at: e.queuedAt }));

function reader(name, title, area, description, properties, run) {
  TOOLS.push({ name, title, description, inputSchema: obj(properties), annotations: { readOnlyHint: true, openWorldHint: false } });
  HANDLERS[name] = async (args, box) => {
    const s = await open(box, [area]);
    return { now: s.now, app_last_synced: s.syncedAt, ...run(s.areas[area], args, s), waiting_edits: PENDING(s).slice(0, 20) };
  };
}

/** `prepare` checks the arguments against the data and returns [what the app needs, one line saying what changes]. */
function editor(name, title, area, description, schema, prepare, { destructive = false } = {}) {
  TOOLS.push({
    name,
    title,
    description: `${description} ${QUEUED}`,
    inputSchema: schema,
    annotations: { readOnlyHint: false, destructiveHint: destructive, idempotentHint: false, openWorldHint: false },
  });
  HANDLERS[name] = async (args, box) => {
    const s = await open(box, [area]);
    const [out, summary] = prepare(s, args);
    const edit = { id: crypto.randomUUID(), tool: name, args: out, summary, queuedAt: new Date().toISOString() };
    if (!(await box.queue(edit))) refuse('Too many edits are already waiting. The person needs to open the app first.');
    return { status: 'queued', edit_id: edit.id, change: summary, app_last_synced: s.syncedAt, next: QUEUED };
  };
}
const DESTROYS = { destructive: true };
/** Refuses an update that changes nothing. */
const something = (args, ...ignore) => Object.keys(args).some((k) => !ignore.includes(k)) || refuse('Nothing to change.');
const changes = (args, ...ignore) => Object.keys(args).filter((k) => !ignore.includes(k)).map((k) => k.replaceAll('_', ' ')).join(', ');

// ---- Edits -------------------------------------------------------------------------------------------

TOOLS.push(
  {
    name: 'get_edits',
    title: 'Check on edits',
    description: 'Edits still waiting for the app, and how the latest ones went (ok, or why the app refused). Use it to confirm a change really happened.',
    inputSchema: obj({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'cancel_edits',
    title: 'Cancel waiting edits',
    description: 'Takes back queued edits the app hasn’t collected yet. Edits already applied can’t be cancelled.',
    inputSchema: obj({ edit_ids: list(str('Edit id'), 300) }, ['edit_ids']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }
);
HANDLERS.get_edits = async (_, box) => {
  const s = await open(box, []);
  return {
    now: s.now,
    app_last_synced: s.syncedAt,
    shared: s.meta.shared,
    waiting: PENDING(s),
    recent: s.results.map((r) => ({ edit_id: r.id, change: r.summary, ok: r.ok, message: r.message, at: r.at })),
  };
};
HANDLERS.cancel_edits = async (args, box) => {
  const cancelled = await box.cancel(args.edit_ids);
  return {
    cancelled,
    not_waiting: args.edit_ids.filter((id) => !cancelled.includes(id)),
    // The app may have collected an edit seconds ago and be applying it now.
    note: 'If the app was open just now it may already have applied a cancelled edit: check by reading the data again.',
  };
};

// ---- Smoking -----------------------------------------------------------------------------------------

reader(
  'get_smoking',
  'Read smoking log',
  'smoking',
  'Cigarettes smoked (with ids), totals per day, and what is left in the stash per brand and per pack. Last 90 days at most; defaults to the last 7.',
  RANGE,
  (d, args, s) => {
    const r = range(s, args, (to) => shift(to, -6), d.since);
    const smokes = d.smokes.filter((x) => r.has(x.at));
    const perDay = {};
    for (const x of smokes) perDay[x.at.slice(0, 10)] = (perDay[x.at.slice(0, 10)] ?? 0) + 1;
    return { from: r.from, to: r.to, note: r.note, total: smokes.length, per_day: perDay, cigarettes: smokes, stash: d.brands.filter((b) => b.left > 0), packs: d.packs };
  }
);

editor(
  'log_cigarettes',
  'Log cigarettes',
  'smoking',
  'Adds smoked cigarettes. With a time, one at that moment; without, spread over the day. They come out of the stash unless from_stash is false.',
  obj({
    count: int(1, 100, 'Default 1'),
    date: DATE,
    time: { ...TIME, description: 'HH:MM, only with count 1' },
    brand: { ...BRAND, description: 'Default: the last brand smoked' },
    from_stash: flag('Default true. False for cigarettes that weren’t theirs (bummed, bought single)'),
    pack_id: str('A specific pack from get_smoking. Default: the oldest pack of the brand'),
    note: NOTE,
  }),
  (s, a) => {
    const d = s.areas.smoking;
    const count = a.count ?? 1;
    if (a.time && count !== 1) refuse('A time only works with count 1.');
    const date = day(s, a.date, a.time);
    const from_stash = a.from_stash ?? true;
    let b = a.brand ? brand(s, a.brand) : null;
    if (a.pack_id) {
      if (!from_stash) refuse('A pack is part of the stash: leave out pack_id or from_stash.');
      const pack = byId(d.packs, a.pack_id, 'pack with cigarettes left');
      if (b && b.id !== pack.brand) refuse('That pack is a different brand.');
      b = d.brands.find((x) => x.id === pack.brand);
    }
    b ??= d.brands.find((x) => x.id === d.smokes[0]?.brand) ?? refuse('Nothing smoked recently to take the brand from: say which brand.');
    return [
      { count, date, time: a.time, brand: b.id, from_stash, pack_id: a.pack_id, note: a.note },
      `Log ${count} ${b.name} on ${date}${a.time ? ` at ${a.time}` : ''}${from_stash ? '' : ' (not from the stash)'}`,
    ];
  }
);
editor(
  'update_cigarette',
  'Change a logged cigarette',
  'smoking',
  'Changes the time, brand, source or note of one logged cigarette. Only what you pass changes.',
  obj({ id: ID, date: DAY, time: TIME, brand: BRAND, from_stash: flag('Whether it came out of the stash'), note: NEW_NOTE }, ['id']),
  (s, a) => {
    something(a, 'id');
    const smoke = byId(s.areas.smoking.smokes, a.id, 'logged cigarette');
    return [
      { id: a.id, at: newMoment(s, smoke.at, a), brand: a.brand && brand(s, a.brand).id, from_stash: a.from_stash, note: a.note },
      `Change the ${smoke.brand_name} of ${smoke.at.replace('T', ' ')}: ${changes(a, 'id')}`,
    ];
  },
  DESTROYS
);
editor(
  'delete_cigarettes',
  'Delete logged cigarettes',
  'smoking',
  'Deletes logged cigarettes; those from the stash go back into it. There is no undo.',
  obj({ ids: list(ID, 200) }, ['ids']),
  (s, a) => {
    const ids = [...new Set(a.ids)];
    const days = [...new Set(ids.map((id) => byId(s.areas.smoking.smokes, id, 'logged cigarette').at.slice(0, 10)))].sort();
    return [{ ids }, `Delete ${ids.length} cigarette${ids.length > 1 ? 's' : ''} logged on ${days.length > 3 ? `${days.length} days` : days.join(', ')}`];
  },
  DESTROYS
);
editor(
  'add_packs',
  'Add packs to the stash',
  'smoking',
  'Adds packs they already have, without a payment. For packs they just paid for, use add_payment with cigarettes.',
  obj({ brand: BRAND, packs: int(1, 50, 'Default 1'), per_pack: int(1, 20, 'Cigarettes in each, default 20'), date: DATE, new_brand: flag('True to add a brand the app doesn’t know') }, ['brand']),
  (s, a) => {
    const b = brand(s, a.brand, a.new_brand);
    const packs = a.packs ?? 1;
    const per_pack = a.per_pack ?? 20;
    return [{ brand: b.id, packs, per_pack, date: day(s, a.date) }, `Add ${packs} × ${per_pack} ${b.name} to the stash`];
  }
);
editor(
  'set_pack_left',
  'Say what is left in a pack',
  'smoking',
  '“I have 6 left in this one”: the missing cigarettes are logged as smoked from that pack, spread over the date.',
  obj({ pack_id: ID, left: int(0, 1000), date: DATE }, ['pack_id', 'left']),
  (s, a) => {
    const d = s.areas.smoking;
    const pack = byId(d.packs, a.pack_id, 'pack with cigarettes left');
    if (a.left > pack.left) refuse(`That pack only has ${pack.left} left.`);
    const date = day(s, a.date);
    return [{ pack_id: a.pack_id, left: a.left, date }, `Set the ${d.brands.find((b) => b.id === pack.brand)?.name} pack to ${a.left} left (${pack.left - a.left} smoked on ${date})`];
  }
);
editor('delete_pack', 'Remove an untouched pack', 'smoking', 'Removes a pack added by mistake. Only works when nothing was smoked from it and it didn’t come with a payment.', obj({ pack_id: ID }, ['pack_id']), (s, a) => {
  const pack = byId(s.areas.smoking.packs, a.pack_id, 'pack with cigarettes left');
  return [a, `Remove the ${s.areas.smoking.brands.find((b) => b.id === pack.brand)?.name} pack of ${pack.bought_on}`];
}, DESTROYS);

// ---- Money -------------------------------------------------------------------------------------------

const money = (s, n) => `${n} ${s.areas.money?.currency === 'TND' ? 'DT' : (s.areas.money?.currency ?? 'DT')}`;

reader(
  'get_money',
  'Read money',
  'money',
  'Balances of the three pots (card, cash, savings), the month plan (free to spend, bills), and entries in a date range with totals per category. Defaults to this month so far (plan.starts says when it began); goes back one year. Entries with a person are loans, repayments or chip-ins: they move a pot but aren’t spending or income.',
  {
    ...RANGE,
    category: { ...CATEGORY, description: 'Only this category and its subcategories, or "none" for payments still to sort' },
    search: str('Only entries whose note contains this'),
    include_categories: flag('Also list every category with its id'),
  },
  (d, args, s) => {
    const r = range(s, args, (to) => (d.plan.starts && to >= d.plan.starts ? d.plan.starts : `${to.slice(0, 7)}-01`), d.since);
    let entries = d.entries.filter((e) => r.has(e.date));
    if (args.category === 'none') entries = entries.filter((e) => e.type === 'payment' && !e.category && !e.person);
    else if (args.category) {
      const { name } = category(s, args.category);
      entries = entries.filter((e) => e.category === name || e.category?.startsWith(`${name} · `));
    }
    if (args.search) entries = entries.filter((e) => e.note?.toLowerCase().includes(args.search.toLowerCase()));
    const sum = (rows) => Math.round(rows.reduce((t, e) => t + e.amount, 0) * 1000) / 1000;
    const spending = entries.filter((e) => e.type === 'payment' && !e.person);
    const names = [...new Set(spending.map((e) => e.category ?? 'To sort'))];
    return {
      currency: d.currency,
      balances: d.balances,
      plan: d.plan,
      bills: d.bills,
      from: r.from,
      to: r.to,
      note: r.note,
      spent: sum(spending),
      income: sum(entries.filter((e) => e.type === 'income' && !e.person)),
      spent_by_category: Object.fromEntries(names.map((n) => [n, sum(spending.filter((e) => (e.category ?? 'To sort') === n))]).sort((a, b) => b[1] - a[1])),
      entries: entries.slice(0, 400),
      ...(entries.length > 400 && { entries_left_out: entries.length - 400 }),
      ...(args.include_categories && { categories: d.categories }),
    };
  }
);

editor(
  'add_payment',
  'Add a payment',
  'money',
  'Records money spent. Can settle a planned bill, add the cigarette packs it bought to the stash, and record people who chipped in (the amount stays the full price; each chip-in is added to the same pot and owed back).',
  obj(
    {
      amount: AMOUNT,
      pot: { ...POT, description: 'Default cash' },
      category: CATEGORY,
      note: NOTE,
      date: DATE,
      bill: str('The planned bill this settles, name or id'),
      cigarettes: obj({ brand: BRAND, packs: int(1, 50), per_pack: int(1, 1000, 'Default 20'), place: opt('Where they were bought', 80), new_brand: flag('True for a brand the app doesn’t know') }, ['brand', 'packs']),
      chip_ins: list(obj({ person: str('Name or id from get_people'), amount: AMOUNT }, ['person', 'amount']), 10),
    },
    ['amount']
  ),
  (s, a) => {
    const c = a.category && category(s, a.category);
    const b = a.bill && bill(s, a.bill);
    const packs = a.cigarettes && { ...a.cigarettes, per_pack: a.cigarettes.per_pack ?? 20, brand: brand(s, a.cigarettes.brand, a.cigarettes.new_brand) };
    if (packs && packs.packs * packs.per_pack > 1000) refuse('That is more than 1000 cigarettes.');
    const chips = (a.chip_ins ?? []).map((x) => ({ who: person(s, x.person), amount: x.amount }));
    if (chips.reduce((t, x) => t + x.amount, 0) > a.amount) refuse('The chip-ins add up to more than the payment.');
    const date = day(s, a.date);
    const pot = a.pot ?? 'cash';
    const extra = [c && c.name, b && `bill ${b.name}`, packs && `${packs.packs} pack${packs.packs > 1 ? 's' : ''} of ${packs.brand.name}`, a.note, ...chips.map((x) => `${x.who.name} chipped in ${money(s, x.amount)}`)].filter(Boolean);
    return [
      {
        amount: a.amount,
        pot,
        category: c?.id,
        note: a.note,
        date,
        bill: b?.id,
        cigarettes: packs && { brand: packs.brand.id, packs: packs.packs, per_pack: packs.per_pack, place: packs.place },
        chip_ins: chips.length ? chips.map((x) => ({ person: x.who.id, amount: x.amount })) : undefined,
      },
      `Pay ${money(s, a.amount)} from ${pot} on ${date}${extra.length ? ` (${extra.join(', ')})` : ''}`,
    ];
  }
);
editor('add_income', 'Add income', 'money', 'Records money received (salary, a sale). Money from a person they know that is owed back, or a repayment, is record_with_person.', obj({ amount: AMOUNT, pot: { ...POT, description: 'Default card' }, note: NOTE, date: DATE }, ['amount']), (s, a) => {
  const date = day(s, a.date);
  const pot = a.pot ?? 'card';
  return [{ ...a, pot, date }, `Receive ${money(s, a.amount)} on ${pot} on ${date}${a.note ? ` (${a.note})` : ''}`];
});
editor('move_money', 'Move money between pots', 'money', 'Moves money between card, cash and savings, e.g. a cash withdrawal is card to cash.', obj({ amount: AMOUNT, from_pot: POT, to_pot: POT, note: NOTE, date: DATE }, ['amount', 'from_pot', 'to_pot']), (s, a) => {
  if (a.from_pot === a.to_pot) refuse('Pick two different pots.');
  const date = day(s, a.date);
  return [{ ...a, date }, `Move ${money(s, a.amount)} from ${a.from_pot} to ${a.to_pot} on ${date}`];
});
editor(
  'update_entry',
  'Change an entry',
  'money',
  'Changes a payment, income or move. Only what you pass changes. Money on a person’s tab can’t be changed: delete it and record it again.',
  obj({ id: ID, amount: AMOUNT, pot: { ...POT, description: 'For a move: where it came from' }, to_pot: { ...POT, description: 'Only for a move' }, category: { type: ['string', 'null'], description: 'Category name or id; null puts it back to sort' }, note: NEW_NOTE, date: DAY }, ['id']),
  (s, a) => {
    something(a, 'id');
    const e = byId(s.areas.money.entries, a.id, 'entry');
    if (e.person) refuse('That money is on someone’s tab: delete it and record it again.');
    if (a.to_pot && e.type !== 'move') refuse('Only a move between pots has a to_pot.');
    if (a.category !== undefined && e.type !== 'payment') refuse('Only payments have a category.');
    const c = a.category ? category(s, a.category) : null;
    const parts = Object.keys(a).filter((k) => k !== 'id').map((k) => `${k.replace('_', ' ')} to ${k === 'category' ? (c?.name ?? 'to sort') : a[k] || 'empty'}`);
    return [{ ...a, category: a.category === undefined ? undefined : (c?.id ?? null), date: a.date && day(s, a.date) }, `Change the ${e.type} of ${money(s, e.amount)} on ${e.date}: ${parts.join(', ')}`];
  },
  DESTROYS
);
editor('delete_entries', 'Delete entries', 'money', 'Deletes payments, income or moves and corrects the balances. Packs bought with a payment, its chip-ins, and the tab line of money tied to a person go with it. They can undo it in the app’s history.', obj({ ids: list(ID, 100) }, ['ids']), (s, a) => {
  const ids = [...new Set(a.ids)];
  const rows = ids.map((id) => byId(s.areas.money.entries, id, 'entry'));
  return [{ ids }, `Delete ${rows.length > 3 ? `${rows.length} entries` : rows.map((e) => `the ${e.type} of ${money(s, e.amount)} on ${e.date}`).join(', ')}`];
}, DESTROYS);

editor('add_category', 'Add a category', 'money', 'Adds a category, or a subcategory when parent is given (one level deep).', obj({ name: str('Name', 60), icon: EMOJI, parent: CATEGORY }, ['name', 'icon']), (s, a) => {
  const p = a.parent && category(s, a.parent);
  if (p?.name.includes(' · ')) refuse('Subcategories can’t have subcategories.');
  return [{ name: a.name.trim(), icon: a.icon, parent: p?.id, parent_name: p?.name }, `Add ${p ? `subcategory ${p.name} · ` : 'category '}${a.name.trim()} ${a.icon}`];
});
editor('update_category', 'Change a category', 'money', 'Renames a category or changes its icon.', obj({ category: CATEGORY, name: str('New name', 60), icon: EMOJI }, ['category']), (s, a) => {
  something(a, 'category');
  const c = category(s, a.category);
  return [{ ...a, category: c.id }, `Change category ${c.name}${a.name ? ` to ${a.name}` : ''}${a.icon ? ` ${a.icon}` : ''}`];
});
editor('delete_category', 'Delete a category', 'money', 'Deletes a category and its subcategories; their payments go back to “To sort”. They can undo it in the app’s history.', obj({ category: CATEGORY }, ['category']), (s, a) => {
  const c = category(s, a.category);
  return [{ category: c.id }, `Delete category ${c.name}`];
}, DESTROYS);

const BILL = {
  amount: AMOUNT,
  due_day: int(1, 31, 'Day of the month'),
  pot: oneOf(['card', 'cash'], 'Default card'),
  repeat: oneOf(['monthly', 'once'], 'Default monthly'),
  month: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$', description: 'YYYY-MM, for a one-off bill' },
};
editor('add_bill', 'Add a planned bill', 'money', 'Adds a bill to the month plan. It doesn’t move money: paying it is add_payment with bill.', obj({ name: str('Name', 60), ...BILL, category: CATEGORY }, ['name', 'amount', 'due_day']), (s, a) => {
  const repeat = a.repeat ?? 'monthly';
  if (repeat === 'once' && !a.month) refuse('A one-off bill needs a month.');
  const c = a.category && category(s, a.category);
  return [{ ...a, pot: a.pot ?? 'card', repeat, category: c?.id }, `Add bill ${a.name}: ${money(s, a.amount)} on day ${a.due_day}${repeat === 'once' ? ` of ${a.month}` : ' every month'}`];
});
editor('update_bill', 'Change a planned bill', 'money', 'Changes a bill of the plan. Only what you pass changes.', obj({ bill: str('Bill name or id from get_money'), name: str('New name', 60), ...BILL, category: { type: ['string', 'null'], description: 'Category name or id; null for none' } }, ['bill']), (s, a) => {
  something(a, 'bill');
  const b = bill(s, a.bill);
  if (a.repeat === 'once' && !a.month && !b.month) refuse('A one-off bill needs a month.');
  return [{ ...a, bill: b.id, category: a.category ? category(s, a.category).id : a.category }, `Change bill ${b.name}: ${changes(a, 'bill')}`];
});
editor('delete_bill', 'Remove a planned bill', 'money', 'Takes a bill off the plan. Payments already made for it stay.', obj({ bill: str('Bill name or id from get_money') }, ['bill']), (s, a) => {
  const b = bill(s, a.bill);
  return [{ bill: b.id }, `Remove bill ${b.name}`];
}, DESTROYS);

editor(
  'set_month_start',
  'Set when a month starts',
  'money',
  'Makes a money month start early, on the day the money for it came in (a salary on the 30th), so that money and what was paid with it count in that month. The month before ends the day before. Ask the person; never assume it from an amount.',
  obj({ month: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$', description: 'YYYY-MM, the month that starts' }, date: { ...DAY, description: 'From the 16th of the month before to the 1st (the 1st is the normal start)' } }, ['month', 'date']),
  (s, a) => {
    if (!s.areas.money.plan.starts) refuse('The app is an older version. Ask the person to close My GTA fully and open it again.');
    const date = day(s, a.date);
    const first = `${a.month}-01`;
    if (date > first || date < `${shift(first, -1).slice(0, 7)}-16`) refuse('A month can start between the 16th of the month before and its own 1st.');
    return [{ month: a.month, starts_on: date }, `Start ${a.month} on ${date}`];
  }
);

// ---- People ------------------------------------------------------------------------------------------

reader(
  'get_people',
  'Read people',
  'people',
  'Where they stand with each person, and the history. Balances above 0: that person owes them; below 0: they owe that person. Money and cigarettes are counted separately; gifts are never owed.',
  { person: str('Only this person, name or id') },
  (d, args, s) => {
    const who = args.person && person(s, args.person);
    const names = new Map(d.people.map((p) => [p.id, p.name]));
    const items = d.items.filter((i) => !who || i.person_id === who.id);
    return {
      people: who ? d.people.filter((p) => p.id === who.id) : d.people,
      history: items.slice(0, 300).map(({ person_id, ...i }) => ({ person: names.get(person_id), ...i })),
      ...(items.length > 300 && { history_left_out: items.length - 300 }),
    };
  }
);
const PERSON = str('Name or id from get_people');
editor('add_person', 'Add a person', 'people', 'Adds someone to lend to, borrow from or share with.', obj({ name: str('Name', 40), emoji: EMOJI }, ['name']), (s, a) => [{ name: a.name.trim(), emoji: a.emoji ?? '🙂' }, `Add ${a.name.trim()} to people`]);
editor('update_person', 'Change a person', 'people', 'Renames someone or changes their emoji.', obj({ person: PERSON, name: str('New name', 40), emoji: EMOJI }, ['person']), (s, a) => {
  something(a, 'person');
  const p = person(s, a.person);
  return [{ ...a, person: p.id }, `Change ${p.name}: ${changes(a, 'person')}`];
});
editor('delete_person', 'Delete a person', 'people', 'Deletes someone, their whole history and the money it moved, so balances change. Needs Money and Smoking shared too. Confirm with the person first.', obj({ person: PERSON }, ['person']), (s, a) => {
  need(s, 'money');
  need(s, 'smoking');
  const p = person(s, a.person);
  return [{ person: p.id }, `Delete ${p.name} and their history`];
}, DESTROYS);
editor(
  'record_with_person',
  'Record something with a person',
  'people',
  'Records money or cigarettes that changed hands. gave: from them to the person (a loan, a repayment of what they owed, helping pay for something). got: from the person to them (borrowing, being paid back). A gift is never owed back. pot is where the money left or arrived; leave it out when it didn’t touch their pots (e.g. the person paid a shop for them).',
  obj(
    {
      person: PERSON,
      kind: oneOf(['money', 'cigarettes']),
      direction: oneOf(['gave', 'got']),
      amount: { ...AMOUNT, description: 'Money in currency units, or how many cigarettes' },
      gift: flag('Default false'),
      pot: POT,
      category: { ...CATEGORY, description: 'For money they gave toward something: what it was' },
      brand: { ...BRAND, description: 'For cigarettes. Given ones then leave the stash' },
      to_stash: flag('For cigarettes they got: put them in the stash (needs brand)'),
      note: NOTE,
      date: DATE,
    },
    ['person', 'kind', 'direction', 'amount']
  ),
  (s, a) => {
    const p = person(s, a.person);
    const gave = a.direction === 'gave';
    const cigs = a.kind === 'cigarettes';
    if (cigs && (!Number.isInteger(a.amount) || a.amount > 200)) refuse('Cigarettes are a whole number, 200 at most.');
    if (cigs ? a.pot || a.category : a.brand || a.to_stash) refuse(cigs ? 'pot and category are for money.' : 'brand and to_stash are for cigarettes.');
    if (a.to_stash && (gave || !a.brand)) refuse('to_stash is for cigarettes they got, with a brand.');
    if (a.category && !gave) refuse('A category only goes with money they gave.');
    if (a.pot) need(s, 'money');
    const b = a.brand && brand(s, a.brand);
    const c = a.category && category(s, a.category);
    const date = day(s, a.date);
    const what = cigs ? `${a.amount} ${b ? b.name : 'cigarette'}${b || a.amount === 1 ? '' : 's'}` : money(s, a.amount);
    return [
      { person: p.id, kind: a.kind, direction: a.direction, amount: a.amount, gift: a.gift ?? false, pot: a.pot, category: c?.id, brand: b?.id, to_stash: a.to_stash ?? false, note: a.note, date },
      `${gave ? 'Gave' : 'Got'} ${what} ${gave ? 'to' : 'from'} ${p.name} on ${date}${a.gift ? ' as a gift' : ''}${a.pot ? ` (${a.pot})` : ''}${c ? ` for ${c.name}` : ''}`,
    ];
  }
);
editor('delete_person_item', 'Delete a line with a person', 'people', 'Deletes one line of a person’s history and the money or cigarettes it moved.', obj({ id: ID }, ['id']), (s, a) => {
  const d = s.areas.people;
  const i = byId(d.items, a.id, 'line');
  return [a, `Delete “${i.direction} ${i.amount} ${i.kind}” with ${d.people.find((p) => p.id === i.person_id)?.name} on ${i.date}`];
}, DESTROYS);

// ---- Gym ---------------------------------------------------------------------------------------------

reader(
  'get_gym',
  'Read gym',
  'gym',
  'Gym visits, workouts with every set, and saved routines. Last 6 months at most; defaults to the last 30 days. Sets without a type are working sets; weight on an assisted exercise is the help. in_progress is a workout running on the phone now, not saved yet: finish_workout ends it, log_workout would make a second one.',
  { ...RANGE, include_exercises: flag('Also list every exercise the app knows and how it is logged') },
  (d, args, s) => {
    const r = range(s, args, (to) => shift(to, -29), d.since);
    return {
      from: r.from,
      to: r.to,
      note: r.note,
      in_progress: d.session ?? undefined,
      visits: d.visits.filter((v) => r.has(v.at)),
      workouts: d.workouts.filter((w) => r.has(w.at)),
      routines: d.routines,
      ...(args.include_exercises && { exercises: d.exercises }),
    };
  }
);
editor('log_gym_visit', 'Log a gym visit', 'gym', 'Logs going to the gym, without exercises. With exercises, use log_workout: it adds the visit itself.', obj({ date: DATE, time: { ...TIME, description: 'HH:MM, default 18:00, or now for today' }, workout: opt('What they trained, e.g. Push', 40), note: NOTE }), (s, a) => {
  const date = day(s, a.date, a.time);
  const time = a.time ?? (date === s.now.slice(0, 10) ? s.now.slice(11) : '18:00');
  return [{ ...a, date, time }, `Log a gym visit on ${date} at ${time}${a.workout ? ` (${a.workout})` : ''}`];
});
editor('update_gym_visit', 'Change a gym visit', 'gym', 'Changes a visit. Only what you pass changes.', obj({ id: ID, date: DAY, time: TIME, workout: opt('Empty text removes it', 40), note: NEW_NOTE }, ['id']), (s, a) => {
  something(a, 'id');
  const v = byId(s.areas.gym.visits, a.id, 'visit');
  return [{ id: a.id, at: newMoment(s, v.at, a), workout: a.workout, note: a.note }, `Change the gym visit of ${v.at.replace('T', ' ')}: ${changes(a, 'id')}`];
}, DESTROYS);
editor('delete_gym_visit', 'Delete a gym visit', 'gym', 'Deletes a visit. A workout logged that day stays. There is no undo.', obj({ id: ID }, ['id']), (s, a) => [a, `Delete the gym visit of ${byId(s.areas.gym.visits, a.id, 'visit').at.replace('T', ' ')}`], DESTROYS);

const WORKOUT = { name: opt('Default: the routine’s name', 40), minutes: int(1, 600, 'How long it took, default 60'), note: NOTE, routine: str('The routine it followed, name or id') };
editor('log_workout', 'Log a workout', 'gym', 'Logs a finished workout with its sets, and the gym visit if that day has none.', obj({ date: DATE, time: { ...TIME, description: 'When it started. Default 18:00, or long enough ago to have just ended for today' }, ...WORKOUT, exercises: exercises(false) }, ['exercises']), (s, a) => {
  const date = day(s, a.date, a.time);
  const minutes = a.minutes ?? 60;
  const [h, m] = s.now.slice(11).split(':').map(Number);
  const ago = Math.max(0, h * 60 + m - minutes);
  const time = a.time ?? (date === s.now.slice(0, 10) ? `${String(Math.floor(ago / 60)).padStart(2, '0')}:${String(ago % 60).padStart(2, '0')}` : '18:00');
  const r = a.routine && routine(s, a.routine);
  return [{ ...a, date, time, minutes, routine: r?.id }, `Log workout ${a.name || r?.name || ''} on ${date}: ${a.exercises.map((e) => e.name).join(', ')}`.replace('  ', ' ').slice(0, 300)];
});
editor('finish_workout', 'Finish the running workout', 'gym', 'Ends the workout in progress on the phone and saves it, with the sets already ticked there. The gym visit stays.', obj({ unfinished: oneOf(['as_planned', 'leave_out'], 'Sets not ticked yet: as_planned when they say they did them all, else leave_out. Skipped exercises always stay out'), minutes: int(1, 600, 'How long it took; default until now, so give it when they stopped earlier') }, ['unfinished']), (s, a) => {
  const w = s.areas.gym.session;
  if (w === undefined) refuse('The app on the phone is an older version that can’t do this yet. Ask them to update it (open it and tap “New version ready”).');
  if (!w) refuse('No workout is in progress on the phone.');
  if (a.unfinished === 'leave_out' && !w.exercises.some((e) => e.done?.length)) refuse('No set is ticked in it, so there is nothing to save.');
  return [a, `Finish workout ${w.name ?? ''} started ${w.at.replace('T', ' ')}, ${a.unfinished === 'as_planned' ? 'everything as planned' : 'only the sets ticked'}`.replace('  ', ' ')];
});
editor('update_workout', 'Change a workout', 'gym', 'Changes a saved workout. Only what you pass changes, but exercises replaces all of its exercises and sets.', obj({ id: ID, date: DAY, time: TIME, ...WORKOUT, exercises: exercises(false) }, ['id']), (s, a) => {
  something(a, 'id');
  const w = byId(s.areas.gym.workouts, a.id, 'workout');
  const { date: _d, time: _t, ...rest } = a;
  return [{ ...rest, at: newMoment(s, w.at, a), routine: a.routine && routine(s, a.routine).id }, `Change the workout of ${w.at.replace('T', ' ')}: ${changes(a, 'id')}`];
}, DESTROYS);
editor('delete_workout', 'Delete a workout', 'gym', 'Deletes a workout and its sets; the gym visit stays. There is no undo.', obj({ id: ID }, ['id']), (s, a) => [a, `Delete the workout of ${byId(s.areas.gym.workouts, a.id, 'workout').at.replace('T', ' ')}`], DESTROYS);
editor('save_routine', 'Create or change a routine', 'gym', 'Creates a routine, or changes the one given in routine (exercises then replaces its whole list).', obj({ routine: str('The routine to change, name or id; leave out to create one'), name: str('Name', 40), emoji: EMOJI, exercises: exercises(true) }), (s, a) => {
  something(a, 'routine');
  if (!a.routine && !(a.name && a.exercises)) refuse('A new routine needs a name and exercises.');
  const r = a.routine && routine(s, a.routine);
  return [{ ...a, routine: r?.id }, r ? `Change routine ${r.name}: ${changes(a, 'routine')}` : `Create routine ${a.name}`];
}, DESTROYS);
editor('delete_routine', 'Delete a routine', 'gym', 'Deletes a routine; workouts done with it stay. There is no undo.', obj({ routine: str('Name or id') }, ['routine']), (s, a) => {
  const r = routine(s, a.routine);
  return [{ routine: r.id }, `Delete routine ${r.name}`];
}, DESTROYS);

// ---- Food --------------------------------------------------------------------------------------------

const GRAMS = (description) => ({ type: 'number', minimum: 0, maximum: 2000, ...(description && { description }) });
const FOOD_ITEMS = list(
  obj(
    {
      name: str('The food, with how it was cooked', 80),
      grams: { type: 'number', minimum: 1, maximum: 5000, description: 'As eaten; 1 ml of a drink is 1 g' },
      kcal: { type: 'number', minimum: 0, maximum: 9000 },
      protein_g: GRAMS(),
      carbs_g: GRAMS(),
      fat_g: GRAMS(),
      alcohol_g: GRAMS('Only for alcoholic drinks'),
    },
    ['name', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g']
  ),
  30
);
const MEAL_KIND = oneOf(['breakfast', 'lunch', 'dinner', 'snack']);
/** The app's icons (src/lib/food-icons.ts there). */
export const MEAL_ICONS = `
  couscous fish-couscous makrouna carbonara pasta lasagna rice-plate kafteji ojja lablabi brik tajine mloukhia stew chorba omelette
  breakfast stuffed-veg protein-bowl mixed-salad salad paella curry ramen sushi dumplings grilled-chicken chicken-fries schnitzel steak
  steak-fries skewers merguez meatballs grilled-fish fried-calamari shrimp ham mini-pate fricasse mlawi sandwich burger pizza fries hot-dog
  pita burrito taco popcorn baguette toast toast-spread flatbread croissant pancakes waffle egg fried-egg cheese butter oats yogurt honey
  makroudh cake cupcake cookie doughnut chocolate candy ice-cream soft-ice flan sugar espresso cappuccino iced-coffee mint-tea tea water
  juice soda energy-drink milk milk-drink protein-shake hot-chocolate beer wine mocktail fruit-salad dates red-apple banana orange
  strawberry grapes watermelon melon peach pear mango pineapple kiwi cherries lemon avocado tomato cucumber carrot broccoli pepper eggplant
  onion greens corn potato beans mushroom nuts olives rice sauce plate takeaway
`.trim().split(/\s+/);

const MEAL = {
  kind: MEAL_KIND,
  icon: oneOf(MEAL_ICONS, 'The drawing that looks most like the meal as a whole, always pick one: the dish before its ingredients, plate only when nothing fits'),
  kcal_low: int(0, 20_000, 'Lowest total that is still likely'),
  kcal_high: int(0, 20_000, 'Highest total that is still likely'),
  assumptions: opt('Short and plain, for the person: what you couldn’t see and assumed (oil, portion, sugar)', 500),
};

/** Refuses estimates that can't be right: calories that don't follow from the macros, or more than pure fat holds. */
function checkItems(items) {
  for (const i of items) {
    const expected = i.protein_g * 4 + i.carbs_g * 4 + i.fat_g * 9 + (i.alcohol_g ?? 0) * 7;
    if (Math.abs(expected - i.kcal) > Math.max(25, i.kcal * 0.2)) refuse(`${i.name}: ${i.kcal} kcal doesn’t match its macros, which make about ${Math.round(expected)}. Check the numbers.`);
    if (i.kcal > i.grams * 9.1 || i.protein_g + i.carbs_g + i.fat_g > i.grams * 1.02) refuse(`${i.name}: that is more than ${i.grams} g of food can hold.`);
  }
  return Math.round(items.reduce((t, i) => t + i.kcal, 0));
}
function checkRange(kcal, low, high) {
  if (low > kcal || high < kcal) refuse(`The range has to include the total, ${kcal} kcal.`);
}
const mealHour = (h) => (h >= 4 && h < 11 ? 'breakfast' : h >= 11 && h < 16 ? 'lunch' : h >= 19 ? 'dinner' : 'snack');

reader(
  'get_food',
  'Read food',
  'food',
  'Meals with their items, totals per day, the daily goal and what is left today. Last 60 days at most; defaults to the last 7. usual_meals are meals eaten more than once. A meal marked corrected_by_them had its amounts fixed by the person: trust those portions and recipes over your own when the same food comes back.',
  RANGE,
  (d, args, s) => {
    const r = range(s, args, (to) => shift(to, -6), d.since);
    const sum = (meals) => {
      const t = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
      for (const m of meals) for (const k of Object.keys(t)) t[k] += m[k];
      return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.round(v)]));
    };
    const meals = d.meals.filter((m) => r.has(m.at));
    const days = {};
    for (const m of meals) (days[m.at.slice(0, 10)] ??= []).push(m);
    const today = sum(d.meals.filter((m) => m.at.startsWith(s.now.slice(0, 10))));
    const p = d.profile;
    const names = {};
    for (const m of d.meals) (names[m.name.toLowerCase()] ??= []).push(m);
    return {
      from: r.from,
      to: r.to,
      note: r.note,
      goal: p && { kcal: p.kcal, protein_g: p.protein, carbs_g: p.carbs, fat_g: p.fat },
      body: p && { sex: p.sex, birth_year: p.birth_year, height_cm: p.height_cm, weight_kg: p.weight_kg, activity: p.activity, goal: p.goal },
      today: { ...today, ...(p && { kcal_left: p.kcal - today.kcal, protein_left_g: p.protein - today.protein_g }) },
      per_day: Object.fromEntries(Object.entries(days).map(([k, v]) => [k, sum(v)])),
      meals,
      corrected_meals: d.meals.filter((m) => m.corrected_by_them && !r.has(m.at)).slice(0, 20),
      usual_meals: Object.values(names)
        .filter((m) => m.length > 1)
        .sort((a, b) => b.length - a.length)
        .slice(0, 15)
        .map((m) => ({ name: m[0].name, times: m.length, last: m[0] })),
    };
  }
);
editor(
  'log_meal',
  'Log a meal',
  'food',
  [
    'Logs a meal from a photo or a description. Call get_food first, for corrections and usual meals.',
    'How to estimate: list every separate food, including what hides (cooking oil, butter, harissa oil, sauce, sugar, bread on the side, the drink). Judge grams from things of known size: a dinner plate is about 27 cm, a fork 19 cm, a can 330 ml, a baguette 250 g, a tablespoon of oil 13 g. Weigh depth as well as area. Use cooked weights for cooked food and local recipes for local dishes. Count only what was eaten.',
    'kcal_low and kcal_high are an honest range: about ±10% for packaged or weighed food, ±20–25% for a clear photo, ±35% for stews, sauces and restaurant food.',
    'Ask one short question only when the answer would move the total by more than about 20% and nothing visible settles it; otherwise assume the usual and say so in assumptions. Packaging with a nutrition label beats any estimate.',
  ].join(' '),
  obj({ name: str('Short name of the meal; reuse the name of a usual meal when it is the same', 80), items: FOOD_ITEMS, ...MEAL, date: DATE, time: { ...TIME, description: 'HH:MM it was eaten; default now, needed for another day' } }, ['name', 'items', 'kcal_low', 'kcal_high']),
  (s, a) => {
    const kcal = checkItems(a.items);
    checkRange(kcal, a.kcal_low, a.kcal_high);
    const today = s.now.slice(0, 10);
    if (!a.time && a.date && a.date !== today) refuse('Say about what time it was eaten.');
    const time = a.time ?? s.now.slice(11);
    const date = day(s, a.date, time);
    const kind = a.kind ?? mealHour(Number(time.slice(0, 2)));
    return [{ ...a, date, time, kind }, `Log ${a.name}: ${kcal} kcal, ${date} ${time}`];
  }
);
editor(
  'update_meal',
  'Change a meal',
  'food',
  'Changes a logged meal. Only what you pass changes, but items replaces the whole list and then needs a new range.',
  obj({ id: ID, name: str('Short name', 80), items: FOOD_ITEMS, ...MEAL, date: DAY, time: TIME }, ['id']),
  (s, a) => {
    something(a, 'id');
    const m = byId(s.areas.food.meals, a.id, 'meal');
    if (a.items && (a.kcal_low === undefined || a.kcal_high === undefined)) refuse('New items need a new kcal_low and kcal_high.');
    const kcal = a.items ? checkItems(a.items) : m.kcal;
    checkRange(kcal, a.kcal_low ?? 0, a.kcal_high ?? 20_000);
    const { date: _d, time: _t, ...rest } = a;
    return [{ ...rest, at: newMoment(s, m.at, a) }, `Change ${m.name} of ${m.at.replace('T', ' ')}: ${a.items ? `${m.kcal} to ${kcal} kcal` : changes(a, 'id')}`];
  },
  DESTROYS
);
editor('delete_meals', 'Delete meals', 'food', 'Deletes logged meals. There is no undo.', obj({ ids: list(ID, 50) }, ['ids']), (s, a) => {
  const ids = [...new Set(a.ids)];
  return [{ ids }, `Delete ${ids.map((id) => byId(s.areas.food.meals, id, 'meal')).map((m) => `${m.name} (${m.at.slice(0, 10)})`).join(', ')}`.slice(0, 300)];
}, DESTROYS);
editor(
  'set_food_goal',
  'Set the daily food goal',
  'food',
  'Works out the daily calories and macros from the person’s details, or uses kcal when they chose a number. Only what you pass changes. Use their own details, never a guess from a photo.',
  obj({
    sex: oneOf(['male', 'female'], 'For the resting-needs formula'),
    birth_year: int(1930, 2100),
    height_cm: { type: 'number', minimum: 120, maximum: 230 },
    weight_kg: { type: 'number', minimum: 35, maximum: 300 },
    activity: oneOf(['low', 'light', 'medium', 'high'], 'low: mostly sitting; light: gym 1-3 times a week; medium: 3-5; high: hard training or physical work daily'),
    goal: oneOf(['lose', 'keep', 'gain']),
    kcal: int(1200, 8000, 'Only when they want a number of their own'),
  }),
  (s, a) => {
    something(a);
    const { kcal, ...body } = a;
    if (body.birth_year > Number(s.now.slice(0, 4)) - 18) refuse('The goal calculator is for adults.');
    const missing = s.areas.food.profile ? [] : ['sex', 'birth_year', 'height_cm', 'weight_kg', 'activity', 'goal'].filter((k) => body[k] === undefined);
    if (missing.length) refuse(`Still needed for a first goal: ${missing.join(', ')}.`);
    return [{ body, kcal }, `Set the food goal: ${changes(a)}`];
  }
);

// ---- Prayer ------------------------------------------------------------------------------------------

const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
reader('get_prayers', 'Read prayers', 'prayer', 'Prayers logged per day: jamaah (in congregation), ontime, late or missed. A prayer that isn’t listed wasn’t logged. Last 4 months at most; defaults to the last 7 days.', RANGE, (d, args, s) => {
  const r = range(s, args, (to) => shift(to, -6), d.since);
  const days = {};
  for (const l of d.logs) if (r.has(l.date)) (days[l.date] ??= {})[l.prayer] = l.status;
  return { from: r.from, to: r.to, note: r.note, days };
});
editor(
  'mark_prayers',
  'Mark prayers',
  'prayer',
  'Logs or corrects prayers; clear removes one from the log.',
  obj({ prayers: list(obj({ date: DATE, prayer: oneOf(PRAYERS), status: oneOf(['jamaah', 'ontime', 'late', 'missed', 'clear']) }, ['prayer', 'status']), 150) }, ['prayers']),
  (s, a) => {
    const prayers = a.prayers.map((p) => ({ ...p, date: day(s, p.date) }));
    return [{ prayers }, prayers.length > 5 ? `Mark ${prayers.length} prayers` : prayers.map((p) => `${p.prayer} ${p.date}: ${p.status}`).join(', ')];
  }
);
