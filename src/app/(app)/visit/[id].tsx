import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Input } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import { formatDay, shiftDay, toISODate, today } from '@/lib/dates';
import { useGym, type GymVisit } from '@/providers/gym-provider';

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Fix a gym check-in: move it to another day or time, add a note, or remove it if you didn't actually go. */
export default function VisitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { visits } = useGym();
  const visit = visits.find((v) => v.id === id);
  if (!visit) {
    return (
      <Sheet title="Gym visit">
        <ThemedText themeColor="textSecondary">This visit no longer exists.</ThemedText>
      </Sheet>
    );
  }
  return <VisitForm visit={visit} />;
}

function VisitForm({ visit }: { visit: GymVisit }) {
  const theme = useTheme();
  const { updateVisit, deleteVisit } = useGym();
  const at = new Date(visit.visited_at);
  const [day, setDay] = useState(toISODate(at));
  const [minutes, setMinutes] = useState(at.getHours() * 60 + at.getMinutes());
  const [label, setLabel] = useState(visit.workout ?? '');
  const [note, setNote] = useState(visit.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const [y, m, d] = day.split('-').map(Number);
    const when = new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
    if (when.getTime() > Date.now()) return setError('That time hasn’t happened yet.');
    setBusy(true);
    const err = await updateVisit(visit.id, { at: when, workout: label.trim() || null, note });
    setBusy(false);
    if (err) return setError(err);
    router.back();
  }

  async function remove() {
    if (!(await confirmAction('Remove this gym visit?', 'Use this if you didn’t actually go. Logged workouts stay.', 'Remove'))) return;
    const err = await deleteVisit(visit.id);
    if (err) return setError(err);
    router.back();
  }

  return (
    <Sheet title="Gym visit">
      <View style={[styles.when, { backgroundColor: theme.backgroundElement }]}>
        <View style={styles.row}>
          <Step label="‹" onPress={() => setDay(shiftDay(day, -1))} />
          <ThemedText type="headline" style={styles.value}>
            📅 {formatDay(day)}
          </ThemedText>
          <Step label="›" disabled={day >= today()} onPress={() => setDay(shiftDay(day, 1))} />
        </View>
        <View style={styles.row}>
          <Step label="−" onPress={() => setMinutes((minutes + 1440 - 15) % 1440)} />
          <ThemedText type="headline" style={styles.value}>
            🕒 {hhmm(minutes)}
          </ThemedText>
          <Step label="＋" onPress={() => setMinutes((minutes + 15) % 1440)} />
        </View>
        <View style={styles.chips}>
          {[
            ['Morning', 7 * 60],
            ['Noon', 12 * 60 + 30],
            ['Evening', 18 * 60 + 30],
            ['Night', 21 * 60],
          ].map(([l, min]) => (
            <Chip key={l} label={`${l} ${hhmm(min as number)}`} selected={minutes === min} onPress={() => setMinutes(min as number)} />
          ))}
        </View>
      </View>
      <Input placeholder="What did you train? (optional)" value={label} onChangeText={setLabel} maxLength={40} />
      <Input placeholder="Note (optional)" value={note} onChangeText={setNote} maxLength={280} />
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={save} />
      <Button title="I didn’t go — remove visit" variant="danger" onPress={remove} />
    </Sheet>
  );
}

function Step({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} accessibilityRole="button" style={[styles.step, { backgroundColor: theme.card }, disabled && { opacity: 0.35 }]}>
      <ThemedText type="headline">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  when: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.large },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  value: { flex: 1, textAlign: 'center' },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
