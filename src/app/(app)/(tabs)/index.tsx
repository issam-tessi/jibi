import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { BalanceCard } from '@/components/balance-card';
import { EntryRow } from '@/components/entry-row';
import { ProfileButton } from '@/components/profile-button';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Card, ProgressBar, SectionTitle } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { monthRange, toISODate, today, weekStart } from '@/lib/dates';
import { db } from '@/lib/db';
import { formatMoney } from '@/lib/money';
import { PRAYERS, cityById, formatCountdown, nextPrayer } from '@/lib/prayer-times';
import { useCigarettes } from '@/providers/cigarette-provider';
import { useFinance, type Entry } from '@/providers/finance-provider';
import { useGym } from '@/providers/gym-provider';
import { usePreferences } from '@/providers/preferences-provider';
import { usePrayers } from '@/providers/prayer-provider';
import { MASKED, usePrivacy } from '@/providers/privacy-provider';

type EntryType = 'income' | 'expense' | 'transfer';

/** Summary: today at a glance across money, prayer, gym and smoking, like the Health app's Summary tab. */
export default function SummaryScreen() {
  const { activity, unsorted } = useFinance();
  const openEntry = (e: Entry) => router.push({ pathname: '/edit/[id]', params: { id: e.id } });
  const date = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <Screen title="Summary" subtitle={date} right={<ProfileButton />}>
      <BalanceCard />
      <QuickActions />

      {unsorted.length > 0 && (
        <Pressable
          onPress={() => router.push('/money')}
          accessibilityRole="button"
          style={({ pressed }) => pressed && styles.pressed}>
          <Card style={styles.notice}>
            <ThemedText style={styles.noticeIcon}>🏷️</ThemedText>
            <View style={styles.flex}>
              <ThemedText type="headline">
                {unsorted.length} payment{unsorted.length === 1 ? '' : 's'} to sort
              </ThemedText>
              <ThemedText type="label">Give them a category so your insights stay accurate.</ThemedText>
            </View>
            <Chevron />
          </Card>
        </Pressable>
      )}

      <SectionTitle title="Today" />
      <View style={styles.grid}>
        <PrayerTile />
        <GymTile />
        <SpentTile />
        <SmokingTile />
      </View>

      <SectionTitle title="Recent Activity" right={<SeeAll href="/money" />} />
      <Card style={styles.list}>
        {activity.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            Nothing yet. Tap Add Money to set your starting balance.
          </ThemedText>
        ) : (
          activity.slice(0, 4).map((e) => <EntryRow key={e.id} entry={e} onPress={() => openEntry(e)} />)
        )}
      </Card>
    </Screen>
  );
}

function QuickActions() {
  const theme = useTheme();
  const actions: { type: EntryType; glyph: string; label: string; tint: string }[] = [
    { type: 'income', glyph: '+', label: 'Add Money', tint: theme.income },
    { type: 'expense', glyph: '−', label: 'Payment', tint: theme.expense },
    { type: 'transfer', glyph: '⇄', label: 'Move', tint: theme.savings },
  ];
  return (
    <View style={styles.actions}>
      {actions.map((a) => (
        <Pressable
          key={a.type}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          onPress={() => router.push({ pathname: '/entry', params: { type: a.type } })}
          style={({ pressed }) => [styles.action, { backgroundColor: theme.card }, pressed && styles.pressed]}>
          <View style={[styles.actionIcon, { backgroundColor: a.tint }]}>
            <ThemedText style={styles.actionGlyph}>{a.glyph}</ThemedText>
          </View>
          <ThemedText type="label" themeColor="text" style={styles.actionLabel}>
            {a.label}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

/** Health-style highlight tile: tinted title row with a chevron, big rounded value, then a detail line. */
function Tile({
  title,
  icon,
  tint,
  href,
  value,
  unit,
  detail,
  children,
}: {
  title: string;
  icon: string;
  tint: string;
  href: Href;
  value: string;
  unit?: string;
  detail?: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push(href)}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${value}${unit ? ` ${unit}` : ''}${detail ? `, ${detail}` : ''}`}
      style={({ pressed }) => [styles.tile, { backgroundColor: theme.card }, pressed && styles.pressed]}>
      <View style={styles.tileHeader}>
        <ThemedText type="smallBold" style={[styles.flex, { color: tint }]} numberOfLines={1}>
          {icon} {title}
        </ThemedText>
        <Chevron />
      </View>
      <View style={styles.tileBody}>
        <View style={styles.flex}>
          <ThemedText style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
            {value}
            {unit && <ThemedText type="small" themeColor="textSecondary">{` ${unit}`}</ThemedText>}
          </ThemedText>
          {detail && (
            <ThemedText type="label" numberOfLines={2}>
              {detail}
            </ThemedText>
          )}
        </View>
        {children}
      </View>
    </Pressable>
  );
}

function PrayerTile() {
  const { logs } = usePrayers();
  const { prayerCity } = usePreferences();
  const city = cityById(prayerCity);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const { prayer, minutes } = nextPrayer(now, city.lat, city.lng);
  const day = today();
  const done = PRAYERS.filter((p) => {
    const s = logs.find((l) => l.day === day && l.prayer === p.key)?.status;
    return s && s !== 'missed';
  }).length;
  const tint = '#5856d6';
  return (
    <Tile
      title="Prayer"
      icon="🌙"
      tint={tint}
      href="/prayer"
      value={`${done}`}
      unit="of 5"
      detail={`${prayer.name} in ${formatCountdown(minutes)}`}>
      <Ring progress={done / 5} color={tint} />
    </Tile>
  );
}

function GymTile() {
  const { visits } = useGym();
  const { weekStart: startsOn, gymGoal } = usePreferences();
  const thisWeek = weekStart(today(), startsOn);
  const done = visits.filter((v) => weekStart(toISODate(new Date(v.visited_at)), startsOn) === thisWeek).length;
  const tint = '#ff9500';
  return (
    <Tile
      title="Gym"
      icon="🏋️"
      tint={tint}
      href="/health?section=gym"
      value={`${done}`}
      unit={`of ${gymGoal}`}
      detail={done >= gymGoal ? 'Weekly goal reached' : 'visits this week'}>
      <Ring progress={done / gymGoal} color={tint} />
    </Tile>
  );
}

function SpentTile() {
  const theme = useTheme();
  const { balances, activity } = useFinance();
  const { locked } = usePrivacy();
  const [spent, setSpent] = useState<number | null>(null);
  const now = new Date();
  const { from, to } = monthRange(now.getFullYear(), now.getMonth());
  useEffect(() => {
    let cancelled = false;
    db
      .from('entries')
      .select('*')
      .gte('occurred_on', from)
      .lt('occurred_on', to)
      .then(({ data }) => {
        if (cancelled) return;
        setSpent((data ?? []).filter((e) => e.kind === 'expense').reduce((s, e) => s - (e.amount_cents ?? 0), 0));
      });
    return () => {
      cancelled = true;
    };
  }, [from, to, activity]);
  const month = now.toLocaleDateString(undefined, { month: 'long' });
  return (
    <Tile
      title="Spent"
      icon="💸"
      tint={theme.expense}
      href="/money"
      value={locked ? MASKED : spent === null ? '—' : formatMoney(spent, balances.currency)}
      detail={`in ${month}`}
    />
  );
}

function SmokingTile() {
  const { smokes, stock } = useCigarettes();
  const day = today();
  const n = smokes.filter((s) => toISODate(new Date(s.smoked_at)) === day).length;
  const left = Object.values(stock).reduce((s, v) => s + Math.max(0, v), 0);
  return (
    <Tile
      title="Smoking"
      icon="🚬"
      tint="#8e8e93"
      href="/health?section=smoking"
      value={`${n}`}
      unit="today"
      detail={`${left} left in your stash`}>
      {left > 0 && <ProgressBar value={Math.min(1, left / 20)} color="#8e8e93" style={styles.stash} />}
    </Tile>
  );
}

/** Small activity ring, as in Apple Fitness. */
function Ring({ progress, color }: { progress: number; color: string }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  return (
    <Svg width={44} height={44} viewBox="0 0 44 44">
      <Circle cx="22" cy="22" r={r} stroke={color} strokeOpacity={0.2} strokeWidth="6" fill="none" />
      {p > 0 && (
        <Circle
          cx="22"
          cy="22"
          r={r}
          stroke={color}
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * p} ${c}`}
          transform="rotate(-90 22 22)"
        />
      )}
    </Svg>
  );
}

function Chevron() {
  const theme = useTheme();
  return <ThemedText style={[styles.chevron, { color: theme.textMuted }]}>›</ThemedText>;
}

function SeeAll({ href }: { href: Href }) {
  const theme = useTheme();
  return (
    <Pressable onPress={() => router.push(href)} hitSlop={8} accessibilityRole="button">
      <ThemedText style={{ color: theme.accent }}>See All</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  actions: { flexDirection: 'row', gap: Spacing.two + Spacing.one },
  action: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    borderRadius: Radius.large,
    borderCurve: 'continuous',
  },
  actionIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  actionGlyph: { color: '#ffffff', fontSize: 22, lineHeight: 26, fontWeight: 600 },
  actionLabel: { fontWeight: 600 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  noticeIcon: { fontSize: 24, lineHeight: 30 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two + Spacing.one },
  tile: {
    flexBasis: '46%',
    flexGrow: 1,
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.large,
    borderCurve: 'continuous',
  },
  tileHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  tileBody: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  tileValue: { fontSize: 28, lineHeight: 34, fontWeight: 700, fontFamily: Fonts.rounded, fontVariant: ['tabular-nums'] },
  stash: { width: 44, marginBottom: 6 },
  chevron: { fontSize: 20, lineHeight: 22, fontWeight: 600 },
  list: { paddingVertical: Spacing.two },
});
