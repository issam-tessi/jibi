import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Input } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { usePeople } from '@/providers/people-provider';

/** Chips for everyone you've logged, plus "＋ New person" (typed in place, then selected). */
export function PersonPicker({ value, onChange, exclude = [] }: { value: string | null; onChange: (id: string) => void; exclude?: string[] }) {
  const theme = useTheme();
  const { people, addPerson } = usePeople();
  const [adding, setAdding] = useState(people.length === 0);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!name.trim()) return;
    const { id, error: err } = await addPerson(name, '🙂');
    if (err || !id) return setError(err ?? 'Could not add them.');
    setName('');
    setError(null);
    setAdding(false);
    onChange(id);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {people
          .filter((p) => !exclude.includes(p.id) || p.id === value)
          .map((p) => (
            <Chip key={p.id} label={`${p.emoji} ${p.name}`} selected={value === p.id} onPress={() => onChange(p.id)} />
          ))}
        {!adding && (
          <Pressable onPress={() => setAdding(true)} hitSlop={6} accessibilityRole="button" style={styles.new}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              ＋ New person
            </ThemedText>
          </Pressable>
        )}
      </View>
      {adding && (
        <View style={styles.addRow}>
          <View style={styles.flex}>
            <Input placeholder="Their name" value={name} onChangeText={setName} maxLength={40} autoFocus={people.length > 0} onSubmitEditing={add} />
          </View>
          <Button title="Add" disabled={!name.trim()} onPress={add} />
        </View>
      )}
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, alignItems: 'center' },
  new: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.one },
  addRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  flex: { flex: 1 },
});
