import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { ExercisePicker } from '@/components/exercise-picker';
import { Button, Card, Input } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import type { RoutineExercise } from '@/lib/database.types';
import { KINDS, describeTarget } from '@/lib/exercises';
import { useSession, type Routine } from '@/providers/session-provider';

const EMOJIS = ['🏋️', '🫸', '🪢', '🦵', '💪', '🔥', '🏃', '🧘', '🥊', '⭐', '🎯', '⚡'];

/** Create (`/routine/new`) or edit a saved routine: a name, an emoji and an ordered list of exercises with target sets × reps. */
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
  const [name, setName] = useState(routine?.name ?? '');
  const [emoji, setEmoji] = useState(routine?.emoji ?? EMOJIS[0]);
  const [exercises, setExercises] = useState<RoutineExercise[]>(routine?.exercises ?? []);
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
    const kind = kindOf(clean);
    const target =
      kind === 'cardio' ? { sets: 1, reps: 1, minutes: 20 } : kind === 'timed' ? { sets: 3, reps: 1, seconds: 45 } : { sets: 3, reps: 10 };
    setExercises((xs) => [...xs, { name: clean, ...target }]);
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
            Your template: the exercises you do, in order, with what you aim for. During a workout you can still add, skip or change anything.
          </ThemedText>
        )}
        {exercises.map((e, i) => {
          const kind = kindOf(e.name);
          const info = KINDS.find((k) => k.value === kind)!;
          return (
            <View key={e.name} style={[styles.exercise, { backgroundColor: theme.backgroundElement }]}>
              <View style={styles.row}>
                <ThemedText type="smallBold" style={styles.flex} numberOfLines={2}>
                  {i + 1}. {e.name}
                </ThemedText>
                <Small label="↑" onPress={() => move(i, -1)} />
                <Small label="↓" onPress={() => move(i, 1)} />
                <Small label="✕" onPress={() => setExercises((xs) => xs.filter((_, j) => j !== i))} />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {info.icon} {info.label} · target {describeTarget(e, kind)}
              </ThemedText>
              <View style={styles.row}>
                {kind === 'cardio' ? (
                  <Count label="min" value={e.minutes ?? 20} step={5} onChange={(minutes) => edit(i, { minutes: Math.min(240, Math.max(5, minutes)) })} />
                ) : (
                  <>
                    <Count label={e.sets === 1 ? 'set' : 'sets'} value={e.sets} onChange={(sets) => edit(i, { sets: Math.min(10, Math.max(1, sets)) })} />
                    <ThemedText themeColor="textMuted">×</ThemedText>
                    {kind === 'timed' ? (
                      <Count label="s" value={e.seconds ?? 45} step={5} onChange={(seconds) => edit(i, { seconds: Math.min(600, Math.max(5, seconds)) })} />
                    ) : (
                      <Count label="reps" value={e.reps} onChange={(reps) => edit(i, { reps: Math.min(100, Math.max(1, reps)) })} />
                    )}
                  </>
                )}
              </View>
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

function Count({ label, value, onChange, step = 1 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.count, { backgroundColor: theme.card }]}>
      <Pressable onPress={() => onChange(value - step)} hitSlop={6} accessibilityLabel={`Fewer ${label}`} style={styles.countBtn}>
        <ThemedText type="headline">−</ThemedText>
      </Pressable>
      <ThemedText type="smallBold" style={styles.countText}>
        {value} {label}
      </ThemedText>
      <Pressable onPress={() => onChange(value + step)} hitSlop={6} accessibilityLabel={`More ${label}`} style={styles.countBtn}>
        <ThemedText type="headline">＋</ThemedText>
      </Pressable>
    </View>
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
  count: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: Radius.small },
  countBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  countText: { flex: 1, textAlign: 'center' },
});
