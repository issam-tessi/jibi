import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useStatusColors, STATUSES } from '@/components/modules/prayer-module';
import { BottomSheet } from '@/components/bottom-sheet';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { today, toISODate } from '@/lib/dates';
import { PRAYERS, cityById, prayerTimes } from '@/lib/prayer-times';
import { useCigarettes } from '@/providers/cigarette-provider';
import { usePeople } from '@/providers/people-provider';
import { useFinance } from '@/providers/finance-provider';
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
  return (
    <BottomSheet title="Quick">
      <PayBlock />
      <View style={[styles.row, styles.mid]}>
        <SmokeBlock />
        <PrayerBlock />
      </View>
      <View style={[styles.row, styles.mid]}>
        <GymBlock />
        <Block color="#8E8E93" emoji="⚙️" title="Settings" detail="Categories, privacy, your profile" onPress={() => openTab('/settings')} />
      </View>
      <PeopleBlock />
    </BottomSheet>
  );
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
}: {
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
        <ThemedText style={[styles.value, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </ThemedText>
      )}
      {detail && (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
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
        onPress={() => openSheet({ pathname: '/entry', params: { type: 'expense' } })}>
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
      </Block>
    </View>
  );
}

function SmokeBlock() {
  const { stock, smokes } = useCigarettes();
  const left = Object.values(stock).reduce((s, n) => s + Math.max(0, n), 0);
  const day = today();
  const todayCount = smokes.filter((s) => toISODate(new Date(s.smoked_at)) === day).length;
  const last = smokes[0];

  return (
    <Block
      color="#E8833A"
      emoji="🚬"
      title={left ? 'Smoke one' : 'Out of smokes'}
      value={String(left)}
      detail={
        left
          ? [`${todayCount} today`, last && `last ${ago(last.smoked_at)}`].filter(Boolean).join(' · ')
          : 'Tap to buy a pack'
      }
      badge={left > 0 && left <= 5 ? 'Low' : undefined}
      onPress={() => openSheet('/smoke')}
      style={styles.flex}
    />
  );
}

/** The prayer that is due now; tap for the prayer tab, hold to log it "on time" right here. */
function PrayerBlock() {
  const colors = useStatusColors();
  const { logs, mark } = usePrayers();
  const { prayerCity } = usePreferences();
  const city = cityById(prayerCity);
  const [error, setError] = useState(false);

  const now = new Date();
  const day = today();
  const times = prayerTimes(now, city.lat, city.lng);
  const due = [...PRAYERS].reverse().find((p) => times[p.key] <= now);
  const next = PRAYERS.find((p) => times[p.key] > now);
  const status = due ? logs.find((l) => l.day === day && l.prayer === due.key)?.status : undefined;
  const statusInfo = STATUSES.find((s) => s.value === status);

  async function logOnTime() {
    if (!due || status) return;
    setError(!!(await mark(day, due.key, 'ontime')));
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
            ? 'Hold to log on time'
            : next
              ? `Next: ${next.name} at ${hhmm(times[next.key])}`
              : 'All done for today'
      }
      onPress={() => openTab('/prayer')}
      onLongPress={logOnTime}
      style={styles.flex}
    />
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
  return (
    <Block
      color={atGymToday ? theme.income : '#5E5CE6'}
      emoji="💪"
      title="Start session"
      detail={`${atGymToday ? 'Been today ✓ · ' : ''}${thisMonth} ${thisMonth === 1 ? 'visit' : 'visits'} this month`}
      onPress={() => openSheet('/session')}
      style={styles.flex}
    />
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
  fused: { alignSelf: 'flex-start', marginTop: Spacing.two, borderRadius: 999, borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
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
});
