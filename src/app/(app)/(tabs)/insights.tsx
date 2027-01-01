import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BarChart, type Bar } from '@/components/bar-chart';
import { EntryRow } from '@/components/entry-row';
import { CigarettesMonth, Delta, PeopleMonth, TopPayments, WeekdayPattern } from '@/components/insights-extras';
import { MoneyFlows } from '@/components/money-flows';
import { PlanView } from '@/components/plan-view';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Card, Segmented } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useCategoryColor, useTheme } from '@/hooks/use-theme';
import type { Database } from '@/lib/database.types';
import { addDays, formatDay, formatMonth, shortDay, today } from '@/lib/dates';
import { dayLabel, daysBetween, keyOf, monthAt, periodOf, shiftMonth, type Month } from '@/lib/periods';
import { usePlan } from '@/providers/plan-provider';
import { useMoneyFormat, usePrivacy } from '@/providers/privacy-provider';
import { db } from '@/lib/db';
import { rootCategoryId, subcategoriesOf, topCategories, useFinance } from '@/providers/finance-provider';

type ViewRow = Database['public']['Views']['entries']['Row'];
type Mode = 'plan' | 'days' | 'months' | 'flows';
type Slice = { key: string; name: string; icon: string; color: string; value: number; subs?: { key: string; name: string; value: number }[] };

const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/** Insights are built from your balances, so the whole tab stays behind the privacy lock. */
export default function InsightsScreen() {
  const { enabled, locked, unlock } = usePrivacy();
  const theme = useTheme();
  if (enabled && locked) {
    return (
      <Screen title="Insights">
        <Card style={styles.lockedCard}>
          <ThemedText style={styles.lockedIcon}>🙈</ThemedText>
          <ThemedText type="headline">Insights are hidden</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.lockedText}>
            Your plan, trends and charts show how much you have, so they stay hidden with your balances.
          </ThemedText>
          <Pressable onPress={unlock} accessibilityRole="button" style={[styles.unlock, { backgroundColor: theme.accent }]}>
            <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
              Show with Face ID
            </ThemedText>
          </Pressable>
        </Card>
      </Screen>
    );
  }
  return <InsightsContent />;
}

function InsightsContent() {
  const theme = useTheme();
  const colorFor = useCategoryColor();
  const { categories, balances, activity, withCategories } = useFinance();
  const fmt = useMoneyFormat(balances.currency);

  const { starts } = usePlan();
  const todayIso = today();
  const thisMonth = monthAt(starts, todayIso);
  const params = useLocalSearchParams<{ view?: string; at?: string }>();
  const [mode, setMode] = useState<Mode>(params.view === 'plan' ? 'plan' : 'days');
  // A link to ?view=plan&at=<time> (Money's plan card, the quick menu) opens Plan even if Insights is already open.
  const [linkSeen, setLinkSeen] = useState(params.at);
  if (params.at !== linkSeen) {
    setLinkSeen(params.at);
    if (params.view === 'plan') setMode('plan');
  }
  // Null follows the current month.
  const [picked, setPicked] = useState<Month | null>(null);
  const cursor = picked ?? thisMonth;
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [monthRows, setMonthRows] = useState<ViewRow[]>([]);
  const [prevRows, setPrevRows] = useState<ViewRow[]>([]);
  const [yearRows, setYearRows] = useState<Pick<ViewRow, 'amount_cents' | 'occurred_on'>[]>([]);

  const { from, to } = periodOf(starts, cursor);
  const yearFrom = periodOf(starts, shiftMonth(thisMonth, -11)).from;
  const isCurrentMonth = cursor.year === thisMonth.year && cursor.month === thisMonth.month;
  const prev = shiftMonth(cursor, -1);
  const prevRange = periodOf(starts, prev);
  const daysElapsed = daysBetween(from, isCurrentMonth ? addDays(todayIso, 1) : to);
  // The current month is compared with last month up to the same day, so it isn't always "less".
  const shifted = !from.endsWith('-01') || !to.endsWith('-01');
  const sameDay = addDays(prevRange.from, daysElapsed);
  const prevUntil = isCurrentMonth && sameDay < prevRange.to ? sameDay : prevRange.to;

  // Refetch when the month changes or any entry is added/edited (activity changes).
  useEffect(() => {
    let cancelled = false;
    db
      .from('entries')
      .select('*')
      .gte('occurred_on', from)
      .lt('occurred_on', to)
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data }) => !cancelled && setMonthRows(data ?? []));
    return () => {
      cancelled = true;
    };
  }, [from, to, activity]);

  useEffect(() => {
    let cancelled = false;
    db
      .from('entries')
      .select('*')
      .eq('kind', 'expense')
      .is('person_id', null)
      .gte('occurred_on', prevRange.from)
      .lt('occurred_on', prevUntil)
      .then(({ data }) => !cancelled && setPrevRows(data ?? []));
    return () => {
      cancelled = true;
    };
  }, [prevRange.from, prevUntil, activity]);

  const prevStats = useMemo(() => {
    const byCategory = new Map<string | null, number>();
    let spent = 0;
    for (const r of prevRows) {
      spent -= r.amount_cents;
      const root = rootCategoryId(categories, r.category_id);
      byCategory.set(root, (byCategory.get(root) ?? 0) - r.amount_cents);
    }
    return { spent, byCategory };
  }, [prevRows, categories]);
  const prevName = formatMonth(prev.year, prev.month).split(' ')[0];
  const compareLabel = isCurrentMonth ? `vs ${prevName} by this day` : `vs ${prevName}`;

  useEffect(() => {
    let cancelled = false;
    db
      .from('entries')
      .select('amount_cents, occurred_on')
      .eq('kind', 'expense')
      .is('person_id', null)
      .gte('occurred_on', yearFrom)
      .then(({ data }) => !cancelled && setYearRows(data ?? []));
    return () => {
      cancelled = true;
    };
  }, [yearFrom, activity]);

  // ---- Month summary ------------------------------------------------------------
  const stats = useMemo(() => {
    let income = 0;
    let spent = 0;
    let saved = 0;
    const byPot = { card: 0, cash: 0 };
    // Spending rolls up to the top-level category; bySub keeps the exact (sub)category for the breakdown.
    const byCategory = new Map<string | null, number>();
    const bySub = new Map<string, number>();
    const byDay = new Map<string, number>();

    for (const r of monthRows) {
      if (r.person_id) continue;
      const amount = Math.abs(r.amount_cents);
      if (r.kind === 'income') income += amount;
      else if (r.kind === 'transfer') {
        if (r.to_account_kind === 'savings') saved += amount;
        if (r.account_kind === 'savings') saved -= amount;
      } else {
        spent += amount;
        if (r.account_kind === 'card' || r.account_kind === 'cash') byPot[r.account_kind] += amount;
        const root = rootCategoryId(categories, r.category_id);
        byCategory.set(root, (byCategory.get(root) ?? 0) + amount);
        if (r.category_id) bySub.set(r.category_id, (bySub.get(r.category_id) ?? 0) + amount);
        byDay.set(r.occurred_on, (byDay.get(r.occurred_on) ?? 0) + amount);
      }
    }

    const slices: Slice[] = [];
    let other = 0;
    for (const c of topCategories(categories)) {
      const value = byCategory.get(c.id) ?? 0;
      if (!value) continue;
      const children = subcategoriesOf(categories, c.id)
        .map((s) => ({ key: s.id, name: `${s.icon} ${s.name}`, value: bySub.get(s.id) ?? 0 }))
        .filter((s) => s.value > 0);
      const general = bySub.get(c.id) ?? 0;
      const subs = children.length
        ? [...children, ...(general ? [{ key: c.id, name: `${c.icon} ${c.name} (general)`, value: general }] : [])].sort((a, b) => b.value - a.value)
        : undefined;
      if (c.color_slot) slices.push({ key: c.id, name: c.name, icon: c.icon, color: colorFor(c.color_slot), value, subs });
      else other += value;
    }
    slices.sort((a, b) => b.value - a.value);
    if (other) slices.push({ key: 'other', name: 'Other', icon: '•', color: theme.textMuted, value: other });
    const unsorted = byCategory.get(null) ?? 0;
    if (unsorted) slices.push({ key: 'unsorted', name: 'To sort', icon: '❔', color: theme.unsorted, value: unsorted });

    return { income, spent, saved, byPot, slices, unsorted, byDay };
  }, [monthRows, categories, colorFor, theme]);

  // ---- Days chart ---------------------------------------------------------------
  const dayBars: Bar[] = useMemo(
    () =>
      Array.from({ length: daysBetween(from, to) }, (_, i) => {
        const iso = addDays(from, i);
        return { key: iso, value: stats.byDay.get(iso) ?? 0, label: dayLabel(from, i) ?? undefined, disabled: iso > todayIso };
      }),
    [from, to, todayIso, stats.byDay]
  );
  const dailyAverage = daysElapsed ? Math.round(stats.spent / daysElapsed) : 0;

  // ---- Months chart -------------------------------------------------------------
  const monthBars: Bar[] = (() => {
    const totals = new Map<string, number>();
    for (const r of yearRows) {
      const key = keyOf(monthAt(starts, r.occurred_on));
      totals.set(key, (totals.get(key) ?? 0) + Math.abs(r.amount_cents));
    }
    return Array.from({ length: 12 }, (_, i) => {
      const m = shiftMonth(thisMonth, i - 11);
      const key = keyOf(m);
      return { key, value: totals.get(key) ?? 0, label: MONTH_LETTERS[m.month] };
    });
  })();
  const monthsWithSpending = monthBars.filter((b) => b.value > 0);
  const monthlyAverage = monthsWithSpending.length
    ? Math.round(monthsWithSpending.reduce((s, b) => s + b.value, 0) / monthsWithSpending.length)
    : 0;
  const cursorKey = keyOf(cursor);

  // ---- Chart header: shows hovered/selected bar, else the period total ------------
  const focusKey = hovered ?? (mode === 'days' ? selectedDay : cursorKey);
  const header =
    mode === 'days'
      ? focusKey
        ? { label: formatDay(focusKey), value: stats.byDay.get(focusKey) ?? 0 }
        : { label: `Spent in ${formatMonth(cursor.year, cursor.month)}`, value: stats.spent }
      : (() => {
          const bar = monthBars.find((b) => b.key === focusKey);
          const [y, m] = (focusKey ?? cursorKey).split('-').map(Number);
          return { label: formatMonth(y, m - 1), value: bar?.value ?? 0 };
        })();

  const dayEntries = selectedDay ? withCategories(monthRows.filter((r) => r.occurred_on === selectedDay)) : [];
  const sortedShare = stats.spent ? Math.round(((stats.spent - stats.unsorted) / stats.spent) * 100) : 100;

  function goToMonth(next: Month) {
    setPicked(keyOf(next) === keyOf(thisMonth) ? null : next);
    setSelectedDay(null);
  }

  const modes = (
    <Segmented
      options={[
        { value: 'plan', label: 'Plan' },
        { value: 'days', label: 'Days' },
        { value: 'months', label: 'Months' },
        { value: 'flows', label: 'Flows' },
      ]}
      value={mode}
      onChange={(m) => {
        setMode(m);
        setHovered(null);
      }}
    />
  );

  if (mode === 'plan') {
    return (
      <Screen title="Insights">
        {modes}
        <PlanView />
      </Screen>
    );
  }

  return (
    <Screen title="Insights">
      {modes}

      {mode !== 'months' && (
        <View style={styles.monthRow}>
          <MonthArrow label="‹" onPress={() => goToMonth(shiftMonth(cursor, -1))} />
          <ThemedText type="smallBold" style={styles.monthLabel}>
            {formatMonth(cursor.year, cursor.month)}
            {shifted && (
              <ThemedText type="small" themeColor="textSecondary">
                {'\n'}
                {shortDay(from)} – {shortDay(addDays(to, -1))}
              </ThemedText>
            )}
          </ThemedText>
          <MonthArrow label="›" disabled={isCurrentMonth} onPress={() => goToMonth(shiftMonth(cursor, 1))} />
        </View>
      )}

      {mode === 'flows' ? (
        <MoneyFlows from={from} to={to} monthRows={monthRows} />
      ) : (
      <>
      <Card style={styles.chartCard}>
        <View>
          <ThemedText type="small" themeColor="textSecondary">
            {header.label}
          </ThemedText>
          <ThemedText style={styles.headline}>{fmt(header.value)}</ThemedText>
        </View>

        {mode === 'days' ? (
          <BarChart
            bars={dayBars}
            color={theme.accent}
            selectedKey={selectedDay}
            onSelect={setSelectedDay}
            onHover={setHovered}
            reference={{ value: dailyAverage, label: `avg ${fmt(dailyAverage)}/day` }}
            formatValue={fmt}
          />
        ) : (
          <BarChart
            bars={monthBars}
            color={theme.accent}
            selectedKey={cursorKey}
            onSelect={(key) => {
              if (!key) return;
              const [y, m] = key.split('-').map(Number);
              goToMonth({ year: y, month: m - 1 });
            }}
            onHover={setHovered}
            reference={{ value: monthlyAverage, label: `avg ${fmt(monthlyAverage)}/month` }}
            formatValue={fmt}
          />
        )}
        <ThemedText type="small" themeColor="textMuted">
          {mode === 'days' ? 'Tap a day to see what you spent.' : 'Tap a month to see its breakdown below.'}
        </ThemedText>
      </Card>

      {mode === 'days' && selectedDay && (
        <Card style={styles.list}>
          <ThemedText type="smallBold">{formatDay(selectedDay)}</ThemedText>
          {dayEntries.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              Nothing recorded this day.
            </ThemedText>
          ) : (
            dayEntries.map((e) => (
              <EntryRow
                key={e.id}
                entry={e}
                onPress={() => router.push({ pathname: '/edit/[id]', params: { id: e.id } })}
              />
            ))
          )}
        </Card>
      )}

      {mode === 'months' && (
        <ThemedText type="smallBold" style={[styles.capitalize, styles.sectionLabel]}>
          {formatMonth(cursor.year, cursor.month)}
        </ThemedText>
      )}

      <View style={styles.tiles}>
        <StatTile label="In" value={`+${fmt(stats.income)}`} />
        <StatTile label="Spent" value={`−${fmt(stats.spent)}`} extra={<Delta now={stats.spent} before={prevStats.spent} showNew={false} />} />
        <StatTile label="🐷 Saved" value={`${stats.saved < 0 ? '−' : '+'}${fmt(Math.abs(stats.saved))}`} />
      </View>

      {stats.spent > 0 && (
        <Card style={styles.breakdown}>
          <ThemedText type="smallBold">Paid with</ThemedText>
          <SplitBar
            parts={[
              { key: 'card', label: '💳 Card', value: stats.byPot.card, color: theme.accent },
              { key: 'cash', label: '💰 Cash', value: stats.byPot.cash, color: theme.income },
            ]}
            format={fmt}
          />

          <ThemedText type="smallBold" style={styles.breakdownTitle}>
            By category
          </ThemedText>
          <ThemedText type="small" themeColor="textMuted">
            Changes are {compareLabel}.
          </ThemedText>
          {stats.slices.map((s) => (
            <CategoryBar
              key={s.key}
              slice={s}
              share={s.value / stats.spent}
              amount={fmt(s.value)}
              format={fmt}
              delta={
                s.key === 'other' || s.key === 'unsorted' ? null : (
                  <Delta now={s.value} before={prevStats.byCategory.get(s.key) ?? 0} format={fmt} />
                )
              }
            />
          ))}

          <View style={[styles.sortedBar, { backgroundColor: theme.backgroundElement }]}>
            <View style={[styles.sortedFill, { width: `${sortedShare}%`, backgroundColor: theme.income }]} />
          </View>
          <View style={styles.sortedRow}>
            <ThemedText type="small" themeColor="textSecondary">
              {sortedShare}% of spending categorized
            </ThemedText>
            {stats.unsorted > 0 && (
              <Pressable onPress={() => router.navigate('/')} hitSlop={8}>
                <ThemedText type="smallBold" style={{ color: theme.accent }}>
                  Sort now →
                </ThemedText>
              </Pressable>
            )}
          </View>
        </Card>
      )}

      {prevStats.spent > 0 && (
        <ThemedText type="small" themeColor="textMuted" style={styles.note}>
          Spending {compareLabel}: {fmt(prevStats.spent)} then, {fmt(stats.spent)} now.
        </ThemedText>
      )}
      <TopPayments monthRows={monthRows} />
      <WeekdayPattern monthRows={monthRows} from={from} lastDay={daysElapsed} format={fmt} />
      <PeopleMonth from={from} to={to} format={fmt} />
      <CigarettesMonth
        monthRows={monthRows}
        from={from}
        to={to}
        prevFrom={prevRange.from}
        prevUntil={prevUntil}
        daysElapsed={daysElapsed}
        isCurrentMonth={isCurrentMonth}
        format={fmt}
      />
      </>
      )}
    </Screen>
  );
}

function MonthArrow({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label === '‹' ? 'Previous month' : 'Next month'}
      style={[styles.arrow, { backgroundColor: theme.backgroundElement }, disabled && styles.disabled]}>
      <ThemedText type="smallBold">{label}</ThemedText>
    </Pressable>
  );
}

function StatTile({ label, value, extra }: { label: string; value: string; extra?: ReactNode }) {
  return (
    <Card style={styles.tile}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="smallBold" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </ThemedText>
      {extra}
    </Card>
  );
}

/** Two-part horizontal bar with labels and amounts underneath. */
function SplitBar({
  parts,
  format,
}: {
  parts: { key: string; label: string; value: number; color: string }[];
  format: (v: number) => string;
}) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <View style={styles.split}>
      <View style={styles.splitTrack}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <View key={p.key} style={{ flex: p.value / total, backgroundColor: p.color, height: 10, borderRadius: 4 }} />
          ))}
      </View>
      <View style={styles.splitLegend}>
        {parts.map((p) => (
          <View key={p.key} style={styles.splitItem}>
            <View style={[styles.swatch, { backgroundColor: p.color }]} />
            <ThemedText type="small">
              {p.label} · {format(p.value)} ({Math.round((p.value / total) * 100)}%)
            </ThemedText>
          </View>
        ))}
      </View>
    </View>
  );
}

function CategoryBar({
  slice,
  share,
  amount,
  format,
  delta,
}: {
  slice: Slice;
  share: number;
  amount: string;
  format: (v: number) => string;
  delta?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={styles.categoryRow}>
      <View style={styles.categoryTop}>
        <ThemedText type="small" style={styles.categoryName} numberOfLines={1}>
          {slice.icon} {slice.name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.pct}>
          {Math.round(share * 100)}%
        </ThemedText>
        <ThemedText type="smallBold" style={styles.categoryAmount}>
          {amount}
        </ThemedText>
      </View>
      <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
        <View style={[styles.bar, { width: `${Math.max(share * 100, 1)}%`, backgroundColor: slice.color }]} />
      </View>
      {delta && <View style={styles.deltaRow}>{delta}</View>}
      {slice.subs?.map((s) => (
        <View key={s.key} style={styles.subRow}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.categoryName} numberOfLines={1}>
            {s.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.categoryAmount}>
            {format(s.value)}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  lockedCard: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.five },
  lockedIcon: { fontSize: 40, lineHeight: 48 },
  lockedText: { textAlign: 'center' },
  unlock: { borderRadius: 999, paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, marginTop: Spacing.two },
  capitalize: { textTransform: 'capitalize' },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  monthLabel: { flex: 1, textAlign: 'center', fontSize: 17, textTransform: 'capitalize' },
  arrow: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.3 },
  chartCard: { gap: Spacing.three },
  headline: { fontSize: 28, lineHeight: 34, fontWeight: 700, fontVariant: ['tabular-nums'] },
  list: { paddingVertical: Spacing.three, gap: Spacing.one },
  sectionLabel: { paddingHorizontal: Spacing.one, fontSize: 17 },
  tiles: { flexDirection: 'row', gap: Spacing.two },
  tile: { flex: 1, gap: Spacing.half, paddingVertical: Spacing.two },
  breakdown: { gap: Spacing.two },
  breakdownTitle: { marginTop: Spacing.two },
  split: { gap: Spacing.two },
  splitTrack: { flexDirection: 'row', gap: 2 },
  splitLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  splitItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  categoryRow: { gap: Spacing.one, paddingVertical: Spacing.one },
  categoryTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  categoryName: { flex: 1 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingLeft: Spacing.three },
  pct: { width: 40, textAlign: 'right', fontVariant: ['tabular-nums'] },
  categoryAmount: { minWidth: 80, textAlign: 'right', fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  sortedBar: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: Spacing.two },
  sortedFill: { height: 8, borderRadius: Radius.small },
  deltaRow: { alignItems: 'flex-end' },
  note: { textAlign: 'center' },
  sortedRow: { flexDirection: 'row', justifyContent: 'space-between' },
});
