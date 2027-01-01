import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { usePreferences } from '@/providers/preferences-provider';
import { addDays, today } from '@/lib/dates';
import { daysBetween } from '@/lib/periods';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']; // Sunday first, like Date#getDay
// Sequential blue ramp (light -> dark) for "how much was spent that day".
const RAMP = {
  light: ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf'],
  dark: ['#104281', '#184f95', '#1c5cab', '#2a78d6', '#3987e5'],
};

/** Month grid (week start from Settings). Each day shows how much was spent, tinted by amount; tap a day to open it. */
export function MonthCalendar({
  from,
  to,
  spentByDay,
  onSelectDay,
  formatCompact,
}: {
  /** First day, and the day after the last. */
  from: string;
  to: string;
  spentByDay: Map<string, number>;
  onSelectDay: (iso: string) => void;
  formatCompact: (v: number) => string;
}) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const { weekStart } = usePreferences();
  const ramp = RAMP[scheme === 'dark' ? 'dark' : 'light'];
  const todayIso = today();
  const [y, m, d] = from.split('-').map(Number);
  const offset = (new Date(y, m - 1, d).getDay() + 7 - weekStart) % 7;
  const weekdays = [...WEEKDAYS.slice(weekStart), ...WEEKDAYS.slice(0, weekStart)];
  const max = Math.max(...spentByDay.values(), 1);

  const cells: (string | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: daysBetween(from, to) }, (_, i) => addDays(from, i)),
  ];
  while (cells.length % 7) cells.push(null);

  return (
    <View style={styles.grid}>
      {weekdays.map((d, i) => (
        <View key={`h${i}`} style={styles.cell}>
          <ThemedText type="small" themeColor="textMuted" style={styles.weekday}>
            {d}
          </ThemedText>
        </View>
      ))}
      {cells.map((iso, i) => {
        if (!iso) return <View key={`e${i}`} style={styles.cell} />;
        const spent = spentByDay.get(iso) ?? 0;
        const step = spent ? Math.min(ramp.length - 1, Math.floor((spent / max) * ramp.length)) : -1;
        const bg = step >= 0 ? ramp[step] : theme.backgroundElement;
        const dark = step >= 3 || (scheme === 'dark' && step >= 0);
        const future = iso > todayIso;
        return (
          <View key={iso} style={styles.cell}>
            <Pressable
              onPress={() => onSelectDay(iso)}
              disabled={future}
              accessibilityRole="button"
              accessibilityLabel={`${iso}: spent ${formatCompact(spent)}`}
              style={({ pressed }) => [
                styles.day,
                { backgroundColor: bg, opacity: future ? 0.35 : pressed ? 0.7 : 1 },
                iso === todayIso && { borderWidth: 2, borderColor: theme.text },
              ]}>
              <ThemedText type="smallBold" style={[styles.num, { color: dark ? '#ffffff' : theme.text }]}>
                {Number(iso.slice(8))}
              </ThemedText>
              {spent > 0 && (
                <ThemedText style={[styles.amount, { color: dark ? '#ffffff' : theme.textSecondary }]} numberOfLines={1}>
                  {formatCompact(spent)}
                </ThemedText>
              )}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, padding: 2 },
  weekday: { textAlign: 'center', fontSize: 11 },
  day: { aspectRatio: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 1 },
  num: { fontSize: 13, lineHeight: 16 },
  amount: { fontSize: 9, lineHeight: 11, fontVariant: ['tabular-nums'] },
});
