import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Input } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDay } from '@/lib/dates';
import { standing } from '@/lib/people';
import { useFinance } from '@/providers/finance-provider';
import { usePeople, type Person } from '@/providers/people-provider';
import { useMoneyFormat } from '@/providers/privacy-provider';

/** Everyone you lend to, borrow from or share cigarettes with, and where you stand with each. */
export default function PeopleScreen() {
  const theme = useTheme();
  const { people, addPerson } = usePeople();
  const { balances } = useFinance();
  const fmt = useMoneyFormat(balances.currency);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const owedToMe = people.reduce((s, p) => s + Math.max(0, p.money), 0);
  const iOwe = people.reduce((s, p) => s + Math.max(0, -p.money), 0);
  const cigsToMe = people.reduce((s, p) => s + Math.max(0, p.cigarettes), 0);
  const cigsIOwe = people.reduce((s, p) => s + Math.max(0, -p.cigarettes), 0);
  // People you have something going on with first, then the rest by name.
  const sorted = [...people].sort(
    (a, b) => Number(!!(b.money || b.cigarettes)) - Number(!!(a.money || a.cigarettes)) || (b.last_on ?? '').localeCompare(a.last_on ?? '')
  );

  async function add() {
    if (!name.trim()) return;
    const { id, error: err } = await addPerson(name, '🙂');
    if (err || !id) return setError(err);
    setName('');
    setError(null);
    router.push({ pathname: '/person/[id]', params: { id } });
  }

  return (
    <Sheet title="People" closeLabel="Done">
      <View style={styles.tiles}>
        <Card style={styles.tile}>
          <ThemedText type="small" themeColor="textSecondary">
            They owe you
          </ThemedText>
          <ThemedText type="title3" style={{ color: owedToMe ? theme.income : theme.text }}>
            {fmt(owedToMe)}
          </ThemedText>
          {cigsToMe > 0 && <ThemedText type="small">🚬 {cigsToMe} cigarette{cigsToMe > 1 ? 's' : ''}</ThemedText>}
        </Card>
        <Card style={styles.tile}>
          <ThemedText type="small" themeColor="textSecondary">
            You owe
          </ThemedText>
          <ThemedText type="title3" style={{ color: iOwe ? theme.expense : theme.text }}>
            {fmt(iOwe)}
          </ThemedText>
          {cigsIOwe > 0 && <ThemedText type="small">🚬 {cigsIOwe} cigarette{cigsIOwe > 1 ? 's' : ''}</ThemedText>}
        </Card>
      </View>

      <Card style={styles.list}>
        {sorted.length === 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            Nobody yet. Add someone below, or pick “Someone chipped in?” when you log a payment.
          </ThemedText>
        )}
        {sorted.map((p) => (
          <PersonRow key={p.id} person={p} />
        ))}
      </Card>

      <View style={styles.addRow}>
        <View style={styles.flex}>
          <Input placeholder="Add someone (name)" value={name} onChangeText={setName} maxLength={40} onSubmitEditing={add} />
        </View>
        <Button title="Add" disabled={!name.trim()} onPress={add} />
      </View>
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
    </Sheet>
  );
}

function PersonRow({ person }: { person: Person }) {
  const theme = useTheme();
  const { balances } = useFinance();
  const fmt = useMoneyFormat(balances.currency);
  const lines = standing(person, fmt);
  const color = person.money > 0 ? theme.income : person.money < 0 ? theme.expense : theme.textSecondary;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/person/[id]', params: { id: person.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <View style={[styles.bubble, { backgroundColor: theme.backgroundElement }]}>
        <ThemedText style={styles.emoji}>{person.emoji}</ThemedText>
      </View>
      <View style={styles.flex}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {person.name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {person.last_on ? `Last: ${formatDay(person.last_on)}` : 'Nothing logged yet'}
        </ThemedText>
      </View>
      <View style={styles.right}>
        {lines.map((l) => (
          <ThemedText key={l} type="smallBold" style={{ color }} numberOfLines={1}>
            {l}
          </ThemedText>
        ))}
      </View>
      <ThemedText themeColor="textMuted">›</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: Spacing.two },
  tile: { flex: 1, gap: Spacing.half },
  list: { gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two },
  bubble: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 22, lineHeight: 28 },
  right: { alignItems: 'flex-end', maxWidth: '45%' },
  addRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  flex: { flex: 1 },
});
