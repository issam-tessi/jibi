import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Input } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import { formatDay, toISODate } from '@/lib/dates';
import { ALL_EXERCISES, exerciseHistory, formatDuration, formatKg, formatSet, oneRepMax } from '@/lib/workouts';
import { useSession, type ActiveSession, type LiveExercise, type Routine } from '@/providers/session-provider';
import { useWorkouts } from '@/providers/workout-provider';

/** Seconds of rest before the next set is "ready". */
const REST_TARGET_S = 90;
const LIVE_RED = '#FF3B30';

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const volumeOf = (exercises: LiveExercise[]) =>
  exercises.reduce((sum, e) => sum + e.sets.reduce((s, x) => s + (x.weight ?? 0) * x.reps, 0), 0);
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
      <Pressable onPress={() => router.replace({ pathname: '/routine/[id]', params: { id: 'new' } })} hitSlop={8} style={styles.center}>
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          ＋ New routine
        </ThemedText>
      </Pressable>
      <Pressable onPress={() => router.replace('/workout')} hitSlop={8} style={styles.center}>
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

/** The exercise you're on: last time, the sets so far, and big steppers to log the next one. */
function FocusCard({ session, index }: { session: ActiveSession; index: number }) {
  const theme = useTheme();
  const { workouts } = useWorkouts();
  const { logSet, removeSet, update } = useSession();
  const exercise = session.exercises[index];
  const history = useMemo(() => exerciseHistory(workouts, exercise.name), [workouts, exercise.name]);

  // Start from this session's last set, else what you did last time, else the routine's target.
  const seed = exercise.sets.at(-1) ?? (history.last[0] ? { weight: history.last[0].weight_kg, reps: history.last[0].reps } : null);
  const [weight, setWeight] = useState(seed?.weight != null ? String(seed.weight) : '');
  const [reps, setReps] = useState(String(seed?.reps ?? exercise.target?.reps ?? 10));
  const [pr, setPr] = useState(false);

  const kg = weight.trim() ? Number(weight.replace(',', '.')) : null;
  const n = Number(reps);
  const valid = Number.isInteger(n) && n > 0 && (kg === null || (Number.isFinite(kg) && kg >= 0));
  const target = exercise.target;
  const done = target ? exercise.sets.length >= target.sets : false;
  const next = session.exercises.findIndex((e, i) => i > index && (!e.target || e.sets.length < e.target.sets));
  const nextIndex = next >= 0 ? next : index + 1 < session.exercises.length ? index + 1 : -1;

  // A set is a PR when its estimated 1RM beats everything before it (history and earlier sets today).
  let best = history.best;
  const prs = exercise.sets.map((s) => {
    const e1 = s.weight ? oneRepMax(s.weight, s.reps) : 0;
    const isPr = e1 > 0 && e1 > best && history.best > 0;
    best = Math.max(best, e1);
    return isPr;
  });

  function log() {
    if (!valid) return;
    const e1 = kg ? oneRepMax(kg, n) : 0;
    setPr(e1 > best && history.best > 0);
    logSet(index, { weight: kg, reps: n });
  }

  const step = (v: string, d: number, min = 0) => {
    const cur = Number(v.replace(',', '.')) || 0;
    const r = Math.max(min, Math.round((cur + d) * 100) / 100);
    return String(r);
  };

  return (
    <Card style={styles.focus}>
      <View style={styles.focusHead}>
        <View style={styles.flex}>
          <ThemedText type="title3" numberOfLines={1}>
            {exercise.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {target ? `Target ${target.sets} × ${target.reps}` : 'Free sets'}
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
          accessibilityLabel={`Remove ${exercise.name}`}>
          <ThemedText type="small" themeColor="textMuted">
            Remove
          </ThemedText>
        </Pressable>
      </View>

      {target && (
        <View style={styles.dots}>
          {Array.from({ length: Math.max(target.sets, exercise.sets.length) }, (_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                { backgroundColor: i < exercise.sets.length ? (i >= target.sets ? theme.savings : theme.income) : theme.backgroundSelected },
              ]}
            />
          ))}
        </View>
      )}

      {history.last.length > 0 && (
        <View style={[styles.lastTime, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="small" themeColor="textSecondary">
            Last time{history.lastAt ? ` (${formatDay(toISODate(new Date(history.lastAt)))})` : ''}
          </ThemedText>
          <ThemedText type="smallBold">{history.last.map((s) => formatSet(s.weight_kg, s.reps)).join('  ·  ')}</ThemedText>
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
            {formatSet(s.weight, s.reps)}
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

      <View style={styles.steppers}>
        <Stepper label="kg" value={weight} onChange={setWeight} onMinus={() => setWeight(step(weight, -2.5))} onPlus={() => setWeight(step(weight, 2.5))} decimal placeholder="body" />
        <Stepper label="reps" value={reps} onChange={(v) => setReps(v.replace(/\D/g, ''))} onMinus={() => setReps(step(reps, -1, 1))} onPlus={() => setReps(step(reps, 1, 1))} />
      </View>

      <Pressable
        onPress={log}
        disabled={!valid}
        accessibilityRole="button"
        style={({ pressed }) => [styles.logBtn, { backgroundColor: theme.income }, !valid && styles.disabled, pressed && styles.pressed]}>
        <ThemedText style={styles.logText}>
          ✓ Log set {exercise.sets.length + 1}
          {valid ? `  ·  ${formatSet(kg, n)}` : ''}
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

function Stepper({
  label,
  value,
  onChange,
  onMinus,
  onPlus,
  decimal,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onMinus: () => void;
  onPlus: () => void;
  decimal?: boolean;
  placeholder?: string;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.stepper, { backgroundColor: theme.backgroundElement }]}>
      <Pressable onPress={onMinus} accessibilityRole="button" accessibilityLabel={`Less ${label}`} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
        <ThemedText style={styles.stepSign}>−</ThemedText>
      </Pressable>
      <View style={styles.stepMid}>
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={theme.textMuted}
          keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
          selectTextOnFocus
          accessibilityLabel={label}
          style={[styles.stepInput, { color: theme.text }]}
        />
        <ThemedText type="small" themeColor="textSecondary">
          {label}
        </ThemedText>
      </View>
      <Pressable onPress={onPlus} accessibilityRole="button" accessibilityLabel={`More ${label}`} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
        <ThemedText style={styles.stepSign}>＋</ThemedText>
      </Pressable>
    </View>
  );
}

function AddExercise({ onAdded }: { onAdded: () => void }) {
  const { workouts } = useWorkouts();
  const { active, addExercise } = useSession();
  const [name, setName] = useState('');
  const taken = new Set(active?.exercises.map((e) => e.name.toLowerCase()));
  const recent = [...new Set(workouts.flatMap((w) => w.sets.map((s) => s.exercise)))];
  const q = name.trim().toLowerCase();
  const suggestions = [...new Set([...recent, ...ALL_EXERCISES])]
    .filter((n) => !taken.has(n.toLowerCase()) && (!q || n.toLowerCase().includes(q)))
    .slice(0, 16);

  const add = (n: string) => {
    addExercise(n);
    setName('');
    onAdded();
  };

  return (
    <Card style={styles.focus}>
      <ThemedText type="headline">Add an exercise</ThemedText>
      <Input placeholder="Search or type a new one…" value={name} onChangeText={setName} maxLength={60} returnKeyType="done" onSubmitEditing={() => add(name)} autoFocus={false} />
      <View style={styles.chips}>
        {q && !suggestions.some((s) => s.toLowerCase() === q) && <Chip label={`＋ ${name.trim()}`} selected onPress={() => add(name)} />}
        {suggestions.map((n) => (
          <Chip key={n} label={n} selected={false} onPress={() => add(n)} />
        ))}
      </View>
    </Card>
  );
}

// ---- Finish --------------------------------------------------------------------------------------

function Summary({ session, onBack }: { session: ActiveSession; onBack: () => void }) {
  const theme = useTheme();
  const { workouts } = useWorkouts();
  const { finish, discard, update, saveRoutine, routines } = useSession();
  const [saving, setSaving] = useState(false);
  const [savedRoutine, setSavedRoutine] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endedAt = useMemo(() => Date.now(), []);
  const done = session.exercises.filter((e) => e.sets.length);
  const sets = done.reduce((n, e) => n + e.sets.length, 0);
  const prCount = done.filter((e) => {
    const best = exerciseHistory(workouts, e.name).best;
    return best > 0 && e.sets.some((s) => s.weight && oneRepMax(s.weight, s.reps) > best);
  }).length;

  async function save() {
    if (!sets) return setError('Log at least one set, or discard the session.');
    setSaving(true);
    setError(null);
    const err = await finish();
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
      exercises: done.map((e) => ({ name: e.name, sets: e.sets.length, reps: e.sets.at(-1)?.reps ?? 10 })),
    });
    if (err) setError(err);
    else setSavedRoutine(true);
  }

  return (
    <Sheet title="Session done" closeLabel="Close">
      <View style={[styles.hero, styles.summaryHero, { backgroundColor: theme.hero }]}>
        <ThemedText style={styles.bigEmoji}>{prCount ? '🏆' : '💪'}</ThemedText>
        <ThemedText style={[styles.timer, { color: theme.heroText }]}>{formatDuration(endedAt - new Date(session.startedAt).getTime())}</ThemedText>
        <ThemedText type="small" style={{ color: theme.heroTextSecondary }}>
          {hhmm(session.startedAt)} → {hhmm(new Date(endedAt).toISOString())}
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
              <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
                {e.name}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.summarySets} numberOfLines={2}>
                {e.sets.map((s) => formatSet(s.weight, s.reps)).join(' · ')}
              </ThemedText>
            </View>
          ))}
        </Card>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },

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

  steppers: { flexDirection: 'row', gap: Spacing.two },
  stepper: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: Radius.large, minHeight: 72 },
  stepBtn: { width: 48, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontSize: 26, lineHeight: 32, fontWeight: 700 },
  stepMid: { flex: 1, alignItems: 'center' },
  stepInput: { fontSize: 28, fontWeight: 800, textAlign: 'center', minWidth: 60, paddingVertical: 0, fontVariant: ['tabular-nums'] },
  logBtn: { minHeight: 64, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.three },
  logText: { color: '#ffffff', fontSize: 20, lineHeight: 26, fontWeight: 800 },

  stats: { flexDirection: 'row', gap: Spacing.two },
  stat: { flex: 1, borderRadius: Radius.medium, padding: Spacing.two, alignItems: 'center' },
  statValue: { fontSize: 20, lineHeight: 26, fontWeight: 800 },
  summaryRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  summarySets: { flex: 1.4, textAlign: 'right' },
});
