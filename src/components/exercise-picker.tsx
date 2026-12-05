import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Chip, Input } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { KINDS, LIBRARY, isBuiltIn } from '@/lib/exercises';
import { useSession } from '@/providers/session-provider';
import { useWorkouts } from '@/providers/workout-provider';

const kindIcon = (k: string) => (k === 'weights' ? '' : `${KINDS.find((x) => x.value === k)?.icon} `);

/**
 * Pick an exercise: search, browse by muscle group (machines included), your recent ones first, or type a
 * new one and say how it's logged (weights, bodyweight, cardio or a timed hold) — it's remembered.
 */
export function ExercisePicker({ exclude, onPick }: { exclude: string[]; onPick: (name: string) => void }) {
  const theme = useTheme();
  const { workouts } = useWorkouts();
  const { kindOf, setCustomKind, customKinds } = useSession();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string>('Recent');
  const taken = new Set(exclude.map((n) => n.toLowerCase()));
  const q = query.trim().toLowerCase();

  const recent = [...new Set(workouts.flatMap((w) => w.sets.map((s) => s.exercise)))].slice(0, 18);
  const mine = [...customKinds.keys()];
  const all = [...new Set([...recent, ...LIBRARY.flatMap((g) => g.items.map(([n]) => n))])];
  const groups = ['Recent', ...LIBRARY.map((g) => g.group)];
  const names = q
    ? [...new Set([...all, ...recent])].filter((n) => n.toLowerCase().includes(q))
    : group === 'Recent'
      ? recent.length
        ? recent
        : LIBRARY[0].items.map(([n]) => n)
      : (LIBRARY.find((g) => g.group === group)?.items.map(([n]) => n) ?? []);
  const shown = names.filter((n) => !taken.has(n.toLowerCase())).slice(0, 24);
  const isNew = !!q && !all.some((n) => n.toLowerCase() === q) && !mine.includes(q);

  const pick = (n: string) => {
    onPick(n);
    setQuery('');
  };

  return (
    <View style={styles.wrap}>
      <Input placeholder="Search, or type a new exercise…" value={query} onChangeText={setQuery} maxLength={60} returnKeyType="done" onSubmitEditing={() => q && !isNew && shown[0] && pick(shown[0])} />
      {!q && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.groups}>
          {groups.map((g) => (
            <Chip key={g} label={g === 'Recent' ? '🕘 Recent' : `${LIBRARY.find((x) => x.group === g)?.icon} ${g}`} selected={group === g} onPress={() => setGroup(g)} />
          ))}
        </ScrollView>
      )}

      {isNew && (
        <View style={[styles.newBox, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="smallBold">Add “{query.trim()}” — how do you log it?</ThemedText>
          <View style={styles.kinds}>
            {KINDS.map((k) => (
              <Pressable
                key={k.value}
                onPress={async () => {
                  await setCustomKind(query.trim(), k.value);
                  pick(query.trim());
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.kind, { backgroundColor: theme.card }, pressed && styles.pressed]}>
                <ThemedText style={styles.kindIcon}>{k.icon}</ThemedText>
                <ThemedText type="smallBold">{k.label}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {k.hint}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <View style={styles.chips}>
        {shown.map((n) => (
          <Chip key={n} label={`${kindIcon(kindOf(n))}${n}${!isBuiltIn(n) && !recent.includes(n) ? ' ★' : ''}`} selected={false} onPress={() => pick(n)} />
        ))}
        {!shown.length && !isNew && (
          <ThemedText type="small" themeColor="textSecondary">
            Nothing here yet.
          </ThemedText>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  groups: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  newBox: { borderRadius: Radius.large, padding: Spacing.three, gap: Spacing.two },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  kind: { width: '47%', flexGrow: 1, borderRadius: Radius.medium, padding: Spacing.two, gap: 2 },
  kindIcon: { fontSize: 22, lineHeight: 28 },
  pressed: { opacity: 0.7 },
});
