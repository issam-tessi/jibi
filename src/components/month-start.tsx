import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addDays, formatMonth, shortDay, today } from '@/lib/dates';
import { startWindow, type Month } from '@/lib/periods';
import { useFinance } from '@/providers/finance-provider';
import { usePlan } from '@/providers/plan-provider';
import { useMoneyFormat } from '@/providers/privacy-provider';

const nameOf = (m: Month) => formatMonth(m.year, m.month).split(' ')[0];

/** Asks whether a month starts with money that came in just before it. Never decided for you: it may be a bonus or a gift. */
export function MonthStartAsk() {
  const { question, setMonthStart } = usePlan();
  const { balances } = useFinance();
  const fmt = useMoneyFormat(balances.currency);
  const [error, setError] = useState<string | null>(null);
  if (!question) return null;
  const { month, day, amount } = question;
  const name = nameOf(month);
  const answer = async (start: string) => setError(await setMonthStart(month, start, day));
  return (
    <Card style={styles.card}>
      <ThemedText type="smallBold">
        Does {name} start with the {fmt(amount)} from {shortDay(day)}?
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        If so, everything from that day counts in {name}: the money, and what you paid with it.
      </ThemedText>
      <Button title={`Yes, start ${name} on ${shortDay(day)}`} onPress={() => answer(day)} />
      <Button title="No, keep the 1st" variant="secondary" onPress={() => answer(startWindow(month).last)} />
      {error && <ThemedText type="small">{error}</ThemedText>}
    </Card>
  );
}

/** "January started on 30 Dec", with a way to move it. */
export function MonthStartRow() {
  const theme = useTheme();
  const { plan, setMonthStart } = usePlan();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!plan) return null;
  const month = { year: plan.year, month: plan.month };
  const { first, last } = startWindow(month);
  const move = async (to: string) => setError(await setMonthStart(month, to, today()));
  return (
    <View>
      <View style={styles.row}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
          {nameOf(month)} counts from {shortDay(plan.from)}
        </ThemedText>
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel="Change when the month starts" hitSlop={8} style={styles.touch}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            {open ? 'Done' : 'Change'}
          </ThemedText>
        </Pressable>
      </View>
      {open && (
        <View style={[styles.row, styles.stepper, { backgroundColor: theme.backgroundElement }]}>
          <Arrow label="‹" hint="Start a day earlier" off={plan.from <= first} onPress={() => move(addDays(plan.from, -1))} />
          <ThemedText type="smallBold" style={[styles.flex, styles.center]}>
            📅 {shortDay(plan.from)}
          </ThemedText>
          <Arrow label="›" hint="Start a day later" off={plan.from >= last || plan.from >= today()} onPress={() => move(addDays(plan.from, 1))} />
        </View>
      )}
      {error && <ThemedText type="small">{error}</ThemedText>}
    </View>
  );
}

function Arrow({ label, hint, off, onPress }: { label: string; hint: string; off: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={hint} style={[styles.arrow, off && styles.off]}>
      <ThemedText type="smallBold">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  touch: { minHeight: 44, justifyContent: 'center' },
  stepper: { borderRadius: 12 },
  arrow: { width: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.3 },
});
