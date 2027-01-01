import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BarChart, type Bar } from '@/components/bar-chart';
import { EntryRow } from '@/components/entry-row';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isCigaretteCategory } from '@/lib/cigarettes';
import type { Database } from '@/lib/database.types';
import { db } from '@/lib/db';
import { isSpending } from '@/lib/people';
import { displayCategory, rootCategoryId, useFinance } from '@/providers/finance-provider';
import { usePeople } from '@/providers/people-provider';

type ViewRow = Database['public']['Views']['entries']['Row'];

/** "▲ 12%" / "▼ 5 DT" style change, colored: spending more is red, less is green. */
export function Delta({
  now,
  before,
  format,
  suffix,
  showNew = true,
}: {
  now: number;
  before: number;
  format?: (v: number) => string;
  suffix?: string;
  showNew?: boolean;
}) {
  const theme = useTheme();
  if (!before && (!now || !showNew)) return null;
  if (!before)
    return (
      <ThemedText type="small" themeColor="textSecondary">
        new{suffix ? ` ${suffix}` : ''}
      </ThemedText>
    );
  const diff = now - before;
  if (Math.abs(diff) < 1) return <ThemedText type="small" themeColor="textSecondary">= {suffix}</ThemedText>;
  const text = format ? format(Math.abs(diff)) : `${Math.round((Math.abs(diff) / before) * 100)}%`;
  return (
    <ThemedText type="small" style={{ color: diff > 0 ? theme.expense : theme.income }} numberOfLines={1}>
      {diff > 0 ? '▲' : '▼'} {text}
      {suffix ? ` ${suffix}` : ''}
    </ThemedText>
  );
}

// ---- Biggest payments -----------------------------------------------------------------------------

export function TopPayments({ monthRows }: { monthRows: ViewRow[] }) {
  const { withCategories } = useFinance();
  const top = withCategories(
    monthRows
      .filter(isSpending)
      .sort((a, b) => a.amount_cents - b.amount_cents)
      .slice(0, 5)
  );
  if (!top.length) return null;
  return (
    <Card style={styles.card}>
      <ThemedText type="smallBold">Biggest payments</ThemedText>
      {top.map((e) => (
        <EntryRow key={e.id} entry={e} onPress={() => router.push({ pathname: '/edit/[id]', params: { id: e.id } })} />
      ))}
    </Card>
  );
}

// ---- Which weekdays cost the most -----------------------------------------------------------------

const WEEKDAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];

export function WeekdayPattern({ monthRows, from, lastDay, format }: { monthRows: ViewRow[]; from: string; lastDay: number; format: (v: number) => string }) {
  const theme = useTheme();
  const bars = useMemo(() => {
    const total = Array(7).fill(0);
    const days = Array(7).fill(0);
    const [fy, fm, fd] = from.split('-').map(Number);
    for (let i = 0; i < lastDay; i++) days[(new Date(fy, fm - 1, fd + i).getDay() + 6) % 7] += 1;
    for (const r of monthRows) {
      if (!isSpending(r)) continue;
      const [y, m, d] = r.occurred_on.split('-').map(Number);
      total[(new Date(y, m - 1, d).getDay() + 6) % 7] -= r.amount_cents;
    }
    return total.map((t, i) => ({ key: `wd${i}`, value: days[i] ? Math.round(t / days[i]) : 0, label: WEEKDAYS[i][0] })) as Bar[];
  }, [monthRows, from, lastDay]);
  const best = bars.reduce((a, b) => (b.value > a.value ? b : a), bars[0]);
  if (!best.value) return null;
  const idx = Number(best.key.slice(2));
  return (
    <Card style={styles.card}>
      <ThemedText type="smallBold">Your expensive days</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {WEEKDAYS[idx]} cost the most: {format(best.value)} on average.
      </ThemedText>
      <BarChart bars={bars} color={theme.accent} selectedKey={best.key} formatValue={format} height={90} />
    </Card>
  );
}

// ---- People ---------------------------------------------------------------------------------------

export function PeopleMonth({ from, to, format }: { from: string; to: string; format: (v: number) => string }) {
  const theme = useTheme();
  const { people, items } = usePeople();
  const { categories } = useFinance();
  const month = items.filter((i) => i.occurred_on >= from && i.occurred_on < to);
  const money = month.filter((i) => i.kind === 'money' && !i.gift);
  const gaveOut = money.filter((i) => i.amount > 0).reduce((s, i) => s + i.amount, 0);
  const got = money.filter((i) => i.amount < 0).reduce((s, i) => s - i.amount, 0);
  const chips = money.filter((i) => i.paid_for);
  const gifts = month.filter((i) => i.kind === 'money' && i.gift && i.amount > 0).reduce((s, i) => s + i.amount, 0);
  const cigsOut = month.filter((i) => i.kind === 'cigarettes' && i.amount > 0).reduce((s, i) => s + i.amount, 0);
  const cigsIn = month.filter((i) => i.kind === 'cigarettes' && i.amount < 0).reduce((s, i) => s - i.amount, 0);
  const helped = new Map<string, number>();
  for (const i of money)
    if (i.amount > 0 && i.category_id) {
      const c = displayCategory(categories, i.category_id);
      if (c) helped.set(`${c.icon} ${c.name}`, (helped.get(`${c.icon} ${c.name}`) ?? 0) + i.amount);
    }
  const owed = people.reduce((s, p) => s + Math.max(0, p.money), 0);
  const owe = people.reduce((s, p) => s + Math.max(0, -p.money), 0);
  // Who you dealt with most this month, by money moved either way.
  const byPerson = new Map<string, number>();
  for (const i of money) byPerson.set(i.person_id, (byPerson.get(i.person_id) ?? 0) + Math.abs(i.amount));
  const top = [...byPerson.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

  if (!month.length && !owed && !owe) return null;
  return (
    <Pressable onPress={() => router.push('/people')} accessibilityRole="button">
      <Card style={styles.card}>
        <View style={styles.head}>
          <ThemedText type="smallBold" style={styles.flex}>
            👥 People
          </ThemedText>
          <ThemedText themeColor="textMuted">›</ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          Not part of your spending or income above.
        </ThemedText>
        <View style={styles.tiles}>
          <Mini label="You gave out" value={format(gaveOut)} />
          <Mini label="You got" value={format(got)} />
        </View>
        {chips.length > 0 && (
          <Line text={`Friends chipped in ${format(chips.reduce((s, i) => s - i.amount, 0))} on ${chips.length} payment${chips.length > 1 ? 's' : ''}`} />
        )}
        {[...helped.entries()].map(([name, v]) => (
          <Line key={name} text={`Helped pay for ${name}: ${format(v)}`} />
        ))}
        {gifts > 0 && <Line text={`🎁 Gifts given: ${format(gifts)} (counted as spending)`} />}
        {(cigsOut > 0 || cigsIn > 0) && <Line text={`🚬 Cigarettes: gave ${cigsOut} · got ${cigsIn}`} />}
        {top.length > 0 && (
          <Line
            text={`Most with: ${top
              .map(([id, v]) => {
                const p = people.find((x) => x.id === id);
                return p ? `${p.emoji} ${p.name} (${format(v)})` : null;
              })
              .filter(Boolean)
              .join(', ')}`}
          />
        )}
        <View style={styles.outstanding}>
          <ThemedText type="small" style={{ color: owed ? theme.income : theme.textSecondary }}>
            Owed to you now: {format(owed)}
          </ThemedText>
          <ThemedText type="small" style={{ color: owe ? theme.expense : theme.textSecondary }}>
            You owe: {format(owe)}
          </ThemedText>
        </View>
      </Card>
    </Pressable>
  );
}

// ---- Cigarettes -----------------------------------------------------------------------------------

type SmokeRow = { smoked_at: string; given_item: string | null };

export function CigarettesMonth({
  monthRows,
  from,
  to,
  prevFrom,
  prevUntil,
  daysElapsed,
  isCurrentMonth,
  format,
}: {
  monthRows: ViewRow[];
  from: string;
  to: string;
  prevFrom: string;
  /** Last month is compared up to (not including) this day. */
  prevUntil: string;
  daysElapsed: number;
  isCurrentMonth: boolean;
  format: (v: number) => string;
}) {
  const { categories, activity } = useFinance();
  const [rows, setRows] = useState<SmokeRow[]>([]);
  const [packs, setPacks] = useState(0);
  const iso = (day: string) => new Date(`${day}T00:00:00`).toISOString();

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      db.from('cig_smokes').select('smoked_at, given_item').gte('smoked_at', iso(prevFrom)).lt('smoked_at', iso(to)),
      db.from('cig_packs').select('packs, bought_on').gte('bought_on', from).lt('bought_on', to),
    ]).then(([s, p]) => {
      if (cancelled) return;
      setRows((s.data as SmokeRow[] | null) ?? []);
      setPacks((p.data ?? []).reduce((n, x) => n + x.packs, 0));
    });
    return () => {
      cancelled = true;
    };
  }, [from, to, prevFrom, activity]);

  const start = iso(from);
  const until = iso(prevUntil);
  const thisMonth = rows.filter((r) => r.smoked_at >= start);
  const smoked = thisMonth.filter((r) => !r.given_item).length;
  const given = thisMonth.length - smoked;
  // Last month, up to the same day when this is the current month.
  const prev = rows.filter((r) => {
    return r.smoked_at < start && r.smoked_at < until && !r.given_item;
  }).length;
  const spent = monthRows
    .filter((r) => isSpending(r) && isCigaretteCategory(categories.find((c) => c.id === rootCategoryId(categories, r.category_id))))
    .reduce((s, r) => s - r.amount_cents, 0);

  if (!smoked && !given && !spent && !packs) return null;
  return (
    <Pressable onPress={() => router.navigate('/health')} accessibilityRole="button">
      <Card style={styles.card}>
        <View style={styles.head}>
          <ThemedText type="smallBold" style={styles.flex}>
            🚬 Cigarettes
          </ThemedText>
          <ThemedText themeColor="textMuted">›</ThemedText>
        </View>
        <View style={styles.tiles}>
          <Mini label="Smoked" value={String(smoked)} extra={<Delta now={smoked} before={prev} showNew={false} />} />
          <Mini label="A day" value={daysElapsed ? (smoked / daysElapsed).toFixed(1) : '—'} />
          <Mini label="Spent" value={format(spent)} />
        </View>
        {prev > 0 && <Line text={`${prev} smoked ${isCurrentMonth ? 'by this day last month' : 'last month'}`} />}
        {packs > 0 && <Line text={`${packs} pack${packs > 1 ? 's' : ''} added to your stash`} />}
        {given > 0 && <Line text={`${given} given away (not counted as smoked)`} />}
        {spent > 0 && smoked > 0 && <Line text={`≈ ${format(Math.round(spent / smoked))} per cigarette smoked`} />}
      </Card>
    </Pressable>
  );
}

// ---- Pieces ---------------------------------------------------------------------------------------

function Mini({ label, value, extra }: { label: string; value: string; extra?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.mini, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="smallBold" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </ThemedText>
      {extra}
    </View>
  );
}

function Line({ text }: { text: string }) {
  return <ThemedText type="small">{text}</ThemedText>;
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  tiles: { flexDirection: 'row', gap: Spacing.two },
  mini: { flex: 1, gap: Spacing.half, padding: Spacing.two, borderRadius: 12 },
  outstanding: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one },
});
