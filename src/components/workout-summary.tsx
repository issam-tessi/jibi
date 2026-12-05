import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { describeSet, formatKg } from '@/lib/exercises';
import { formatMinutes, setFromRow } from '@/lib/workouts';
import { useSession } from '@/providers/session-provider';
import type { Workout } from '@/providers/workout-provider';

/** "From Push", "Push · changed", "Custom" — where a workout came from. */
export function useOrigin(w: Workout) {
  const { routines } = useSession();
  const routine = routines.find((r) => r.id === w.routine_id);
  const name = routine ? `${routine.emoji} ${routine.name}` : (w.name ?? 'routine');
  if (w.origin === 'routine') return { label: `From ${name}`, tone: 'routine' as const };
  if (w.origin === 'modified') return { label: `${name} · changed`, tone: 'modified' as const };
  return { label: '✨ Custom', tone: 'custom' as const };
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** One workout: name, time, duration, where it came from, and a line per exercise. Tap to edit. */
export function WorkoutSummary({ workout: w, maxExercises = 6 }: { workout: Workout; maxExercises?: number }) {
  const theme = useTheme();
  const { kindOf } = useSession();
  const origin = useOrigin(w);
  const at = new Date(w.performed_at);
  const minutes = w.ended_at ? Math.max(1, Math.round((new Date(w.ended_at).getTime() - at.getTime()) / 60000)) : null;

  const byExercise = new Map<string, Workout['sets']>();
  for (const s of w.sets) byExercise.set(s.exercise, [...(byExercise.get(s.exercise) ?? []), s]);
  const entries = [...byExercise.entries()];
  const badge =
    origin.tone === 'routine' ? theme.income : origin.tone === 'modified' ? theme.accent : theme.textSecondary;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/workout', params: { id: w.id } })}
      accessibilityRole="button"
      accessibilityHint="Opens the workout to edit it"
      style={({ pressed }) => [styles.card, { backgroundColor: theme.backgroundElement }, pressed && styles.pressed]}>
      <View style={styles.head}>
        <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
          {w.name ?? 'Workout'}
        </ThemedText>
        <ThemedText type="small" themeColor="textMuted">
          {hhmm(at)}
          {minutes ? ` · ${formatMinutes(minutes)}` : ''} ›
        </ThemedText>
      </View>
      <View style={[styles.badge, { borderColor: badge }]}>
        <ThemedText type="small" style={{ color: badge, fontWeight: 600 }}>
          {origin.label}
        </ThemedText>
      </View>
      {entries.slice(0, maxExercises).map(([name, sets]) => {
        const kind = kindOf(name);
        const data = sets.map(setFromRow);
        let line: string;
        if (kind === 'weights') {
          const top = Math.max(...data.map((s) => s.weight ?? 0));
          const reps = [...new Set(data.map((s) => s.reps))];
          line = `${sets.length} × ${reps.length === 1 ? reps[0] : reps.join('/')}${top ? ` · top ${formatKg(top)}` : ''}`;
        } else if (sets.length === 1 || kind === 'cardio') {
          line = data.map((s) => describeSet(s, kind, name)).join(' + ');
        } else {
          line = `${sets.length} sets · ${data.map((s) => describeSet(s, kind, name)).join(', ')}`;
        }
        return (
          <ThemedText key={name} type="small" themeColor="textSecondary" numberOfLines={1}>
            {name} · {line}
          </ThemedText>
        );
      })}
      {entries.length > maxExercises && (
        <ThemedText type="small" themeColor="textMuted">
          +{entries.length - maxExercises} more
        </ThemedText>
      )}
      {!entries.length && (
        <ThemedText type="small" themeColor="textMuted">
          No sets logged
        </ThemedText>
      )}
      {w.note && (
        <ThemedText type="small" themeColor="textMuted">
          📝 {w.note}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.medium, padding: Spacing.three, gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1, marginBottom: 2 },
  pressed: { opacity: 0.75 },
});
