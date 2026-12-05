import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { ExercisePicker } from '@/components/exercise-picker';
import { SetInput, fieldsFrom, parseFields, type SetFields } from '@/components/set-input';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Input } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import { formatDay, toISODate } from '@/lib/dates';
import { describeSet, describeTarget, e1rmOf, formatKg, isValidSet } from '@/lib/exercises';
import { exerciseHistory, formatDuration } from '@/lib/workouts';
import { originOf, useSession, type ActiveSession, type LiveExercise, type Routine } from '@/providers/session-provider';
import { useWorkouts } from '@/providers/workout-provider';

/** Seconds of rest before the next set is "ready". */
const REST_TARGET_S = 90;
const LIVE_RED = '#FF3B30';

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const volumeOf = (exercises: LiveExercise[]) =>
  exercises.reduce((sum, e) => sum + e.sets.reduce((s, x) => s + (x.weight ?? 0) * (x.reps ?? 0), 0), 0);
const fmtVolume = (kg: number) => (kg >= 1000 ? `${(kg / 1000).toFixed(1)} t` : `${Math.round(kg)} kg`);

/**
 * The gym, live: start the clock when you walk in, then go exercise by exercise logging each set as you do it,
 * with what you did last time, a rest timer and PRs. Closing keeps the session running; Finish saves it.
 */
export default function SessionScreen() {
  const { active, ready } = useSession();
  const [summary, setSummary] = useState(false);

  if (!ready) return <Sheet title="Gym session" closeLabel="Close">{null}</Sheet>;
  if (!active) return <StartSession />;
  if (summary) return <Summary session={active} onBack={() => setSummary(false)} />;
  return <Live session={active} onFinish={() => setSummary(true)} />;
}

// ---- Start ---------------------------------------------------------------------------------------

function StartSession() {
  const theme = useTheme();
  const { routines, start } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function go(routine: Routine | null) {
    setBusy(routine?.id ?? 'free');
    setError(null);
    const err = await start(routine);
    setBusy(null);
    if (err) setError(err);
  }

  return (
    <Sheet title="Start a session" closeLabel="Close">
      <ThemedText themeColor="textSecondary">
        The clock starts the moment you tap, and you’re checked in at the gym. Pick what you’re training today:
      </ThemedText>
      <View style={styles.routineGrid}>
        {routines.map((r) => (
          <Pressable
            key={r.id}
            onPress={() => go(r)}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel={`Start ${r.name}, ${r.exercises.length} exercises`}
            style={({ pressed }) => [styles.routineTile, { backgroundColor: theme.card, borderColor: theme.accent + '55' }, pressed && styles.pressed]}>
            <ThemedText style={styles.routineEmoji}>{r.emoji}</ThemedText>
            <ThemedText type="headline" numberOfLines={1}>
              {busy === r.id ? 'Starting…' : r.name}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
              {r.exercises.map((e) => e.name).join(' · ') || 'No exercises yet'}
            </ThemedText>
          </Pressable>
        ))}
        <Pressable
          onPress={() => go(null)}
          disabled={!!busy}
          accessibilityRole="button"
          accessibilityLabel="Start a freestyle session"
          style={({ pressed }) => [styles.routineTile, { backgroundColor: theme.backgroundElement, borderColor: 'transparent' }, pressed && styles.pressed]}>
          <ThemedText style={styles.routineEmoji}>✨</ThemedText>
          <ThemedText type="headline">{busy === 'free' ? 'Starting…' : 'Freestyle'}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Add exercises as you go
          </ThemedText>
        </Pressable>
      </View>
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Pressable onPress={() => router.push({ pathname: '/routine/[id]', params: { id: 'new' } })} hitSlop={8} style={styles.center}>
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          ＋ New routine
        </ThemedText>
      </Pressable>
      <Pressable onPress={() => router.push('/workout')} hitSlop={8} style={styles.center}>
        <ThemedText type="small" style={{ color: theme.accent }}>
          Already trained? Log a past session ›
        </ThemedText>
      </Pressable>
    </Sheet>
  );
}

// ---- Live ----------------------------------------------------------------------------------------

function Live({ session, onFinish }: { session: ActiveSession; onFinish: () => void }) {
  const theme = useTheme();
  const { update } = useSession();
  const now = useNow(1000);
  const [adding, setAdding] = useState(session.exercises.length === 0);
  const sets = session.exercises.reduce((n, e) => n + e.sets.length, 0);
  const exercise = session.exercises[session.current];
  const lastSetAt = session.exercises.flatMap((e) => e.sets.map((s) => s.at)).sort().at(-1) ?? null;

  return (
    <Sheet title={session.name ? `${session.emoji} ${session.name}` : 'Gym session'} closeLabel="Close">
      <View style={[styles.hero, { backgroundColor: theme.hero }]}>
        <View style={styles.liveRow}>
          <View style={[styles.liveDot, { backgroundColor: LIVE_RED }]} />
          <ThemedText type="smallBold" style={{ color: LIVE_RED }}>
            LIVE
          </ThemedText>
          <ThemedText type="small" style={[styles.flex, { color: theme.heroTextSecondary }]}>
            {'  '}since {hhmm(session.startedAt)}
          </ThemedText>
          {lastSetAt && <RestPill since={lastSetAt} now={now} />}
        </View>
        <ThemedText style={[styles.timer, { color: theme.heroText }]}>{formatDuration(now - new Date(session.startedAt).getTime())}</ThemedText>
        <ThemedText type="small" style={{ color: theme.heroTextSecondary }}>
          {session.exercises.filter((e) => e.sets.length).length} exercises · {sets} sets · {fmtVolume(volumeOf(session.exercises))} lifted
        </ThemedText>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {session.exercises.map((e, i) => {
          const selected = i === session.current && !adding;
          const done = e.target ? e.sets.length >= e.target.sets : e.sets.length > 0;
          return (
            <Pressable
              key={e.name}
              onPress={() => {
                setAdding(false);
                update((s) => ({ ...s, current: i }));
              }}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[
                styles.pill,
                { backgroundColor: selected ? theme.accent : theme.backgroundElement },
              ]}>
              <ThemedText type="smallBold" style={{ color: selected ? theme.onAccent : theme.text }} numberOfLines={1}>
                {done ? '✓ ' : ''}
                {e.name}
              </ThemedText>
              <ThemedText type="small" style={{ color: selected ? theme.onAccent : theme.textSecondary }}>
                {e.sets.length}
                {e.target ? `/${e.target.sets}` : ''}
              </ThemedText>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setAdding(true)}
          accessibilityRole="button"
          style={[styles.pill, { backgroundColor: adding ? theme.accent : theme.backgroundElement }]}>
          <ThemedText type="smallBold" style={{ color: adding ? theme.onAccent : theme.accent }}>
            ＋ Exercise
          </ThemedText>
        </Pressable>
      </ScrollView>

      {adding ? (
        <AddExercise onAdded={() => setAdding(false)} />
      ) : exercise ? (
        <FocusCard key={`${session.current}-${exercise.name}`} session={session} index={session.current} />
      ) : null}

      <Button title={`🏁 Finish session`} onPress={onFinish} />
    </Sheet>
  );
}

function RestPill({ since, now }: { since: string; now: number }) {
  const s = Math.floor((now - new Date(since).getTime()) / 1000);
  if (s > 15 * 60) return null;
  const ready = s >= REST_TARGET_S;
  return (
    <View style={[styles.rest, { backgroundColor: ready ? '#30D15833' : '#FFD60A33' }]}>
      <ThemedText type="smallBold" style={{ color: ready ? '#30D158' : '#FFD60A' }}>
        {ready ? '✓ Rested ' : '⏱ Rest '}
        {formatDuration(s * 1000)}
      </ThemedText>
    </View>
  );
}

/** The exercise you're on: last time, the sets so far, and the right inputs to log the next one. */
function FocusCard({ session, index }: { session: ActiveSession; index: number }) {
  const theme = useTheme();
  const { workouts } = useWorkouts();
  const { logSet, removeSet, update, kindOf } = useSession();
  const exercise = session.exercises[index];
  const kind = kindOf(exercise.name);
  const history = useMemo(() => exerciseHistory(workouts, exercise.name), [workouts, exercise.name]);

  // Start from this session's last set, else what you did last time, else the routine's target.
  const seed = exercise.sets.at(-1) ?? history.last[0] ?? null;
  const [fields, setFields] = useState<SetFields>(() => fieldsFrom(seed, kind, exercise.target));
  const [pr, setPr] = useState(false);

  const set = parseFields(fields, kind);
  const valid = isValidSet(set, kind);
  const target = exercise.target;
  const targetSets = target ? (kind === 'cardio' ? 1 : target.sets) : 0;
  const done = target ? exercise.sets.length >= targetSets : false;
  const next = session.exercises.findIndex((e, i) => i > index && (!e.target || e.sets.length < (kindOf(e.name) === 'cardio' ? 1 : e.target.sets)));
  const nextIndex = next >= 0 ? next : index + 1 < session.exercises.length ? index + 1 : -1;

  // A set is a PR when its estimated 1RM beats everything before it (history and earlier sets today).
  let best = history.best;
  const prs = exercise.sets.map((s) => {
    const e1 = e1rmOf(s);
    const isPr = e1 > 0 && e1 > best && history.best > 0;
    best = Math.max(best, e1);
    return isPr;
  });

  function log() {
    if (!valid) return;
    const e1 = e1rmOf(set);
    setPr(e1 > 0 && e1 > best && history.best > 0);
    logSet(index, set);
  }

  return (
    <Card style={styles.focus}>
      <View style={styles.focusHead}>
        <View style={styles.flex}>
          <ThemedText type="title3" numberOfLines={2}>
            {exercise.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {target ? `Target ${describeTarget(target, kind)}` : 'Not in the routine'}
            {history.best ? ` · best 1RM ≈ ${formatKg(Math.round(history.best))}` : ''}
          </ThemedText>
        </View>
        <Pressable
          onPress={async () => {
            if (exercise.sets.length && !(await confirmAction(`Remove ${exercise.name}?`, 'Its sets from this session go too.', 'Remove'))) return;
            update((s) => {
              s.exercises.splice(index, 1);
              return { ...s, current: Math.max(0, Math.min(index, s.exercises.length - 1)) };
            });
          }}
          hitSlop={8}
          accessibilityLabel={`Remove ${exercise.name} from this workout`}>
          <ThemedText type="small" themeColor="textMuted">
            Remove
          </ThemedText>
        </Pressable>
      </View>

      {targetSets > 0 && (
        <View style={styles.dots}>
          {Array.from({ length: Math.max(targetSets, exercise.sets.length) }, (_, i) => (
            <View
              key={i}
              style={[styles.dot, { backgroundColor: i < exercise.sets.length ? (i >= targetSets ? theme.savings : theme.income) : theme.backgroundSelected }]}
            />
          ))}
        </View>
      )}

      {history.last.length > 0 && (
        <View style={[styles.lastTime, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="small" themeColor="textSecondary">
            Last time{history.lastAt ? ` (${formatDay(toISODate(new Date(history.lastAt)))})` : ''}
          </ThemedText>
          <ThemedText type="smallBold">{history.last.map((s) => describeSet(s, kind, exercise.name)).join('  ·  ')}</ThemedText>
        </View>
      )}

      {exercise.sets.map((s, si) => (
        <View key={si} style={styles.setRow}>
          <View style={[styles.setNum, { backgroundColor: theme.income + '26' }]}>
            <ThemedText type="smallBold" style={{ color: theme.income }}>
              {si + 1}
            </ThemedText>
          </View>
          <ThemedText type="headline" style={styles.flex}>
            {describeSet(s, kind, exercise.name)}
            {prs[si] ? '  🏆' : ''}
          </ThemedText>
          <ThemedText type="small" themeColor="textMuted">
            {hhmm(s.at)}
          </ThemedText>
          <Pressable onPress={() => removeSet(index, si)} hitSlop={10} accessibilityLabel={`Remove set ${si + 1}`} style={styles.x}>
            <ThemedText themeColor="textMuted">✕</ThemedText>
          </Pressable>
        </View>
      ))}

      {pr && (
        <View style={[styles.prBanner, { backgroundColor: '#FFD60A33' }]}>
          <ThemedText type="smallBold">🏆 New personal record on {exercise.name}!</ThemedText>
        </View>
      )}

      <SetInput kind={kind} name={exercise.name} value={fields} onChange={setFields} />

      <Pressable
        onPress={log}
        disabled={!valid}
        accessibilityRole="button"
        style={({ pressed }) => [styles.logBtn, { backgroundColor: theme.income }, !valid && styles.disabled, pressed && styles.pressed]}>
        <ThemedText style={styles.logText} numberOfLines={1} adjustsFontSizeToFit>
          ✓ {kind === 'cardio' ? 'Log it' : `Log set ${exercise.sets.length + 1}`}
          {valid ? `  ·  ${describeSet(set, kind, exercise.name)}` : ''}
        </ThemedText>
      </Pressable>

      {nextIndex >= 0 && (
        <Button
          title={`Next: ${session.exercises[nextIndex].name} ›`}
          variant={done ? 'primary' : 'secondary'}
          onPress={() => update((s) => ({ ...s, current: nextIndex }))}
        />
      )}
    </Card>
  );
}

function AddExercise({ onAdded }: { onAdded: () => void }) {
  const { active, addExercise } = useSession();
  return (
    <Card style={styles.focus}>
      <ThemedText type="headline">Add an exercise to this workout</ThemedText>
      <ExercisePicker
        exclude={active?.exercises.map((e) => e.name) ?? []}
        onPick={(n) => {
          addExercise(n);
          onAdded();
        }}
      />
    </Card>
  );
}

// ---- Finish --------------------------------------------------------------------------------------

function Summary({ session, onBack }: { session: ActiveSession; onBack: () => void }) {
  const theme = useTheme();
  const { workouts } = useWorkouts();
  const { finish, discard, update, saveRoutine, routines, kindOf } = useSession();
  const [saving, setSaving] = useState(false);
  const [savedRoutine, setSavedRoutine] = useState(false);
  const [updateRoutine, setUpdateRoutine] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endedAt = useMemo(() => Date.now(), []);
  const done = session.exercises.filter((e) => e.sets.length);
  const sets = done.reduce((n, e) => n + e.sets.length, 0);
  const routine = routines.find((r) => r.id === session.routineId);
  const origin = originOf(routine, done.map((e) => e.name));
  const prCount = done.filter((e) => {
    const best = exerciseHistory(workouts, e.name).best;
    return best > 0 && e.sets.some((s) => e1rmOf(s) > best);
  }).length;

  async function save() {
    if (!sets) return setError('Log at least one set, or discard the session.');
    setSaving(true);
    setError(null);
    const err = await finish({ updateRoutine });
    setSaving(false);
    if (err) return setError(err);
    router.back();
  }

  async function drop() {
    if (!(await confirmAction('Discard this session?', 'Its sets and the gym check-in are removed.', 'Discard'))) return;
    await discard();
    router.back();
  }

  async function asRoutine() {
    const name = `Session ${formatDay(toISODate(new Date(session.startedAt)))}`.slice(0, 40);
    const err = await saveRoutine({
      name: routines.some((r) => r.name === name) ? `${name} (2)` : name,
      emoji: '⭐',
      exercises: done.map((e) => {
        const last = e.sets.at(-1);
        const kind = kindOf(e.name);
        return kind === 'cardio'
          ? { name: e.name, sets: 1, reps: 1, minutes: Math.max(1, Math.round((last?.seconds ?? 1200) / 60)) }
          : kind === 'timed'
            ? { name: e.name, sets: e.sets.length, reps: 1, seconds: last?.seconds ?? 45 }
            : { name: e.name, sets: e.sets.length, reps: last?.reps ?? 10 };
      }),
    });
    if (err) setError(err);
    else setSavedRoutine(true);
  }

  const originLine =
    origin === 'routine'
      ? `${routine?.emoji} ${routine?.name} — done as planned`
      : origin === 'modified'
        ? `${routine?.emoji} Based on ${routine?.name}, with changes`
        : '✨ Custom workout';

  return (
    <Sheet title="Session done" closeLabel="Close">
      <View style={[styles.hero, styles.summaryHero, { backgroundColor: theme.hero }]}>
        <ThemedText style={styles.bigEmoji}>{prCount ? '🏆' : '💪'}</ThemedText>
        <ThemedText style={[styles.timer, { color: theme.heroText }]}>{formatDuration(endedAt - new Date(session.startedAt).getTime())}</ThemedText>
        <ThemedText type="small" style={{ color: theme.heroTextSecondary }}>
          {hhmm(session.startedAt)} → {hhmm(new Date(endedAt).toISOString())} · {originLine}
        </ThemedText>
      </View>

      <View style={styles.stats}>
        {[
          [String(done.length), 'exercises'],
          [String(sets), 'sets'],
          [fmtVolume(volumeOf(done)), 'lifted'],
          [String(prCount), prCount === 1 ? 'PR' : 'PRs'],
        ].map(([v, l]) => (
          <View key={l} style={[styles.stat, { backgroundColor: theme.card }]}>
            <ThemedText style={styles.statValue}>{v}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {l}
            </ThemedText>
          </View>
        ))}
      </View>

      {done.length > 0 && (
        <Card style={styles.focus}>
          {done.map((e) => (
            <View key={e.name} style={styles.summaryRow}>
              <ThemedText type="smallBold" style={styles.flex} numberOfLines={2}>
                {e.name}
                {routine && !routine.exercises.some((x) => x.name.toLowerCase() === e.name.toLowerCase()) ? (
                  <ThemedText type="small" style={{ color: theme.savings }}>
                    {'  '}new
                  </ThemedText>
                ) : null}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.summarySets} numberOfLines={3}>
                {e.sets.map((s) => describeSet(s, kindOf(e.name), e.name)).join(' · ')}
              </ThemedText>
            </View>
          ))}
        </Card>
      )}

      {origin === 'modified' && routine && (
        <View style={[styles.switchRow, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="small" style={styles.flex}>
            Also update the {routine.name} routine to these exercises
          </ThemedText>
          <Switch value={updateRoutine} onValueChange={setUpdateRoutine} trackColor={{ true: theme.accent }} />
        </View>
      )}

      <Input placeholder="How did it go? (optional)" value={session.note} onChangeText={(note) => update((s) => ({ ...s, note }))} maxLength={280} />
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title={saving ? 'Saving…' : '💾 Save session'} disabled={saving} onPress={save} />
      <Button title="‹ Keep training" variant="secondary" onPress={onBack} />
      {!session.routineId && done.length > 0 && (
        <Pressable onPress={asRoutine} disabled={savedRoutine} hitSlop={8} style={styles.center}>
          <ThemedText type="smallBold" style={{ color: savedRoutine ? theme.income : theme.accent }}>
            {savedRoutine ? '✓ Saved as a routine' : '⭐ Save these exercises as a routine'}
          </ThemedText>
        </Pressable>
      )}
      <Pressable onPress={drop} hitSlop={8} style={styles.center}>
        <ThemedText type="small" style={{ color: theme.expense }}>
          Discard session
        </ThemedText>
      </Pressable>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', paddingVertical: Spacing.one },
  pressed: { opacity: 0.7, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.4 },

  routineGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  routineTile: { width: '48%', flexGrow: 1, minHeight: 140, borderRadius: Radius.large, borderWidth: 1.5, padding: Spacing.three, gap: 4 },
  routineEmoji: { fontSize: 34, lineHeight: 42 },

  hero: { borderRadius: Radius.large, padding: Spacing.three, gap: 2 },
  summaryHero: { alignItems: 'center' },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  timer: { fontSize: 48, lineHeight: 56, fontWeight: 800, fontVariant: ['tabular-nums'] },
  rest: { borderRadius: 999, paddingHorizontal: Spacing.two, paddingVertical: 2 },
  bigEmoji: { fontSize: 40, lineHeight: 48 },

  strip: { gap: Spacing.two },
  pill: { borderRadius: Radius.medium, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, alignItems: 'center', maxWidth: 180 },

  focus: { gap: Spacing.three },
  focusHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { flex: 1, height: 6, borderRadius: 3, maxWidth: 48 },
  lastTime: { borderRadius: Radius.medium, padding: Spacing.two, gap: 2 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  setNum: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  x: { width: 28, alignItems: 'center' },
  prBanner: { borderRadius: Radius.medium, padding: Spacing.two, alignItems: 'center' },

  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.large, padding: Spacing.three },
  logBtn: { minHeight: 64, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.three },
  logText: { color: '#ffffff', fontSize: 20, lineHeight: 26, fontWeight: 800 },

  stats: { flexDirection: 'row', gap: Spacing.two },
  stat: { flex: 1, borderRadius: Radius.medium, padding: Spacing.two, alignItems: 'center' },
  statValue: { fontSize: 20, lineHeight: 26, fontWeight: 800 },
  summaryRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  summarySets: { flex: 1.4, textAlign: 'right' },
});
