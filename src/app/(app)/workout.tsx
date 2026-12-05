import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { ExercisePicker } from '@/components/exercise-picker';
import { SetInput, fieldsFrom, parseFields, type SetFields } from '@/components/set-input';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Input } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import { formatDay, shiftDay, toISODate, today } from '@/lib/dates';
import { KINDS, isValidSet, type ExerciseKind } from '@/lib/exercises';
import { exerciseHistory, setFromRow } from '@/lib/workouts';
import { useGym } from '@/providers/gym-provider';
import { originOf, useSession, type Routine } from '@/providers/session-provider';
import { useWorkouts, type Workout } from '@/providers/workout-provider';

type EditExercise = { name: string; sets: SetFields[] };
type Draft = { name: string | null; routineId: string | null; note: string; exercises: EditExercise[]; day: string; startMin: number; minutes: number };

const DURATIONS = [30, 45, 60, 75, 90, 120];
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const startOf = (d: Draft) => {
  const [y, m, day] = d.day.split('-').map(Number);
  return new Date(y, m - 1, day, Math.floor(d.startMin / 60), d.startMin % 60);
};

/**
 * Log a session after the fact (no live clock), or edit one you already saved (`?id=`): when it was,
 * how long, which routine it came from, and every exercise and set. Saved sessions can also be deleted.
 */
export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { workouts } = useWorkouts();
  const existing = id ? workouts.find((w) => w.id === id) : undefined;
  if (id && !existing) {
    return (
      <Sheet title="Workout">
        <ThemedText themeColor="textSecondary">This workout no longer exists.</ThemedText>
      </Sheet>
    );
  }
  return <WorkoutForm key={existing?.id ?? 'new'} existing={existing} />;
}

function draftFrom(w: Workout | undefined, kindOf: (n: string) => ExerciseKind): Draft {
  if (!w) {
    const d = new Date(Date.now() - 60 * 60 * 1000);
    return { name: null, routineId: null, note: '', exercises: [], day: toISODate(d), startMin: Math.floor((d.getHours() * 60 + d.getMinutes()) / 15) * 15, minutes: 60 };
  }
  const at = new Date(w.performed_at);
  const exercises: EditExercise[] = [];
  for (const s of w.sets) {
    let e = exercises.find((x) => x.name === s.exercise);
    if (!e) exercises.push((e = { name: s.exercise, sets: [] }));
    e.sets.push(fieldsFrom(setFromRow(s), kindOf(s.exercise)));
  }
  return {
    name: w.name,
    routineId: w.routine_id,
    note: w.note ?? '',
    exercises,
    day: toISODate(at),
    startMin: at.getHours() * 60 + at.getMinutes(),
    minutes: w.ended_at ? Math.max(5, Math.round((new Date(w.ended_at).getTime() - at.getTime()) / 60000)) : 60,
  };
}

function WorkoutForm({ existing }: { existing?: Workout }) {
  const theme = useTheme();
  const { workouts, saveWorkout, updateWorkout, deleteWorkout } = useWorkouts();
  const { visits, checkIn } = useGym();
  const { routines, kindOf } = useSession();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(existing, kindOf));
  const [adding, setAdding] = useState(!existing);
  const wentThatDay = visits.some((v) => toISODate(new Date(v.visited_at)) === draft.day);
  const [checkInChoice, setCheckIn] = useState<boolean | null>(null);
  const alsoCheckIn = !existing && (checkInChoice ?? !wentThatDay);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (fn: (d: Draft) => Draft) => setDraft((d) => fn(JSON.parse(JSON.stringify(d)) as Draft));
  const routine = routines.find((r) => r.id === draft.routineId);

  const lastFields = (name: string, target?: Routine['exercises'][number]) => {
    const h = exerciseHistory(workouts, name, existing?.id);
    return fieldsFrom(h.last[0] ?? null, kindOf(name), target);
  };
  const addExercise = (name: string) =>
    update((d) => {
      if (!d.exercises.some((e) => e.name.toLowerCase() === name.toLowerCase())) d.exercises.push({ name, sets: [lastFields(name)] });
      return d;
    });

  // Picking a routine fills in its exercises (with their target number of sets) and links the workout to it.
  const applyRoutine = (r: Routine) =>
    update((d) => {
      if (d.routineId === r.id) return { ...d, routineId: null, name: null };
      for (const e of r.exercises) {
        if (d.exercises.some((x) => x.name.toLowerCase() === e.name.toLowerCase())) continue;
        const f = lastFields(e.name, e);
        const n = kindOf(e.name) === 'cardio' ? 1 : e.sets;
        d.exercises.push({ name: e.name, sets: Array.from({ length: n }, () => ({ ...f })) });
      }
      return { ...d, routineId: r.id, name: r.name };
    });

  async function save() {
    const exercises = draft.exercises
      .map((e) => ({ name: e.name, sets: e.sets.map((f) => parseFields(f, kindOf(e.name))).filter((s) => isValidSet(s, kindOf(e.name))) }))
      .filter((e) => e.sets.length);
    if (!exercises.length) return setError('Add at least one exercise with a set filled in.');
    const at = startOf(draft);
    if (at.getTime() > Date.now()) return setError('That start time hasn’t happened yet.');
    setSaving(true);
    setError(null);
    const w = {
      at,
      endedAt: new Date(at.getTime() + draft.minutes * 60 * 1000),
      name: draft.name,
      note: draft.note,
      routineId: routine?.id ?? null,
      origin: originOf(routine, exercises.map((e) => e.name)),
      exercises,
    };
    const err = existing ? await updateWorkout(existing.id, w) : await saveWorkout(w);
    if (!err && alsoCheckIn) await checkIn({ at, workout: draft.name, note: '' });
    setSaving(false);
    if (err) return setError(err);
    router.back();
  }

  async function remove() {
    if (!existing || !(await confirmAction('Delete this workout?', 'Its exercises and sets are removed. Your gym check-in stays.', 'Delete'))) return;
    const err = await deleteWorkout(existing.id);
    if (err) return setError(err);
    router.back();
  }

  return (
    <Sheet title={existing ? 'Edit workout' : 'Log a past session'}>
      <View style={[styles.when, { backgroundColor: theme.backgroundElement }]}>
        <View style={styles.stepRow}>
          <StepBtn label="‹" onPress={() => update((d) => ({ ...d, day: shiftDay(d.day, -1) }))} />
          <ThemedText type="headline" style={styles.stepValue}>
            📅 {formatDay(draft.day)}
          </ThemedText>
          <StepBtn label="›" disabled={draft.day >= today()} onPress={() => update((d) => ({ ...d, day: shiftDay(d.day, 1) }))} />
        </View>
        <View style={styles.stepRow}>
          <StepBtn label="−" onPress={() => update((d) => ({ ...d, startMin: (d.startMin + 1440 - 15) % 1440 }))} />
          <ThemedText type="headline" style={styles.stepValue}>
            🕒 {hhmm(draft.startMin)} → {hhmm(draft.startMin + draft.minutes)}
          </ThemedText>
          <StepBtn label="＋" onPress={() => update((d) => ({ ...d, startMin: (d.startMin + 15) % 1440 }))} />
        </View>
        <View style={styles.chips}>
          {[...new Set([...DURATIONS, draft.minutes])].sort((a, b) => a - b).map((m) => (
            <Chip
              key={m}
              label={m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`}
              selected={draft.minutes === m}
              onPress={() => update((d) => ({ ...d, minutes: m }))}
            />
          ))}
        </View>
      </View>

      {routines.length > 0 && (
        <View style={styles.block}>
          <ThemedText type="smallBold">From a routine</ThemedText>
          <View style={styles.chips}>
            {routines.map((r) => (
              <Chip key={r.id} label={`${r.emoji} ${r.name}`} selected={draft.routineId === r.id} onPress={() => applyRoutine(r)} />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {routine
              ? originOf(routine, draft.exercises.map((e) => e.name)) === 'routine'
                ? `Done as the ${routine.name} routine`
                : `Based on ${routine.name}, with changes`
              : 'Custom workout — not from a routine'}
          </ThemedText>
        </View>
      )}

      {draft.exercises.map((e, ei) => {
        const kind = kindOf(e.name);
        const info = KINDS.find((k) => k.value === kind)!;
        return (
          <Card key={e.name} style={styles.exercise}>
            <View style={styles.exerciseHead}>
              <View style={styles.flex}>
                <ThemedText type="smallBold">{e.name}</ThemedText>
                <ThemedText type="small" themeColor="textMuted">
                  {info.icon} {info.label}
                </ThemedText>
              </View>
              <Pressable onPress={() => update((d) => ({ ...d, exercises: d.exercises.filter((_, i) => i !== ei) }))} hitSlop={8} accessibilityLabel={`Remove ${e.name}`}>
                <ThemedText type="small" themeColor="textMuted">
                  Remove
                </ThemedText>
              </Pressable>
            </View>
            {e.sets.map((f, si) => (
              <View key={si} style={styles.setRow}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.setNum}>
                  {si + 1}
                </ThemedText>
                <SetInput compact kind={kind} name={e.name} value={f} onChange={(v) => update((d) => ((d.exercises[ei].sets[si] = v), d))} />
                <Pressable
                  onPress={() => update((d) => ((d.exercises[ei].sets = d.exercises[ei].sets.filter((_, i) => i !== si)), d))}
                  hitSlop={8}
                  style={styles.removeSet}
                  accessibilityLabel={`Remove set ${si + 1}`}>
                  <ThemedText type="small" themeColor="textMuted">
                    ✕
                  </ThemedText>
                </Pressable>
              </View>
            ))}
            <Pressable onPress={() => update((d) => (d.exercises[ei].sets.push({ ...(d.exercises[ei].sets.at(-1) ?? lastFields(e.name)) }), d))} hitSlop={6}>
              <ThemedText type="smallBold" style={{ color: theme.accent }}>
                ＋ {kind === 'cardio' ? 'Add another bout' : 'Add set'}
              </ThemedText>
            </Pressable>
          </Card>
        );
      })}

      {adding ? (
        <Card style={styles.block}>
          <ThemedText type="headline">Add an exercise</ThemedText>
          <ExercisePicker exclude={draft.exercises.map((e) => e.name)} onPick={addExercise} />
        </Card>
      ) : (
        <Button title="＋ Add an exercise" variant="secondary" onPress={() => setAdding(true)} />
      )}

      <Input placeholder="Note (optional)" value={draft.note} onChangeText={(note) => update((d) => ({ ...d, note }))} maxLength={280} />

      {!existing && (
        <View style={styles.switchRow}>
          <ThemedText type="small" style={styles.flex}>
            {wentThatDay ? 'Also add another gym check-in that day' : 'Also count it as a gym visit'}
          </ThemedText>
          <Switch value={alsoCheckIn} onValueChange={setCheckIn} trackColor={{ true: theme.accent }} />
        </View>
      )}

      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title={saving ? 'Saving…' : existing ? 'Save changes' : '💾 Save session'} disabled={saving} onPress={save} />
      {existing && <Button title="Delete workout" variant="danger" onPress={remove} />}
    </Sheet>
  );
}

function StepBtn({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      style={[styles.stepBtn, { backgroundColor: theme.card }, disabled && { opacity: 0.35 }]}>
      <ThemedText type="headline">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  when: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.large },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepValue: { flex: 1, textAlign: 'center' },
  stepBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  block: { gap: Spacing.two },
  exercise: { gap: Spacing.two },
  exerciseHead: { flexDirection: 'row', alignItems: 'center' },
  setRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  setNum: { width: 16, textAlign: 'center', paddingTop: Spacing.two },
  removeSet: { width: 24, alignItems: 'center', paddingTop: Spacing.two },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
