import * as Haptics from 'expo-haptics';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { FireField, Flame, Glow } from '@/components/fire';

import { useStatusColors, STATUSES } from '@/components/modules/prayer-module';
import { BottomSheet } from '@/components/bottom-sheet';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addDays, today, toISODate } from '@/lib/dates';
import { between, dayRange, standing } from '@/lib/food';
import { brandById } from '@/lib/cigarettes';
import type { PrayerName } from '@/lib/database.types';
import { PRAYERS, cityById, prayerTimes } from '@/lib/prayer-times';
import { useCigarettes } from '@/providers/cigarette-provider';
import { usePeople } from '@/providers/people-provider';
import { useFinance } from '@/providers/finance-provider';
import { dayOfMeal, useFood } from '@/providers/food-provider';
import { useGym } from '@/providers/gym-provider';
import { useMoneyFormat } from '@/providers/privacy-provider';
import { usePlan } from '@/providers/plan-provider';
import { usePreferences } from '@/providers/preferences-provider';
import { usePrayers } from '@/providers/prayer-provider';
import { useSession } from '@/providers/session-provider';
import { useNow } from '@/hooks/use-now';
import { formatDuration } from '@/lib/workouts';
import { isIncome, isSpending } from '@/lib/people';

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Leaves the menu for another sheet (entry, smoke, workout). */
const openSheet = (href: Href) => router.replace(href);
/** Closes the menu and lands on a tab. */
const openTab = (href: Href) => router.dismissTo(href);

/** "3 min ago", "2 h ago", "yesterday". */
function ago(iso: string) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  return h < 48 ? 'yesterday' : `${Math.floor(h / 24)} days ago`;
}

/**
 * The middle button's menu: a few big buttons for the things you do on the spot (pay for something, smoke,
 * pray, the gym) plus Settings. Planning and managing live in their tabs, not here.
 */
export default function QuickMenu() {
  // Lighting one up sets the whole menu on fire for a moment.
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    if (!burst) return;
    const t = setTimeout(() => setBurst(0), 3200);
    return () => clearTimeout(t);
  }, [burst]);
  return (
    <BottomSheet title="Quick">
      {burst > 0 && (
        <View pointerEvents="none" style={styles.burst}>
          <Glow />
          <FireField key={burst} embers={26} smoke={8} seed={burst} />
          <View style={styles.flames}>
            {[30, 44, 36, 52, 40, 48, 32].map((size, i) => (
              <Flame key={i} size={size} seed={i + burst} />
            ))}
          </View>
        </View>
      )}
      <PayBlock />
      <View style={[styles.row, styles.mid]}>
        <SmokeBlock onLit={() => setBurst((b) => b + 1)} />
        <PrayerBlock />
      </View>
      <View style={[styles.row, styles.mid]}>
        <GymBlock />
        <Block color="#8E8E93" emoji="⚙️" title="Settings" detail="Categories, privacy, your profile" onPress={() => openTab('/settings')} />
      </View>
      <FoodBlock />
      <PeopleBlock />
    </BottomSheet>
  );
}

/** Food: about what you've eaten today, and the room left. */
function FoodBlock() {
  const { meals, profile } = useFood();
  const eaten = meals.filter((m) => dayOfMeal(m) === today());
  const { low, high } = dayRange(eaten);
  const sofar = eaten.length ? `${between(low, high)} kcal` : 'Nothing yet';
  const detail = profile ? `${sofar} · ${standing(eaten.reduce((s, m) => s + m.kcal, 0), profile.kcal, true).toLowerCase()}` : eaten.length ? `${sofar} today` : 'Calories and meals';
  return <Block slim color="#1F7A35" emoji="🥗" title="Food" detail={detail} onPress={() => openTab({ pathname: '/health', params: { section: 'food', at: String(Date.now()) } })} />;
}

/** People: who owes what, one tap from lending or sharing. */
function PeopleBlock() {
  const { people } = usePeople();
  const { balances } = useFinance();
  const fmt = useMoneyFormat(balances.currency);
  const owed = people.reduce((s, p) => s + Math.max(0, p.money), 0);
  const owe = people.reduce((s, p) => s + Math.max(0, -p.money), 0);
  const detail = [owed > 0 && `owed ${fmt(owed)}`, owe > 0 && `you owe ${fmt(owe)}`].filter(Boolean).join(' · ');
  return <Block slim color="#5E5CE6" emoji="👥" title="People" detail={detail || 'Lend, borrow, share cigarettes'} onPress={() => openSheet('/people')} />;
}

/** One big tappable block: tinted background, a large faded emoji in the corner, title, a big value and a line of detail. */
function Block({
  color,
  emoji,
  title,
  value,
  detail,
  badge,
  onPress,
  onLongPress,
  disabled,
  slim,
  style,
  children,
  overlay,
  detailLines = 2,
  valueNote,
}: {
  overlay?: ReactNode;
  detailLines?: number;
  /** Small text after the big value ("since the last"). */
  valueNote?: string;
  color: string;
  emoji: string;
  title: string;
  value?: string;
  detail?: string;
  badge?: string;
  onPress: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  slim?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={[title, value, detail, badge].filter(Boolean).join(', ')}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.block,
        slim && styles.blockSlim,
        { backgroundColor: color + '24', borderColor: color + '55' },
        pressed && styles.pressed,
        style,
      ]}>
      {overlay}
      <ThemedText style={[styles.watermark, slim && styles.watermarkSlim]} accessible={false}>
        {emoji}
      </ThemedText>
      <View style={styles.blockTop}>
        <ThemedText type="headline" style={styles.flex} numberOfLines={1}>
          {slim ? `${emoji}  ${title}` : title}
        </ThemedText>
        {badge && (
          <View style={[styles.badge, { backgroundColor: color }]}>
            <ThemedText type="smallBold" style={styles.badgeText} numberOfLines={1}>
              {badge}
            </ThemedText>
          </View>
        )}
        {slim && <ThemedText themeColor="textSecondary">›</ThemedText>}
      </View>
      {!slim && <View style={styles.flex} />}
      {value !== undefined && (
        <View style={styles.valueRow}>
          <ThemedText style={[styles.value, styles.shrink, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {value}
          </ThemedText>
          {valueNote && (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.noShrink}>
              {valueNote}
            </ThemedText>
          )}
        </View>
      )}
      {detail && (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={detailLines} style={styles.noShrink}>
          {detail}
        </ThemedText>
      )}
      {children}
    </Pressable>
  );
}

/** Pay for something (the big one), with money coming in fused into the same block. */
function PayBlock() {
  const theme = useTheme();
  const { balances, activity } = useFinance();
  const { plan } = usePlan();
  const fmtSpent = useMoneyFormat(balances.currency, { spending: true });
  const day = today();
  // Today's spending and today's budget always show, even while balances are hidden.
  // Payments are stored as negative amounts.
  const spent = activity.filter((e) => isSpending(e) && e.occurred_on === day).reduce((s, e) => s - e.amount_cents, 0);
  const left = plan ? plan.todayBudget - plan.spentToday : null;
  const lastPay = activity.find(isSpending);

  return (
    <View style={[styles.row, styles.tall]}>
      <Block
        color={theme.expense}
        emoji="💸"
        title="Pay for something"
        value={fmtSpent(spent)}
        detail={
          plan
            ? left! >= 0
              ? `spent today · ${fmtSpent(left!)} left of ${fmtSpent(plan.todayBudget)}`
              : `spent today · ${fmtSpent(-left!)} over ${fmtSpent(plan.todayBudget)}`
            : 'spent today'
        }
        detailLines={1}
        onPress={() => openSheet({ pathname: '/entry', params: { type: 'expense' } })}>
        <View style={styles.payFoot}>
        <Pressable
          onPress={() => openSheet({ pathname: '/entry', params: { type: 'income' } })}
          accessibilityRole="button"
          accessibilityLabel="Add money"
          hitSlop={6}
          style={({ pressed }) => [styles.fused, { backgroundColor: theme.income + '33', borderColor: theme.income }, pressed && styles.pressed]}>
          <ThemedText type="smallBold" style={{ color: theme.income }}>
            ＋ Money came in
          </ThemedText>
        </Pressable>
        {lastPay && (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2} style={styles.flex}>
            Last: {lastPay.category ? `${lastPay.category.icon} ${lastPay.category.name}` : '❔ To sort'} · {fmtSpent(-lastPay.amount_cents)} ·{' '}
            {lastPay.occurred_on === day ? ago(lastPay.created_at) : lastPay.occurred_on === addDays(day, -1) ? 'yesterday' : lastPay.occurred_on.slice(5).split('-').reverse().join('/')}
          </ThemedText>
        )}
        </View>
      </Block>
    </View>
  );
}

/**
 * Smoke one, right here: tap logs a cigarette (no other screen), the tile and the menu catch fire, and
 * an Undo pill stays for a few seconds. Hold for the full smoke screen (brand, mood, note).
 */
function SmokeBlock({ onLit }: { onLit: () => void }) {
  const { stock, smokes, smokeNow, deleteSmoke } = useCigarettes();
  const now = useNow(30_000);
  const owned = Object.entries(stock).filter(([, n]) => n > 0).map(([b]) => b);
  const left = owned.reduce((s, b) => s + stock[b], 0);
  const day = today();
  const todays = smokes.filter((s) => toISODate(new Date(s.smoked_at)) === day);
  // Yesterday up to this time of day, to see if today is heavier.
  const yesterdayByNow = smokes.filter((s) => {
    const t = new Date(s.smoked_at).getTime();
    return toISODate(new Date(s.smoked_at)) === addDays(day, -1) && t <= now - 86_400_000;
  }).length;
  const last = smokes[0];
  // Brand: what you smoked last if you still have it, else what's in the stash. Tap the pill to switch.
  const [picked, setPicked] = useState<string | null>(null);
  const brand = picked && stock[picked] > 0 ? picked : last && stock[last.brand] > 0 ? last.brand : owned[0];
  const [lit, setLit] = useState<{ id: string | null; at: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!lit) return;
    const t = setTimeout(() => setLit(null), 6000);
    return () => clearTimeout(t);
  }, [lit]);

  async function light() {
    if (!left || !brand) return openSheet('/smoke');
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setLit({ id: null, at: Date.now() });
    onLit();
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const { id, error: err } = await smokeNow(brand);
    busy.current = false;
    if (err) {
      setLit(null);
      return setError(err);
    }
    setLit({ id, at: Date.now() });
  }

  async function undo() {
    if (!lit?.id) return;
    const id = lit.id;
    setLit(null);
    const err = await deleteSmoke(id);
    if (err) setError(err);
  }

  const since = last ? sinceText(now - new Date(last.smoked_at).getTime()) : null;
  const brandName = brand ? brandById(brand).name : null;

  return (
    <Block
      color="#E8833A"
      emoji="🚬"
      title={!left ? 'Out of smokes' : lit ? '🔥 Lit!' : 'Smoke one'}
      value={lit ? `#${todays.length}` : since ?? '—'}
      valueNote={lit ? 'today' : since ? 'ago' : undefined}
      detail={error ? 'Couldn’t log it, try again' : !left ? 'Tap to buy a pack' : undefined}
      detailLines={1}
      badge={left > 0 && left <= 5 ? `${left} left` : undefined}
      onPress={light}
      onLongPress={() => openSheet('/smoke')}
      overlay={
        lit ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Glow />
            <FireField key={lit.at} embers={14} smoke={4} seed={lit.at % 97} />
            <Flame size={34} style={styles.tileFlame} seed={3} />
          </View>
        ) : null
      }
      style={styles.flex}>
      {left > 0 && !error && (
        <View style={styles.smokeLine}>
          <TodayTicks count={todays.length} />
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.flex}>
            {lit ? `${left} left` : `${todays.length} today${yesterdayByNow ? ` · ${yesterdayByNow} yday` : ''}`}
          </ThemedText>
        </View>
      )}
      <View style={styles.smokeFoot}>
      {left > 0 && (
        <View style={styles.pills}>
          {lit?.id ? (
            <Pill label="↩︎ Undo" onPress={undo} />
          ) : (
            brandName && (
              <Pill
                label={`${brandName} · ${stock[brand!]}${owned.length > 1 ? ' ⇄' : ''}`}
                onPress={owned.length > 1 ? () => setPicked(owned[(owned.indexOf(brand!) + 1) % owned.length]) : undefined}
              />
            )
          )}
        </View>
      )}
      </View>
    </Block>
  );
}

/** Today's cigarettes as little sticks (a "+N" after 8). */
function TodayTicks({ count }: { count: number }) {
  if (!count) return null;
  const shown = Math.min(count, 8);
  return (
    <View style={styles.ticks} accessibilityLabel={`${count} today`}>
      {Array.from({ length: shown }, (_, i) => (
        <View key={i} style={styles.tick}>
          <View style={styles.tickFilter} />
        </View>
      ))}
      {count > shown && (
        <ThemedText type="small" themeColor="textSecondary">
          +{count - shown}
        </ThemedText>
      )}
    </View>
  );
}

/** A small rounded button inside a block (its own tap, not the block's). */
function Pill({ label, onPress, color }: { label: string; onPress?: () => void; color?: string }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={6}
      accessibilityRole="button"
      style={({ pressed }) => [styles.pill, { backgroundColor: theme.background + 'CC', borderColor: color ?? theme.backgroundSelected }, pressed && styles.pressed]}>
      <ThemedText type="smallBold" style={{ fontSize: 12, color: color ?? theme.text }} numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** "12m", "1h05", "2d". */
function sinceText(ms: number) {
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 60) return `${min}m`;
  if (min < 48 * 60) return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
  return `${Math.floor(min / 1440)}d`;
}

/**
 * Today's five prayers at a glance. Tap logs the one that's due "on time" right here (with Undo for a few
 * seconds); once it's logged, tap opens the prayer tab. Hold always opens the tab.
 */
function PrayerBlock() {
  const colors = useStatusColors();
  const theme = useTheme();
  const { logs, mark } = usePrayers();
  const { prayerCity } = usePreferences();
  const city = cityById(prayerCity);
  const [error, setError] = useState(false);
  const [justLogged, setJustLogged] = useState<PrayerName | null>(null);
  useNow(60_000);

  useEffect(() => {
    if (!justLogged) return;
    const t = setTimeout(() => setJustLogged(null), 6000);
    return () => clearTimeout(t);
  }, [justLogged]);

  const now = new Date();
  const day = today();
  const times = prayerTimes(now, city.lat, city.lng);
  const due = [...PRAYERS].reverse().find((p) => times[p.key] <= now);
  const next = PRAYERS.find((p) => times[p.key] > now);
  const statusOf = (key: string) => logs.find((l) => l.day === day && l.prayer === key)?.status;
  const status = due ? statusOf(due.key) : undefined;
  const statusInfo = STATUSES.find((s) => s.value === status);
  const done = PRAYERS.filter((p) => statusOf(p.key) && statusOf(p.key) !== 'missed').length;

  async function tap() {
    if (!due || status) return openTab('/prayer');
    const err = await mark(day, due.key, 'ontime');
    setError(!!err);
    if (!err) {
      setJustLogged(due.key);
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }
  async function undo() {
    if (!justLogged) return;
    const key = justLogged;
    setJustLogged(null);
    setError(!!(await mark(day, key, null)));
  }

  return (
    <Block
      color={status ? colors[status] : '#6D5DFC'}
      emoji="🕌"
      title={due ? due.name : 'Prayer'}
      value={due ? due.arabic : next ? hhmm(times[next.key]) : '—'}
      badge={statusInfo ? `${statusInfo.icon} ${statusInfo.label}` : due ? 'Not logged' : undefined}
      detail={
        error
          ? 'Couldn’t save, try again'
          : due && !status
            ? 'Tap to log on time'
            : next
              ? `Next: ${next.name} at ${hhmm(times[next.key])}`
              : `${done}/5 prayed today`
      }
      detailLines={1}
      onPress={tap}
      onLongPress={() => openTab('/prayer')}
      style={styles.flex}>
      <View style={styles.dots} accessibilityLabel={`${done} of 5 prayed today`}>
        {PRAYERS.map((p) => {
          const st = statusOf(p.key);
          const isDue = p.key === due?.key;
          return (
            <View
              key={p.key}
              style={[
                styles.dot,
                st ? { backgroundColor: colors[st], borderColor: colors[st] } : { borderColor: isDue ? theme.text : theme.textMuted },
                isDue && styles.dotDue,
              ]}
            />
          );
        })}
      </View>
      {justLogged && (
        <View style={styles.pills}>
          <Pill label="↩︎ Undo" onPress={undo} />
        </View>
      )}
    </Block>
  );
}

/** Live session: the running clock (tap to jump back in); otherwise start one. */
function GymBlock() {
  const theme = useTheme();
  const { visits } = useGym();
  const { active } = useSession();
  const now = useNow(1000, !!active);
  const day = today();
  const month = day.slice(0, 7);
  const atGymToday = visits.some((v) => toISODate(new Date(v.visited_at)) === day);
  const thisMonth = visits.filter((v) => toISODate(new Date(v.visited_at)).startsWith(month)).length;

  if (active) {
    const sets = active.exercises.reduce((n, e) => n + e.sets.length, 0);
    return (
      <Block
        color="#FF3B30"
        emoji="⏱️"
        title="● Session live"
        value={formatDuration(now - new Date(active.startedAt).getTime())}
        detail={`${sets} sets · tap to continue`}
        onPress={() => openSheet('/session')}
        style={styles.flex}
      />
    );
  }
  // This week, Monday first.
  const monday = addDays(day, -((new Date().getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const visitDays = new Set(visits.map((v) => toISODate(new Date(v.visited_at))));
  const last = visits.reduce<(typeof visits)[number] | null>((a, v) => (!a || v.visited_at > a.visited_at ? v : a), null);
  const lastDay = last ? toISODate(new Date(last.visited_at)) : null;
  const lastText = !last
    ? ''
    : `${last.workout ? `${last.workout} · ` : ''}${lastDay === day ? 'today' : lastDay === addDays(day, -1) ? 'yesterday' : `${Math.round((new Date(day).getTime() - new Date(lastDay!).getTime()) / 86_400_000)} days ago`}`;
  return (
    <Block
      color={atGymToday ? theme.income : '#5E5CE6'}
      emoji="💪"
      title="Start session"
      value={`${week.filter((d) => visitDays.has(d)).length}/7`}
      valueNote="this week"
      detail={lastText ? `Last: ${lastText}` : 'No sessions yet'}
      detailLines={1}
      onPress={() => openSheet('/session')}
      style={styles.flex}>
      <View style={styles.dots}>
        {week.map((d, i) => (
          <View
            key={d}
            accessibilityLabel={`${'MTWTFSS'[i]}${visitDays.has(d) ? ' trained' : ''}`}
            style={[
              styles.dot,
              visitDays.has(d) ? { backgroundColor: theme.income, borderColor: theme.income } : { borderColor: d === day ? theme.text : theme.textMuted },
              d === day && styles.dotDue,
            ]}
          />
        ))}
      </View>
    </Block>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.two },
  column: { flex: 1, gap: Spacing.two },
  wide: { flex: 1.4 },
  // Rows share the sheet's height by weight, so the whole board fits on screen without scrolling.
  tall: { flex: 1.5 },
  mid: { flex: 1.5 },
  fused: { alignSelf: 'flex-start', borderRadius: 999, borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  block: {
    flex: 1,
    borderRadius: Radius.large,
    borderWidth: 1.5,
    padding: Spacing.three,
    gap: 2,
    overflow: 'hidden',
  },
  blockSlim: { justifyContent: 'center', paddingVertical: 0 },
  blockTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  watermark: {
    position: 'absolute',
    right: -8,
    bottom: -10,
    fontSize: 72,
    lineHeight: 84,
    opacity: 0.22,
  },
  watermarkSlim: { opacity: 0 },
  value: { fontSize: 30, lineHeight: 36, fontWeight: 800, fontVariant: ['tabular-nums'] },
  badge: { borderRadius: 999, paddingHorizontal: Spacing.two, paddingVertical: 2 },
  badgeText: { color: '#ffffff', fontSize: 12 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
  burst: { ...StyleSheet.absoluteFillObject, zIndex: 10 },
  flames: { position: 'absolute', left: 0, right: 0, bottom: -6, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two, flexShrink: 0 },
  noShrink: { flexShrink: 0 },
  shrink: { flexShrink: 1 },
  payFoot: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.two },
  smokeLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  smokeFoot: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.one, flexWrap: 'wrap' },
  tileFlame: { position: 'absolute', right: 14, top: 12 },
  pills: { flexDirection: 'row', gap: Spacing.one },
  pill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: Spacing.two, paddingVertical: 3, maxWidth: '100%' },
  ticks: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tick: { width: 4, height: 16, borderRadius: 2, backgroundColor: '#F4EFE6', overflow: 'hidden', justifyContent: 'flex-end' },
  tickFilter: { height: 5, backgroundColor: '#D9893D' },
  dots: { flexDirection: 'row', gap: 6, marginTop: Spacing.one, alignItems: 'center' },
  dot: { width: 11, height: 11, borderRadius: 6, borderWidth: 1.5 },
  dotDue: { transform: [{ scale: 1.25 }] },
});
