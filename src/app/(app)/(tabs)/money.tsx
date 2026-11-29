import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BalanceCard } from '@/components/balance-card';
import { ActivityView } from '@/components/money/activity';
import { InsightsView } from '@/components/money/insights';
import { ProfileButton } from '@/components/profile-button';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Money: balance, then everything you recorded (Activity) or what it adds up to (Insights). */
export default function MoneyScreen() {
  const [view, setView] = useState<'activity' | 'insights'>('activity');
  return (
    <Screen
      title="Money"
      right={
        <View style={styles.actions}>
          <AddButton />
          <ProfileButton />
        </View>
      }>
      <BalanceCard />
      <Segmented
        options={[
          { value: 'activity', label: 'Activity' },
          { value: 'insights', label: 'Insights' },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'activity' ? <ActivityView /> : <InsightsView />}
    </Screen>
  );
}

/** "+" in the title bar: new payment (the sheet switches to Add money or Move). */
function AddButton() {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/entry', params: { type: 'expense' } })}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="New entry"
      style={({ pressed }) => [styles.add, { backgroundColor: theme.backgroundElement }, pressed && styles.pressed]}>
      <ThemedText style={[styles.plus, { color: theme.accent }]}>+</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  add: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  plus: { fontSize: 26, lineHeight: 30, fontWeight: 500 },
  pressed: { opacity: 0.6 },
});
