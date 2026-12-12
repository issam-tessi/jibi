import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { PackArt } from '@/components/cig-art';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Segmented } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import { BRANDS, CIGS_PER_PACK, allBrands, brandById } from '@/lib/cigarettes';
import { addDays, formatDay, toISODate, today, yesterday } from '@/lib/dates';
import { SMOKE_WINDOW_DAYS, sourceKey, sourceOf, useCigarettes, type PackLeft, type SmokeSource } from '@/providers/cigarette-provider';

type Mode = 'day' | 'count';

/**
 * Catch up on smoking after the fact.
 * - Log a day: for a past day, say how many came out of each pack in your stash, and how many weren't yours
 *   (bummed, bought single — those don't touch the stash).
 * - Count what's left: say what's really left in each pack; the difference is logged as smoked that day.
 * Packs you already have can be added without a payment.
 */
export default function SmokesDayScreen() {
  const theme = useTheme();
  const [mode, setMode] = useState<Mode>('day');
  const [day, setDay] = useState(yesterday());
  const oldest = addDays(today(), -(SMOKE_WINDOW_DAYS - 1));

  return (
    <Sheet title="Log past smokes">
      <Segmented
        options={[
          { value: 'day', label: 'Log a day' },
          { value: 'count', label: 'Count what’s left' },
        ]}
        value={mode}
        onChange={setMode}
      />

      <View style={[styles.day, { backgroundColor: theme.backgroundElement }]}>
        <Step label="‹" disabled={day <= oldest} onPress={() => setDay(addDays(day, -1))} />
        <View style={styles.dayText}>
          <ThemedText type="small" themeColor="textSecondary">
            {mode === 'day' ? 'Smoked on' : 'The missing ones were smoked on'}
          </ThemedText>
          <ThemedText type="headline">📅 {formatDay(day)}</ThemedText>
        </View>
        <Step label="›" disabled={day >= today()} onPress={() => setDay(addDays(day, 1))} />
      </View>
      <View style={styles.chips}>
        {(
          [
            ['Today', today()],
            ['Yesterday', yesterday()],
            ['2 days ago', addDays(today(), -2)],
            ['3 days ago', addDays(today(), -3)],
          ] as const
        ).map(([label, d]) => (
          <Chip key={label} label={label} selected={day === d} onPress={() => setDay(d)} />
        ))}
      </View>

      {mode === 'day' ? <LogDay key={day} day={day} /> : <CountLeft key={day} day={day} />}

      <AddPacks day={day} />
      <Button title="Done" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </Sheet>
  );
}

// ---- Log a day -----------------------------------------------------------------------------------

type Row = { source: SmokeSource; logged: number; pack?: PackLeft };

function LogDay({ day }: { day: string }) {
  const theme = useTheme();
  const { smokes, packLeft, stock, setDayCount } = useCigarettes();
  const onDay = smokes.filter((s) => toISODate(new Date(s.smoked_at)) === day);
  const loggedBy = new Map<string, number>();
  for (const s of onDay) loggedBy.set(sourceKey(sourceOf(s)), (loggedBy.get(sourceKey(sourceOf(s))) ?? 0) + 1);

  // Stash: every pack with cigarettes left or used that day, then "any pack" smokes already logged that day.
  const stashRows: Row[] = packLeft
    .filter((p) => p.left > 0 || loggedBy.has(`p:${p.pack.id}`))
    .map((p) => {
      const source: SmokeSource = { kind: 'pack', packId: p.pack.id, brand: p.pack.brand };
      return { source, logged: loggedBy.get(sourceKey(source)) ?? 0, pack: p };
    });
  for (const s of onDay) {
    const src = sourceOf(s);
    if (src.kind === 'loose' && !stashRows.some((r) => sourceKey(r.source) === sourceKey(src)))
      stashRows.push({ source: src, logged: loggedBy.get(sourceKey(src)) ?? 0 });
  }
  const [otherBrands, setOtherBrands] = useState<string[]>(() => [
    ...new Set(onDay.filter((s) => !s.from_stash).map((s) => s.brand)),
  ]);
  const otherRows: Row[] = otherBrands.map((brand) => {
    const source: SmokeSource = { kind: 'other', brand };
    return { source, logged: loggedBy.get(sourceKey(source)) ?? 0 };
  });

  const [counts, setCounts] = useState<Record<string, number>>({});
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const valueOf = (r: Row) => counts[sourceKey(r.source)] ?? r.logged;
  const set = (r: Row, n: number) => {
    setMessage(null);
    setCounts((c) => ({ ...c, [sourceKey(r.source)]: Math.max(0, n) }));
  };

  const rows = [...stashRows, ...otherRows];
  const changes = rows.filter((r) => valueOf(r) !== r.logged);
  const fromStash = changes.filter((r) => r.source.kind !== 'other').reduce((s, r) => s + valueOf(r) - r.logged, 0);
  const notStash = changes.filter((r) => r.source.kind === 'other').reduce((s, r) => s + valueOf(r) - r.logged, 0);
  const total = rows.reduce((s, r) => s + valueOf(r), 0);

  async function save() {
    if (fromStash > 0) {
      const lines = changes
        .filter((r) => r.source.kind !== 'other' && valueOf(r) > r.logged)
        .map((r) => `${valueOf(r) - r.logged} × ${label(r)}`)
        .join('\n');
      const ok = await confirmAction(
        `Take ${fromStash} out of your stash?`,
        `${lines}\n\nThey’ll be counted as smoked on ${formatDay(day)}.`,
        'Take them out',
        false
      );
      if (!ok) return;
    }
    setBusy(true);
    for (const r of changes) {
      const err = await setDayCount(day, r.source, valueOf(r));
      if (err) {
        setBusy(false);
        return setMessage(err);
      }
    }
    setBusy(false);
    setCounts({});
    setMessage(`✓ Saved · ${total} on ${formatDay(day)}`);
  }

  const summary = [
    fromStash > 0 && `${fromStash} out of your stash`,
    fromStash < 0 && `${-fromStash} back into your stash`,
    notStash > 0 && `${notStash} not from your stash`,
    notStash < 0 && `${-notStash} fewer not from your stash`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        {onDay.length ? `${onDay.length} already logged that day` : 'Nothing logged that day yet'} · total{' '}
        <ThemedText type="smallBold">{total}</ThemedText>
      </ThemedText>

      <Card style={styles.section}>
        <ThemedText type="headline">From your stash</ThemedText>
        {stashRows.length === 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            No packs in your stash. Add the packs you have below, or log ones that weren’t yours.
          </ThemedText>
        )}
        {stashRows.map((r) => (
          <SourceRow
            key={sourceKey(r.source)}
            title={brandById(r.source.brand).name}
            subtitle={
              r.pack
                ? `${packOf(r.pack)} · ${Math.max(0, r.pack.left - (valueOf(r) - r.logged))} left`
                : `Any pack · ${Math.max(0, (stock[r.source.brand] ?? 0) - (valueOf(r) - r.logged))} left`
            }
            brand={r.source.brand}
            value={valueOf(r)}
            max={r.pack ? r.logged + r.pack.left : undefined}
            onChange={(n) => set(r, n)}
          />
        ))}
      </Card>

      <Card style={styles.section}>
        <ThemedText type="headline">Not from my stash</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Bummed from a friend, bought single… counted in your stats, but your packs stay as they are.
        </ThemedText>
        {otherRows.map((r) => (
          <SourceRow key={sourceKey(r.source)} title={brandById(r.source.brand).name} brand={r.source.brand} value={valueOf(r)} onChange={(n) => set(r, n)} />
        ))}
        {picking ? (
          <BrandPicker
            exclude={otherBrands}
            onPick={(b) => {
              setOtherBrands((xs) => [...xs, b]);
              setCounts((c) => ({ ...c, [`x:${b}`]: 1 }));
              setPicking(false);
            }}
          />
        ) : (
          <Pressable onPress={() => setPicking(true)} hitSlop={6} accessibilityRole="button">
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              ＋ Add cigarettes that weren’t mine
            </ThemedText>
          </Pressable>
        )}
      </Card>

      {message && (
        <ThemedText type="smallBold" style={{ color: message.startsWith('✓') ? theme.income : theme.expense }}>
          {message}
        </ThemedText>
      )}
      {summary ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          {summary}
        </ThemedText>
      ) : null}
      <Button title={busy ? 'Saving…' : changes.length ? `Save · ${total} on ${formatDay(day)}` : 'Nothing to change'} disabled={busy || !changes.length} onPress={save} />
    </>
  );
}

/** "Marlboro Red · pack of Yesterday" (for the confirmation). */
function label(r: Row) {
  const name = brandById(r.source.brand).name;
  return r.pack ? `${name} · ${packOf(r.pack)}` : `${name} (any pack)`;
}
const packOf = (p: PackLeft) => `${p.pack.packs > 1 ? `${p.pack.packs} packs` : 'Pack'} of ${formatDay(p.pack.bought_on)}`;

// ---- Count what's left ---------------------------------------------------------------------------

function CountLeft({ day }: { day: string }) {
  const theme = useTheme();
  const { packLeft, countLeft } = useCigarettes();
  const open = packLeft.filter((p) => p.left > 0);
  const [left, setLeft] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const changed = open.filter((p) => left[p.pack.id] !== undefined && left[p.pack.id] !== p.left);
  const missing = changed.reduce((s, p) => s + Math.max(0, p.left - left[p.pack.id]), 0);

  async function save() {
    if (!(await confirmAction(`Log ${missing} as smoked?`, `They come out of those packs, smoked on ${formatDay(day)}.`, 'Log them', false))) return;
    setBusy(true);
    for (const p of changed) {
      const err = await countLeft(p.pack.id, left[p.pack.id], day);
      if (err) {
        setBusy(false);
        return setMessage(err);
      }
    }
    setBusy(false);
    setLeft({});
    setMessage(`✓ Logged ${missing} on ${formatDay(day)}`);
  }

  return (
    <>
      <Card style={styles.section}>
        <ThemedText type="headline">What’s really left?</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Count each pack and fix the number. Whatever is missing is logged as smoked on {formatDay(day)}.
        </ThemedText>
        {open.length === 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            Your stash is empty. Add the packs you have below.
          </ThemedText>
        )}
        {open.map((p) => {
          const value = left[p.pack.id] ?? p.left;
          const gone = p.left - value;
          return (
            <SourceRow
              key={p.pack.id}
              title={brandById(p.pack.brand).name}
              subtitle={`${packOf(p)} · ${gone > 0 ? `was ${p.left}, ${gone} smoked` : `${p.left} left?`}`}
              brand={p.pack.brand}
              value={value}
              max={p.left}
              onChange={(n) => {
                setMessage(null);
                setLeft((l) => ({ ...l, [p.pack.id]: Math.max(0, Math.min(p.left, n)) }));
              }}
            />
          );
        })}
      </Card>
      {message && (
        <ThemedText type="smallBold" style={{ color: message.startsWith('✓') ? theme.income : theme.expense }}>
          {message}
        </ThemedText>
      )}
      <Button title={busy ? 'Saving…' : missing ? `Log ${missing} smoked on ${formatDay(day)}` : 'Nothing to change'} disabled={busy || !missing} onPress={save} />
    </>
  );
}

// ---- Add packs you already have -------------------------------------------------------------------

function AddPacks({ day }: { day: string }) {
  const theme = useTheme();
  const { addPacks } = useCigarettes();
  const [open, setOpen] = useState(false);
  const [brand, setBrand] = useState<string | null>(null);
  const [packs, setPacks] = useState(1);
  const [message, setMessage] = useState<string | null>(null);

  if (!open)
    return (
      <Pressable onPress={() => setOpen(true)} hitSlop={6} accessibilityRole="button" style={styles.centerRow}>
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          ＋ Add packs I already have (no payment)
        </ThemedText>
        {message && (
          <ThemedText type="small" style={{ color: theme.income }}>
            {message}
          </ThemedText>
        )}
      </Pressable>
    );

  return (
    <Card style={styles.section}>
      <ThemedText type="headline">Add packs to your stash</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        For packs you didn’t log as a payment. Bought on {formatDay(day)} (change the day above).
      </ThemedText>
      <BrandPicker selected={brand} onPick={setBrand} />
      <View style={styles.row}>
        <ThemedText type="smallBold" style={styles.flex}>
          Packs of {CIGS_PER_PACK}
        </ThemedText>
        <Counter value={packs} min={1} max={20} onChange={setPacks} />
      </View>
      <Button
        title={brand ? `Add ${packs} ${brandById(brand).name} pack${packs > 1 ? 's' : ''}` : 'Pick a brand'}
        disabled={!brand}
        onPress={async () => {
          if (!brand) return;
          const err = await addPacks(brand, packs, CIGS_PER_PACK, day);
          if (err) return setMessage(err);
          setMessage(`✓ Added ${packs} pack${packs > 1 ? 's' : ''}`);
          setOpen(false);
          setBrand(null);
          setPacks(1);
        }}
      />
      <Pressable onPress={() => setOpen(false)} hitSlop={6} style={styles.centerRow}>
        <ThemedText type="small" themeColor="textSecondary">
          Cancel
        </ThemedText>
      </Pressable>
    </Card>
  );
}

// ---- Pieces --------------------------------------------------------------------------------------

function SourceRow({
  title,
  subtitle,
  brand,
  value,
  max,
  onChange,
}: {
  title: string;
  subtitle?: string;
  brand: string;
  value: number;
  max?: number;
  onChange: (n: number) => void;
}) {
  const theme = useTheme();
  const b = brandById(brand);
  return (
    <View style={[styles.source, { backgroundColor: theme.backgroundElement }]}>
      <PackArt style={b.style} name={b.name} size={34} />
      <View style={styles.flex}>
        <ThemedText type="smallBold" numberOfLines={2}>
          {title}
        </ThemedText>
        {subtitle && (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
            {subtitle}
          </ThemedText>
        )}
      </View>
      <Counter value={value} max={max} onChange={onChange} />
    </View>
  );
}

/** − [n] ＋, and you can type the number. */
function Counter({ value, onChange, min = 0, max = 200 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const theme = useTheme();
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <View style={[styles.counter, { backgroundColor: theme.card }]}>
      <Pressable onPress={() => onChange(clamp(value - 1))} disabled={value <= min} hitSlop={4} style={styles.counterBtn} accessibilityLabel="One less">
        <ThemedText type="headline" style={value <= min && styles.dim}>
          −
        </ThemedText>
      </Pressable>
      <TextInput
        value={String(value)}
        onChangeText={(t) => onChange(clamp(Number(t.replace(/\D/g, '')) || 0))}
        keyboardType="number-pad"
        selectTextOnFocus
        maxLength={3}
        style={[styles.counterInput, { color: theme.text }]}
      />
      <Pressable onPress={() => onChange(clamp(value + 1))} disabled={value >= max} hitSlop={4} style={styles.counterBtn} accessibilityLabel="One more">
        <ThemedText type="headline" style={value >= max && styles.dim}>
          ＋
        </ThemedText>
      </Pressable>
    </View>
  );
}

function BrandPicker({ selected, exclude = [], onPick }: { selected?: string | null; exclude?: string[]; onPick: (brand: string) => void }) {
  const theme = useTheme();
  const { stock, smokes } = useCigarettes();
  const brands = allBrands([...BRANDS.map((b) => b.id), ...Object.keys(stock), ...smokes.map((s) => s.brand)]).filter((b) => !exclude.includes(b.id));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.brands}>
      {brands.map((b) => (
        <Pressable
          key={b.id}
          onPress={() => onPick(b.id)}
          accessibilityRole="button"
          accessibilityState={{ selected: selected === b.id }}
          style={[styles.brand, { borderColor: selected === b.id ? theme.text : 'transparent', backgroundColor: theme.backgroundElement }]}>
          <PackArt style={b.style} name={b.name} size={30} />
          <ThemedText type="small" numberOfLines={1}>
            {b.name}
          </ThemedText>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Step({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} accessibilityRole="button" style={[styles.step, { backgroundColor: theme.card }, disabled && styles.dim]}>
      <ThemedText type="headline">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  dim: { opacity: 0.35 },
  center: { textAlign: 'center' },
  centerRow: { alignItems: 'center', gap: 4, paddingVertical: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  day: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two, borderRadius: Radius.large },
  dayText: { flex: 1, alignItems: 'center' },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'center' },
  section: { gap: Spacing.two },
  source: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Radius.medium, padding: Spacing.two },
  counter: { flexDirection: 'row', alignItems: 'center', borderRadius: 999 },
  counterBtn: { width: 38, height: 40, alignItems: 'center', justifyContent: 'center' },
  counterInput: { width: 40, textAlign: 'center', fontSize: 18, fontWeight: 700, paddingVertical: 0 },
  brands: { gap: Spacing.two },
  brand: { alignItems: 'center', gap: Spacing.one, padding: Spacing.two, borderRadius: Radius.medium, borderWidth: 2, width: 88 },
});
