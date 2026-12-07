import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Input } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import { formatDay, shiftDay, toISODate, today } from '@/lib/dates';
import { ALL_EXERCISES, WORKOUT_DRAFT_KEY } from '@/lib/workouts';
import { useGym } from '@/providers/gym-provider';
import { useSession, type Routine } from '@/providers/session-provider';
import { useWorkouts } from '@/providers/workout-provider';

const DRAFT_KEY = WORKOUT_DRAFT_KEY;

/** Text fields while editing; parsed on save. */
type EditSet = { weight: string; reps: string };
type EditExercise = { name: string; sets: EditSet[] };
/** `day` + `startMin` (minutes after midnight) is when the session started; `minutes` how long it lasted. */
type Draft = { name: string | null; note: string; exercises: EditExercise[]; day: string; startMin: number; minutes: number };

const DRAFT_VERSION_KEY = 'day';
const DURATIONS = [30, 45, 60, 75, 90, 120];
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/** Default start: an hour ago, on a quarter hour. */
const emptyDraft = (): Draft => {
  const d = new Date(Date.now() - 60 * 60 * 1000);
  return { name: null, note: '', exercises: [], day: toISODate(d), startMin: Math.floor((d.getHours() * 60 + d.getMinutes()) / 15) * 15, minutes: 60 };
};
const startOf = (d: Draft) => {
  const [y, m, day] = d.day.split('-').map(Number);
  return new Date(y, m - 1, day, Math.floor(d.startMin / 60), d.startMin % 60);
};

/** Log a session after the fact: when it started, how long it lasted, and the exercises and sets (no live clock). */
export default function WorkoutScreen() {
  const theme = useTheme();
  const { workouts, saveWorkout } = useWorkouts();
  const { visits, checkIn } = useGym();
  const { routines } = useSession();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [loaded, setLoaded] = useState(false);
  const [custom, setCustom] = useState('');
  const wentToday = visits.some((v) => toISODate(new Date(v.visited_at)) === draft.day);
  // Default follows whether you already checked in today (visits may load after mount) until you flip it.
  const [checkInChoice, setAlsoCheckIn] = useState<boolean | null>(null);
  const alsoCheckIn = checkInChoice ?? !wentToday;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep an unfinished workout across closes and app restarts.
  useEffect(() => {
    AsyncStorage.getItem(DRAFT_KEY)
      .then((raw) => {
        const saved = raw ? JSON.parse(raw) : null;
        // Drafts from before sessions had a start time are reused for their exercises only.
        if (saved) setDraft(DRAFT_VERSION_KEY in saved ? saved : { ...emptyDraft(), name: saved.name, note: saved.note, exercises: saved.exercises });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (loaded) AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft)).catch(() => {});
  }, [draft, loaded]);

  const update = (fn: (d: Draft) => Draft) => setDraft((d) => fn(JSON.parse(JSON.stringify(d)) as Draft));

  // Last numbers used for an exercise, to prefill its first set.
  const lastSetOf = (name: string): EditSet => {
    for (const w of workouts) {
      const s = [...w.sets].reverse().find((x) => x.exercise === name);
      if (s) return { weight: s.weight_kg === null ? '' : String(s.weight_kg), reps: String(s.reps) };
    }
    return { weight: '', reps: '' };
  };
  const addExercise = (name: string) =>
    update((d) => {
      if (name.trim() && !d.exercises.some((e) => e.name === name.trim()))
        d.exercises.push({ name: name.trim(), sets: [lastSetOf(name.trim())] });
      return d;
    });

  const recent = [...new Set(workouts.flatMap((w) => w.sets.map((s) => s.exercise)))];
  const suggestions = [...new Set([...recent, ...ALL_EXERCISES])]
    .filter((n) => !draft.exercises.some((e) => e.name === n))
    .slice(0, 12);

  async function finish() {
    const exercises = draft.exercises
      .map((e) => ({
        name: e.name,
        sets: e.sets
          .map((s) => ({ weight: s.weight.trim() ? Number(s.weight.replace(',', '.')) : null, reps: Number(s.reps) }))
          .filter((s) => Number.isInteger(s.reps) && s.reps > 0 && (s.weight === null || (Number.isFinite(s.weight) && s.weight >= 0))),
      }))
      .filter((e) => e.sets.length);
    if (!exercises.length) return setError('Add at least one set with reps.');
    const at = startOf(draft);
    if (at.getTime() > Date.now()) return setError('That start time hasn’t happened yet.');
    setSaving(true);
    setError(null);
    const endedAt = new Date(Math.min(Date.now(), at.getTime() + draft.minutes * 60 * 1000));
    const err = await saveWorkout({ at, endedAt, name: draft.name, note: draft.note, exercises });
    if (!err && alsoCheckIn) await checkIn({ at, workout: draft.name, note: '' });
    setSaving(false);
    if (err) return setError(err);
    await AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});
    router.back();
  }

  // Picking a routine names the session and adds its exercises with the target number of sets.
  const applyRoutine = (r: Routine) =>
    update((d) => {
      if (d.name === r.name) return { ...d, name: null };
      for (const e of r.exercises) {
        if (d.exercises.some((x) => x.name === e.name)) continue;
        const last = lastSetOf(e.name);
        const set = { weight: last.weight, reps: last.reps || String(e.reps) };
        d.exercises.push({ name: e.name, sets: Array.from({ length: e.sets }, () => ({ ...set })) });
      }
      return { ...d, name: r.name };
    });

  async function discard() {
    if (!(await confirmAction('Discard this workout?', 'The exercises and sets you entered will be lost.', 'Discard'))) return;
    AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});
    setDraft(emptyDraft());
  }

  return (
    <Sheet title="Log a past session">
      <View style={[styles.when, { backgroundColor: theme.backgroundElement }]}>
        <ThemedText type="smallBold">When</ThemedText>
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
          {DURATIONS.map((m) => (
            <Chip key={m} label={m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`} selected={draft.minutes === m} onPress={() => update((d) => ({ ...d, minutes: m }))} />
          ))}
        </View>
      </View>

      {routines.length > 0 && (
        <View style={styles.block}>
          <ThemedText type="smallBold">Routine</ThemedText>
          <View style={styles.chips}>
            {routines.map((r) => (
              <Chip key={r.id} label={`${r.emoji} ${r.name}`} selected={draft.name === r.name} onPress={() => applyRoutine(r)} />
            ))}
          </View>
        </View>
      )}

      {draft.exercises.map((e, ei) => (
        <View key={e.name} style={[styles.exercise, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.exerciseHead}>
            <ThemedText type="smallBold" style={styles.flex}>
              {e.name}
            </ThemedText>
            <Pressable onPress={() => update((d) => ({ ...d, exercises: d.exercises.filter((_, i) => i !== ei) }))} hitSlop={8} accessibilityLabel={`Remove ${e.name}`}>
              <ThemedText type="small" themeColor="textMuted">
                Remove
              </ThemedText>
            </Pressable>
          </View>
          {e.sets.map((s, si) => (
            <View key={si} style={styles.setRow}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.setNum}>
                {si + 1}
              </ThemedText>
              <TextInput
                value={s.weight}
                onChangeText={(v) => update((d) => ((d.exercises[ei].sets[si].weight = v), d))}
                placeholder="kg"
                placeholderTextColor={theme.textMuted}
                keyboardType="decimal-pad"
                style={[styles.num, { backgroundColor: theme.card, color: theme.text }]}
                accessibilityLabel={`${e.name} set ${si + 1} weight`}
              />
              <ThemedText type="small" themeColor="textMuted">
                ×
              </ThemedText>
              <TextInput
                value={s.reps}
                onChangeText={(v) => update((d) => ((d.exercises[ei].sets[si].reps = v.replace(/\D/g, '')), d))}
                placeholder="reps"
                placeholderTextColor={theme.textMuted}
                keyboardType="number-pad"
                style={[styles.num, { backgroundColor: theme.card, color: theme.text }]}
                accessibilityLabel={`${e.name} set ${si + 1} reps`}
              />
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
          <Pressable
            onPress={() => update((d) => (d.exercises[ei].sets.push({ ...(d.exercises[ei].sets.at(-1) ?? { weight: '', reps: '' }) }), d))}
            hitSlop={6}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              ＋ Add set
            </ThemedText>
          </Pressable>
        </View>
      ))}

      <View style={styles.block}>
        <ThemedText type="smallBold">Add exercise</ThemedText>
        <View style={styles.chips}>
          {suggestions.map((n) => (
            <Chip key={n} label={n} selected={false} onPress={() => addExercise(n)} />
          ))}
        </View>
        <Input
          placeholder="Other exercise…"
          value={custom}
          onChangeText={setCustom}
          maxLength={60}
          returnKeyType="done"
          onSubmitEditing={() => {
            addExercise(custom);
            setCustom('');
          }}
        />
      </View>

      <Input placeholder="Note (optional)" value={draft.note} onChangeText={(note) => update((d) => ({ ...d, note }))} maxLength={280} />

      <View style={styles.switchRow}>
        <ThemedText type="small" style={styles.flex}>
          {wentToday ? 'Also add another gym check-in that day' : 'Also count it as a gym visit'}
        </ThemedText>
        <Switch value={alsoCheckIn} onValueChange={setAlsoCheckIn} trackColor={{ true: theme.accent }} />
      </View>

      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title={saving ? 'Saving…' : '💾 Save session'} disabled={saving} onPress={finish} />
      {draft.exercises.length > 0 && <Button title="Discard" variant="danger" onPress={discard} />}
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
  when: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.large },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepValue: { flex: 1, textAlign: 'center' },
  stepBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  block: { gap: Spacing.two },
  exercise: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.large },
  exerciseHead: { flexDirection: 'row', alignItems: 'center' },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  setNum: { width: 16, textAlign: 'center' },
  num: { flex: 1, minWidth: 0, borderRadius: Radius.small, paddingHorizontal: Spacing.two, paddingVertical: Spacing.two, fontSize: 16, textAlign: 'center' },
  removeSet: { width: 24, alignItems: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
