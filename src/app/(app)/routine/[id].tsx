import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { ExercisePicker } from '@/components/exercise-picker';
import { PlanEditor } from '@/components/set-wheels';
import { Button, Card, Input } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import type { RoutineExercise } from '@/lib/database.types';
import { KINDS, defaultPlan, describePlan, planOf } from '@/lib/exercises';
import { exerciseHistory } from '@/lib/workouts';
import { useWorkouts } from '@/providers/workout-provider';
import { useSession, type Routine } from '@/providers/session-provider';

const EMOJIS = ['🏋️', '🫸', '🪢', '🦵', '💪', '🔥', '🏃', '🧘', '🥊', '⭐', '🎯', '⚡'];

/**
 * Create (`/routine/new`) or edit a routine: a name, an emoji and the exercises in order, each with every set
 * planned (warm-ups, working sets, drops, or cardio phases), a note on how you do it, and whether it's optional.
 */
export default function RoutineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { routines } = useSession();
  const routine = id === 'new' ? null : routines.find((r) => r.id === id);
  if (id !== 'new' && !routine) {
    return (
      <Sheet title="Routine">
        <ThemedText themeColor="textSecondary">This routine no longer exists.</ThemedText>
      </Sheet>
    );
  }
  return <RoutineForm key={routine?.id ?? 'new'} routine={routine ?? null} />;
}

function RoutineForm({ routine }: { routine: Routine | null }) {
  const theme = useTheme();
  const { saveRoutine, deleteRoutine, kindOf } = useSession();
  const { workouts } = useWorkouts();
  const [name, setName] = useState(routine?.name ?? '');
  const [emoji, setEmoji] = useState(routine?.emoji ?? EMOJIS[0]);
  const [exercises, setExercises] = useState<RoutineExercise[]>(() =>
    (routine?.exercises ?? []).map((e) => ({ name: e.name, note: e.note, optional: e.optional, plan: planOf(e, kindOf(e.name)) }))
  );
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const edit = (i: number, patch: Partial<RoutineExercise>) => setExercises((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) =>
    setExercises((xs) => {
      const j = i + d;
      if (j < 0 || j >= xs.length) return xs;
      const next = [...xs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const add = (n: string) => {
    const clean = n.trim();
    if (!clean || exercises.some((e) => e.name.toLowerCase() === clean.toLowerCase())) return;
    const plan = defaultPlan(kindOf(clean), clean, exerciseHistory(workouts, clean).last);
    setExercises((xs) => [...xs, { name: clean, plan }]);
    setOpen(clean);
  };

  async function save() {
    if (!name.trim()) return setError('Give it a name, e.g. Push day.');
    setBusy(true);
    setError(null);
    const err = await saveRoutine({ name, emoji, exercises }, routine?.id);
    setBusy(false);
    if (err) return setError(err);
    router.back();
  }

  async function remove() {
    if (!routine || !(await confirmAction(`Delete “${routine.name}”?`, 'Sessions you already did stay.', 'Delete'))) return;
    const err = await deleteRoutine(routine.id);
    if (err) return setError(err);
    router.back();
  }

  return (
    <Sheet title={routine ? 'Edit routine' : 'New routine'}>
      <View style={styles.emojis}>
        {EMOJIS.map((e) => (
          <Pressable
            key={e}
            onPress={() => setEmoji(e)}
            accessibilityRole="button"
            accessibilityState={{ selected: emoji === e }}
            style={[styles.emoji, { backgroundColor: emoji === e ? theme.backgroundSelected : 'transparent' }]}>
            <ThemedText style={styles.emojiText}>{e}</ThemedText>
          </Pressable>
        ))}
      </View>
      <Input placeholder="Name, e.g. Push day" value={name} onChangeText={setName} maxLength={40} />

      <Card style={styles.list}>
        <ThemedText type="headline">Exercises</ThemedText>
        {exercises.length === 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            Your template: the exercises in order, and for each one every set you plan — warm-ups, working sets, drops, or cardio phases (time, speed, incline). During a workout you can still change anything.
          </ThemedText>
        )}
        {exercises.map((e, i) => {
          const kind = kindOf(e.name);
          const info = KINDS.find((k) => k.value === kind)!;
          const plan = e.plan ?? [];
          const isOpen = open === e.name;
          return (
            <View key={e.name} style={[styles.exercise, { backgroundColor: theme.backgroundElement }]}>
              <Pressable onPress={() => setOpen(isOpen ? null : e.name)} accessibilityRole="button" style={styles.row}>
                <View style={styles.flex}>
                  <ThemedText type="smallBold" numberOfLines={2}>
                    {i + 1}. {e.name}
                    {e.optional ? (
                      <ThemedText type="small" themeColor="textMuted">
                        {'  '}optional
                      </ThemedText>
                    ) : null}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {info.icon} {describePlan(plan, kind)}
                  </ThemedText>
                </View>
                <Small label="↑" onPress={() => move(i, -1)} />
                <Small label="↓" onPress={() => move(i, 1)} />
                <ThemedText style={{ color: theme.accent }}>{isOpen ? '▾' : '▸'}</ThemedText>
              </Pressable>
              {isOpen && (
                <>
                  <PlanEditor kind={kind} name={e.name} sets={plan} onChange={(p) => edit(i, { plan: p })} />
                  <TextInput
                    value={e.note ?? ''}
                    onChangeText={(note) => edit(i, { note: note || undefined })}
                    placeholder={kind === 'cardio' ? 'Note, e.g. keep 5.4 km/h, raise the incline each phase' : 'How you do it, e.g. 5 reps → hold 5 s, ×3'}
                    placeholderTextColor={theme.textMuted}
                    maxLength={140}
                    multiline
                    style={[styles.note, { backgroundColor: theme.card, color: theme.text }]}
                  />
                  <View style={styles.row}>
                    <ThemedText type="small" style={styles.flex}>
                      Optional — some days I skip it
                    </ThemedText>
                    <Switch value={!!e.optional} onValueChange={(optional) => edit(i, { optional: optional || undefined })} trackColor={{ true: theme.accent }} />
                  </View>
                  <Pressable onPress={() => setExercises((xs) => xs.filter((_, j) => j !== i))} hitSlop={6} style={styles.removeEx}>
                    <ThemedText type="small" style={{ color: theme.expense }}>
                      Remove {e.name} from the routine
                    </ThemedText>
                  </Pressable>
                </>
              )}
            </View>
          );
        })}
      </Card>

      <Card style={styles.list}>
        <ThemedText type="headline">Add exercises</ThemedText>
        <ExercisePicker exclude={exercises.map((e) => e.name)} onPick={add} />
      </Card>

      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title={busy ? 'Saving…' : routine ? 'Save routine' : 'Create routine'} disabled={busy} onPress={save} />
      {routine && <Button title="Delete routine" variant="danger" onPress={remove} />}
    </Sheet>
  );
}

function Small({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" style={styles.small}>
      <ThemedText themeColor="textSecondary">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  emojis: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  emoji: { width: 44, height: 44, borderRadius: Radius.small, alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 24, lineHeight: 30 },
  list: { gap: Spacing.two },
  exercise: { borderRadius: Radius.medium, padding: Spacing.two, gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  small: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  note: { borderRadius: Radius.small, paddingHorizontal: Spacing.two, paddingVertical: Spacing.two, fontSize: 15, minHeight: 40 },
  removeEx: { alignItems: 'center', paddingVertical: Spacing.one },
});
