import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Input, SectionTitle } from '@/components/ui';
import { WorkoutSummary } from '@/components/workout-summary';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addDays, formatDay, monthRange, shiftDay, toISODate, today, weekStart as weekStartOf } from '@/lib/dates';
import { useGym, type GymVisit } from '@/providers/gym-provider';
import { useNow } from '@/hooks/use-now';
import { formatDuration } from '@/lib/workouts';
import { usePreferences } from '@/providers/preferences-provider';
import { useSession } from '@/providers/session-provider';
import { useWorkouts, type Workout } from '@/providers/workout-provider';

const HEATMAP_WEEKS = 12;
const SLOTS = [
  { key: 'morning', label: '🌅 Morning', from: 5, to: 12 },
  { key: 'afternoon', label: '☀️ Afternoon', from: 12, to: 17 },
  { key: 'evening', label: '🌆 Evening', from: 17, to: 21 },
  { key: 'night', label: '🌙 Night', from: 21, to: 29 }, // wraps past midnight
] as const;

const dayOf = (v: GymVisit) => toISODate(new Date(v.visited_at));
const minutesOf = (v: GymVisit) => {
  const d = new Date(v.visited_at);
  return d.getHours() * 60 + d.getMinutes();
};
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Gym check-ins: weekly goal ring, check-in card, 12-week heatmap, time of day, totals and recent visits. */
export function GymModule() {
  const { visits, error } = useGym();
  const { weekStart: startsOn, gymGoal } = usePreferences();

  // Visits per week, keyed by the week's first day.
  const perWeek = new Map<string, number>();
  for (const v of visits) {
    const w = weekStartOf(dayOf(v), startsOn);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
  }
  const thisWeek = weekStartOf(today(), startsOn);

  // Consecutive weeks hitting the goal; the current week only counts once it's met.
  let streak = 0;
  for (let w = (perWeek.get(thisWeek) ?? 0) >= gymGoal ? thisWeek : addDays(thisWeek, -7); ; w = addDays(w, -7)) {
    if ((perWeek.get(w) ?? 0) >= gymGoal) streak++;
    else break;
  }

  return (
    <>
      <SessionCard />
      <GymHero done={perWeek.get(thisWeek) ?? 0} goal={gymGoal} streak={streak} last={visits[0]} />
      {error && <ThemedText type="small">{error}</ThemedText>}
      <SectionTitle title="Today" />
      <TodayCard visits={visits} />
      <History visits={visits} />
      <Heatmap visits={visits} startsOn={startsOn} />
      <TimeOfDay visits={visits} />
      <Totals visits={visits} perWeek={perWeek} />
    </>
  );
}

/** Start a live session (or jump back into the one running), pick a routine, or log one after the fact. */
function SessionCard() {
  const theme = useTheme();
  const { active, routines, start } = useSession();
  const now = useNow(1000, !!active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go(routine: (typeof routines)[number]) {
    setBusy(true);
    setError(null);
    const err = await start(routine);
    setBusy(false);
    if (err) setError(err);
    else router.push('/session');
  }

  if (active) {
    const sets = active.exercises.reduce((n, e) => n + e.sets.length, 0);
    const current = active.exercises[active.current];
    return (
      <Pressable
        onPress={() => router.push('/session')}
        accessibilityRole="button"
        accessibilityLabel="Resume your gym session"
        style={({ pressed }) => [styles.session, { backgroundColor: theme.hero }, pressed && styles.pressedCard]}>
        <View style={styles.liveRow}>
          <View style={styles.liveDot} />
          <ThemedText type="smallBold" style={styles.liveText}>
            LIVE · {active.emoji} {active.name ?? 'Session'}
          </ThemedText>
        </View>
        <ThemedText style={[styles.sessionTimer, { color: theme.heroText }]}>{formatDuration(now - new Date(active.startedAt).getTime())}</ThemedText>
        <ThemedText type="small" style={{ color: theme.heroTextSecondary }} numberOfLines={1}>
          {sets} sets{current ? ` · now: ${current.name}` : ''} · tap to continue ›
        </ThemedText>
      </Pressable>
    );
  }

  return (
    <View style={styles.sessionBlock}>
      <Pressable
        onPress={() => router.push('/session')}
        accessibilityRole="button"
        style={({ pressed }) => [styles.session, { backgroundColor: theme.hero }, pressed && styles.pressedCard]}>
        <ThemedText style={styles.sessionEmoji}>⏱️</ThemedText>
        <ThemedText style={[styles.sessionTitle, { color: theme.heroText }]}>Start session</ThemedText>
        <ThemedText type="small" style={{ color: theme.heroTextSecondary }}>
          Starts the clock and checks you in. Log every set as you go.
        </ThemedText>
      </Pressable>
      {routines.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.routines}>
          {routines.map((r) => (
            <Pressable
              key={r.id}
              onPress={() => go(r)}
              onLongPress={() => router.push({ pathname: '/routine/[id]', params: { id: r.id } })}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`Start ${r.name}. Hold to edit`}
              style={({ pressed }) => [styles.routine, { backgroundColor: theme.card, borderColor: theme.border }, pressed && styles.pressedCard]}>
              <ThemedText style={styles.routineEmoji}>{r.emoji}</ThemedText>
              <ThemedText type="smallBold" numberOfLines={1}>
                {r.name}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {r.exercises.length} exercises
              </ThemedText>
            </Pressable>
          ))}
          <Pressable
            onPress={() => router.push({ pathname: '/routine/[id]', params: { id: 'new' } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.routine, { backgroundColor: theme.backgroundElement, borderColor: 'transparent' }, pressed && styles.pressedCard]}>
            <ThemedText style={styles.routineEmoji}>＋</ThemedText>
            <ThemedText type="smallBold">New routine</ThemedText>
          </Pressable>
        </ScrollView>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        Tap a routine to start it right away · hold it to edit
      </ThemedText>
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Pressable onPress={() => router.push('/workout')} hitSlop={8} accessibilityRole="link">
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          📝 Already trained today? Log a past session ›
        </ThemedText>
      </Pressable>
    </View>
  );
}

function GymHero({ done, goal, streak, last }: { done: number; goal: number; streak: number; last?: GymVisit }) {
  const theme = useTheme();
  const { setPreference } = usePreferences();
  const r = 30;
  const c = 2 * Math.PI * r;
  const progress = Math.min(1, done / goal);

  return (
    <View style={[styles.hero, { backgroundColor: theme.hero }]}>
      <Svg width={76} height={76} viewBox="0 0 76 76">
        <Circle cx="38" cy="38" r={r} stroke="rgba(255,255,255,0.15)" strokeWidth="8" fill="none" />
        <Circle
          cx="38"
          cy="38"
          r={r}
          stroke={done >= goal ? '#3ddc84' : '#ffd76a'}
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * progress} ${c}`}
          transform="rotate(-90 38 38)"
        />
      </Svg>
      <View style={styles.heroCenter} pointerEvents="none">
        <ThemedText style={[styles.heroNum, { color: theme.heroText }]}>{done}</ThemedText>
      </View>
      <View style={styles.heroText}>
        <ThemedText type="small" style={{ color: theme.heroTextSecondary }}>
          This week
        </ThemedText>
        <View style={styles.goalRow}>
          <ThemedText type="smallBold" style={{ color: theme.heroText }}>
            {done} of {goal} sessions
          </ThemedText>
          <GoalStep label="−" onPress={() => setPreference('gymGoal', Math.max(1, goal - 1))} />
          <GoalStep label="+" onPress={() => setPreference('gymGoal', Math.min(7, goal + 1))} />
        </View>
        <ThemedText type="small" style={{ color: theme.heroTextSecondary }} numberOfLines={1}>
          {streak > 0 ? `🔥 ${streak} week${streak > 1 ? 's' : ''} on target · ` : ''}
          {last ? `last: ${formatDay(dayOf(last))} ${hhmm(minutesOf(last))}` : 'no visits yet'}
        </ThemedText>
      </View>
    </View>
  );
}

function GoalStep({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Weekly goal ${label}`} style={styles.goalStep}>
      <ThemedText type="smallBold" style={styles.goalStepText}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/**
 * "Did I go to the gym today?" — answered at a glance. If you went: when, what you did, and a tap to fix it
 * (wrong time, or you didn't actually go). If not: check in now, or log a visit you forgot.
 */
function TodayCard({ visits }: { visits: GymVisit[] }) {
  const theme = useTheme();
  const { checkIn } = useGym();
  const { routines } = useSession();
  const { workouts } = useWorkouts();
  const [workout, setWorkout] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const [earlier, setEarlier] = useState(false);
  const [date, setDate] = useState(today());
  const [minutes, setMinutes] = useState(18 * 60);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const todays = visits.filter((v) => dayOf(v) === today()).sort((a, b) => a.visited_at.localeCompare(b.visited_at));
  const todaysWorkouts = workouts.filter((w) => toISODate(new Date(w.performed_at)) === today());
  const went = todays.length > 0 || todaysWorkouts.length > 0;
  const labels = [...routines.map((r) => r.name), 'Cardio', 'Mixed'];

  async function save() {
    const [y, m, d] = date.split('-').map(Number);
    const at = earlier ? new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60) : new Date();
    if (at.getTime() > Date.now()) return setMessage('That time hasn’t happened yet.');
    setBusy(true);
    setMessage(null);
    const err = await checkIn({ at, workout, note });
    setBusy(false);
    if (err) return setMessage(err);
    setNote('');
    setWorkout(null);
    setEarlier(false);
    setOpen(false);
    setMessage(`Logged ${formatDay(toISODate(at))} at ${hhmm(at.getHours() * 60 + at.getMinutes())} 💪`);
  }

  const form = (
    <View style={styles.section}>
      <View style={styles.chips}>
        {labels.map((w) => (
          <Chip key={w} label={w} selected={workout === w} onPress={() => setWorkout(workout === w ? null : w)} />
        ))}
      </View>
      <Input placeholder="Note (optional)" value={note} onChangeText={setNote} maxLength={280} />
      {earlier && (
        <View style={styles.section}>
          <Stepper
            label={`📅 ${formatDay(date)}`}
            onMinus={() => setDate(shiftDay(date, -1))}
            onPlus={() => setDate(shiftDay(date, 1))}
            plusDisabled={date >= today()}
          />
          <Stepper
            label={`🕒 ${hhmm(minutes)}`}
            onMinus={() => setMinutes((minutes + 1440 - 15) % 1440)}
            onPlus={() => setMinutes((minutes + 15) % 1440)}
          />
          <View style={styles.chips}>
            {[
              ['Morning', 7 * 60],
              ['Noon', 12 * 60 + 30],
              ['Evening', 18 * 60 + 30],
              ['Night', 21 * 60],
            ].map(([label, min]) => (
              <Chip key={label} label={`${label} ${hhmm(min as number)}`} selected={minutes === min} onPress={() => setMinutes(min as number)} />
            ))}
          </View>
        </View>
      )}
      <Button title={busy ? 'Saving…' : earlier ? 'Log this visit' : '💪 I’m at the gym'} disabled={busy} onPress={save} />
      <Pressable onPress={() => setEarlier(!earlier)} hitSlop={8} style={styles.center}>
        <ThemedText type="small" style={{ color: theme.accent }}>
          {earlier ? 'Use the current time instead' : 'Went earlier, or another day? Pick the time'}
        </ThemedText>
      </Pressable>
    </View>
  );

  if (went) {
    return (
      <Card style={styles.section}>
        <View style={styles.wentRow}>
          <ThemedText style={styles.wentIcon}>✅</ThemedText>
          <View style={styles.flex}>
            <ThemedText type="headline">You went today</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {todays.length
                ? `Checked in at ${todays.map((v) => hhmm(minutesOf(v))).join(', ')}`
                : 'Workout logged (no check-in)'}
            </ThemedText>
          </View>
        </View>
        {todays.map((v) => (
          <Pressable
            key={v.id}
            onPress={() => router.push({ pathname: '/visit/[id]', params: { id: v.id } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.visitChip, { backgroundColor: theme.backgroundElement }, pressed && styles.pressedCard]}>
            <ThemedText type="smallBold" style={styles.time}>
              {hhmm(minutesOf(v))}
            </ThemedText>
            <ThemedText type="small" style={styles.flex} numberOfLines={1}>
              {v.workout ?? 'Gym visit'}
              {v.note ? ` · ${v.note}` : ''}
            </ThemedText>
            <ThemedText type="small" style={{ color: theme.accent }}>
              Edit ›
            </ThemedText>
          </Pressable>
        ))}
        {todaysWorkouts.map((w) => (
          <WorkoutSummary key={w.id} workout={w} maxExercises={4} />
        ))}
        {message && (
          <ThemedText type="small" themeColor="textSecondary">
            {message}
          </ThemedText>
        )}
        {open ? (
          form
        ) : (
          <Pressable onPress={() => setOpen(true)} hitSlop={8} style={styles.center}>
            <ThemedText type="small" style={{ color: theme.accent }}>
              ＋ Log another visit
            </ThemedText>
          </Pressable>
        )}
      </Card>
    );
  }

  return (
    <Card style={styles.section}>
      <View style={styles.wentRow}>
        <ThemedText style={styles.wentIcon}>🫥</ThemedText>
        <View style={styles.flex}>
          <ThemedText type="headline">Not yet today</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Start a session above, or just check in.
          </ThemedText>
        </View>
      </View>
      {message && (
        <ThemedText type="small" themeColor="textSecondary">
          {message}
        </ThemedText>
      )}
      {form}
    </Card>
  );
}

function Stepper({ label, onMinus, onPlus, plusDisabled }: { label: string; onMinus: () => void; onPlus: () => void; plusDisabled?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.stepper, { backgroundColor: theme.backgroundElement }]}>
      <Pressable onPress={onMinus} hitSlop={8} style={styles.stepBtn} accessibilityRole="button">
        <ThemedText type="smallBold">‹</ThemedText>
      </Pressable>
      <ThemedText type="smallBold" style={styles.stepLabel}>
        {label}
      </ThemedText>
      <Pressable onPress={onPlus} disabled={plusDisabled} hitSlop={8} style={[styles.stepBtn, plusDisabled && styles.disabled]} accessibilityRole="button">
        <ThemedText type="smallBold">›</ThemedText>
      </Pressable>
    </View>
  );
}

/** Last 12 weeks, one column per week, one row per weekday. */
function Heatmap({ visits, startsOn }: { visits: GymVisit[]; startsOn: 0 | 1 }) {
  const theme = useTheme();
  const perDay = new Map<string, number>();
  for (const v of visits) perDay.set(dayOf(v), (perDay.get(dayOf(v)) ?? 0) + 1);
  const first = addDays(weekStartOf(today(), startsOn), -7 * (HEATMAP_WEEKS - 1));
  const names = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const rowNames = [...names.slice(startsOn), ...names.slice(0, startsOn)];
  const todayIso = today();
  const total = [...perDay.entries()].filter(([d]) => d >= first).reduce((s, [, n]) => s + n, 0);

  return (
    <>
      <SectionTitle title={`Last ${HEATMAP_WEEKS} weeks · ${total} visits`} />
      <Card style={styles.heatCard}>
        <View style={styles.heatRow}>
          <View style={styles.heatCol}>
            {rowNames.map((n, i) => (
              <ThemedText key={i} style={[styles.heatLabel, { color: theme.textMuted }]}>
                {i % 2 === 0 ? n : ''}
              </ThemedText>
            ))}
          </View>
          {Array.from({ length: HEATMAP_WEEKS }, (_, w) => (
            <View key={w} style={styles.heatCol}>
              {Array.from({ length: 7 }, (_, d) => {
                const iso = addDays(first, w * 7 + d);
                const n = perDay.get(iso) ?? 0;
                const future = iso > todayIso;
                return (
                  <View
                    key={d}
                    accessibilityLabel={`${iso}: ${n} visit${n === 1 ? '' : 's'}`}
                    style={[
                      styles.heatCell,
                      {
                        backgroundColor: n ? theme.accent : theme.backgroundElement,
                        opacity: future ? 0.3 : n > 1 ? 1 : n ? 0.75 : 1,
                        borderColor: iso === todayIso ? theme.text : 'transparent',
                      },
                    ]}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </Card>
    </>
  );
}

/** When you train: a 24h strip of visits plus morning/afternoon/evening/night split. */
function TimeOfDay({ visits }: { visits: GymVisit[] }) {
  const theme = useTheme();
  const since = addDays(today(), -90);
  const recent = visits.filter((v) => dayOf(v) >= since);
  if (!recent.length) return null;

  const mins = recent.map(minutesOf).sort((a, b) => a - b);
  const median = mins[Math.floor(mins.length / 2)];
  const slotOf = (min: number) => {
    const h = min / 60 < 5 ? min / 60 + 24 : min / 60;
    return SLOTS.find((s) => h >= s.from && h < s.to) ?? SLOTS[3];
  };
  const counts = new Map<string, number>();
  for (const m of mins) counts.set(slotOf(m).key, (counts.get(slotOf(m).key) ?? 0) + 1);

  return (
    <>
      <SectionTitle title="Time of day · 90 days" right={<ThemedText type="small" themeColor="textSecondary">usually ~{hhmm(median)}</ThemedText>} />
      <Card style={styles.section}>
        <View style={[styles.strip, { backgroundColor: theme.backgroundElement }]}>
          {mins.map((m, i) => (
            <View key={i} style={[styles.stripDot, { left: `${(m / 1440) * 100}%`, backgroundColor: theme.accent }]} />
          ))}
        </View>
        <View style={styles.stripAxis}>
          {['00', '06', '12', '18', '24'].map((h) => (
            <ThemedText key={h} style={[styles.axisLabel, { color: theme.textMuted }]}>
              {h}
            </ThemedText>
          ))}
        </View>
        {SLOTS.map((s) => {
          const n = counts.get(s.key) ?? 0;
          return (
            <View key={s.key} style={styles.slotRow}>
              <ThemedText type="small" style={styles.slotLabel}>
                {s.label}
              </ThemedText>
              <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
                <View style={[styles.fill, { width: `${(n / mins.length) * 100}%`, backgroundColor: theme.accent }]} />
              </View>
              <ThemedText type="smallBold" style={styles.num}>
                {n}
              </ThemedText>
            </View>
          );
        })}
      </Card>
    </>
  );
}

function Totals({ visits, perWeek }: { visits: GymVisit[]; perWeek: Map<string, number> }) {
  const theme = useTheme();
  const now = new Date();
  const { from, to } = monthRange(now.getFullYear(), now.getMonth());
  const month = visits.filter((v) => dayOf(v) >= from && dayOf(v) < to).length;
  const last12 = [...perWeek.entries()].filter(([w]) => w >= addDays(today(), -7 * HEATMAP_WEEKS));
  const avg = last12.reduce((s, [, n]) => s + n, 0) / HEATMAP_WEEKS;
  const best = Math.max(0, ...perWeek.values());

  const tiles = [
    [String(month), 'this month'],
    [avg.toFixed(1), 'a week (12w avg)'],
    [String(best), 'best week'],
    [String(visits.length), 'in the last year'],
  ];
  return (
    <View style={styles.tiles}>
      {tiles.map(([value, label]) => (
        <View key={label} style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <ThemedText style={styles.tileValue}>{value}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {label}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

type Day = { day: string; workouts: Workout[]; visits: GymVisit[] };

/**
 * Everything you did, day by day: workouts (with the routine they came from, or changed, or custom) and plain
 * check-ins. Tap a workout to edit its sets, tap a check-in to move or remove it.
 */
function History({ visits }: { visits: GymVisit[] }) {
  const theme = useTheme();
  const { workouts } = useWorkouts();
  const [limit, setLimit] = useState(10);

  const days = new Map<string, Day>();
  const get = (day: string) => {
    let d = days.get(day);
    if (!d) days.set(day, (d = { day, workouts: [], visits: [] }));
    return d;
  };
  for (const w of workouts) get(toISODate(new Date(w.performed_at))).workouts.push(w);
  for (const v of visits) get(dayOf(v)).visits.push(v);
  const list = [...days.values()].filter((d) => d.day !== today()).sort((a, b) => b.day.localeCompare(a.day));
  if (!list.length) return null;

  return (
    <>
      <SectionTitle title="History" right={<ThemedText type="small" themeColor="textMuted">tap to edit</ThemedText>} />
      <Card style={styles.list}>
        {list.slice(0, limit).map((d) => (
          <View key={d.day} style={styles.dayBlock}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              {formatDay(d.day)}
            </ThemedText>
            {d.workouts.map((w) => (
              <WorkoutSummary key={w.id} workout={w} maxExercises={4} />
            ))}
            {d.visits.map((v) => (
              <Pressable
                key={v.id}
                onPress={() => router.push({ pathname: '/visit/[id]', params: { id: v.id } })}
                accessibilityRole="button"
                style={({ pressed }) => [styles.visitRow, pressed && styles.pressedCard]}>
                <ThemedText type="smallBold" style={styles.time}>
                  {hhmm(minutesOf(v))}
                </ThemedText>
                <View style={styles.flex}>
                  <ThemedText type="small">📍 {v.workout ? `Check-in · ${v.workout}` : 'Check-in'}</ThemedText>
                  {v.note && (
                    <ThemedText type="small" themeColor="textSecondary">
                      {v.note}
                    </ThemedText>
                  )}
                </View>
                <ThemedText type="small" themeColor="textMuted">
                  ›
                </ThemedText>
              </Pressable>
            ))}
          </View>
        ))}
        {list.length > limit && (
          <Pressable onPress={() => setLimit(limit + 15)} hitSlop={8} style={styles.center}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Show more
            </ThemedText>
          </Pressable>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  sessionBlock: { gap: Spacing.two },
  session: { borderRadius: Radius.large, padding: Spacing.four, gap: 2 },
  sessionEmoji: { fontSize: 32, lineHeight: 40 },
  sessionTitle: { fontSize: 28, lineHeight: 34, fontWeight: 800 },
  sessionTimer: { fontSize: 44, lineHeight: 52, fontWeight: 800, fontVariant: ['tabular-nums'] },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF3B30' },
  liveText: { color: '#FF3B30' },
  routines: { gap: Spacing.two },
  routine: { width: 120, borderRadius: Radius.large, borderWidth: 1, padding: Spacing.three, gap: 2 },
  routineEmoji: { fontSize: 26, lineHeight: 32 },
  pressedCard: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  hero: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.large },
  heroCenter: { position: 'absolute', left: Spacing.three, width: 76, height: 76, alignItems: 'center', justifyContent: 'center' },
  heroNum: { fontSize: 26, lineHeight: 32, fontWeight: 700 },
  heroText: { flex: 1, gap: Spacing.half },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  goalStep: { width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  goalStepText: { color: '#ffffff', lineHeight: 18 },
  section: { gap: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  center: { alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.medium, padding: Spacing.one },
  stepBtn: { width: 44, height: 36, alignItems: 'center', justifyContent: 'center' },
  stepLabel: { flex: 1, textAlign: 'center' },
  disabled: { opacity: 0.3 },
  heatCard: { alignItems: 'center' },
  heatRow: { flexDirection: 'row', gap: 4 },
  heatCol: { gap: 4 },
  heatLabel: { height: 18, fontSize: 10, lineHeight: 18, width: 12 },
  heatCell: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5 },
  strip: { height: 28, borderRadius: Radius.small, overflow: 'hidden' },
  stripDot: { position: 'absolute', top: 6, width: 4, height: 16, marginLeft: -2, borderRadius: 2, opacity: 0.55 },
  stripAxis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -Spacing.two },
  axisLabel: { fontSize: 10, lineHeight: 14 },
  slotRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  slotLabel: { width: 110 },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  num: { minWidth: 24, textAlign: 'right', fontVariant: ['tabular-nums'] },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: { flexGrow: 1, flexBasis: '45%', padding: Spacing.three, borderRadius: Radius.large, borderWidth: StyleSheet.hairlineWidth },
  tileValue: { fontSize: 22, lineHeight: 28, fontWeight: 700, fontVariant: ['tabular-nums'] },
  list: { gap: Spacing.three },
  dayBlock: { gap: Spacing.two },
  wentRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  wentIcon: { fontSize: 30, lineHeight: 38 },
  visitChip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Radius.medium, padding: Spacing.three },
  visitRow: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.one },
  time: { width: 48, fontVariant: ['tabular-nums'] },
  flex: { flex: 1 },
});
