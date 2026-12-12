import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useFinance } from '@/providers/finance-provider';
import { usePeople } from '@/providers/people-provider';
import { useMoneyFormat } from '@/providers/privacy-provider';

/** One line on the Money tab: what people owe you and what you owe, opening People. */
export function PeopleStrip() {
  const theme = useTheme();
  const { people } = usePeople();
  const { balances } = useFinance();
  const fmt = useMoneyFormat(balances.currency);
  const owed = people.reduce((s, p) => s + Math.max(0, p.money), 0);
  const owe = people.reduce((s, p) => s + Math.max(0, -p.money), 0);
  const cigs = people.reduce((s, p) => s + p.cigarettes, 0);
  const parts = [
    owed > 0 && `owed ${fmt(owed)}`,
    owe > 0 && `you owe ${fmt(owe)}`,
    cigs > 0 && `🚬 owed ${cigs}`,
    cigs < 0 && `🚬 you owe ${-cigs}`,
  ].filter(Boolean);
  return (
    <Pressable
      onPress={() => router.push('/people')}
      accessibilityRole="button"
      style={({ pressed }) => [styles.strip, { backgroundColor: theme.backgroundElement }, pressed && { opacity: 0.6 }]}>
      <ThemedText style={styles.icon}>👥</ThemedText>
      <View style={styles.flex}>
        <ThemedText type="smallBold">People</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {parts.length ? parts.join(' · ') : people.length ? 'All square with everyone' : 'Lend, borrow, share cigarettes'}
        </ThemedText>
      </View>
      <ThemedText themeColor="textMuted">›</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: 16 },
  icon: { fontSize: 22, lineHeight: 28 },
  flex: { flex: 1 },
});
