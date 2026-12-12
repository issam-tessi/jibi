import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { PersonPicker } from '@/components/person-picker';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { amountPlaceholder, formatMoney, parseAmount } from '@/lib/money';
import { usePeople } from '@/providers/people-provider';

export type ChipIn = { key: number; personId: string | null; amount: string };

/**
 * "Someone chipped in": who gave you money toward this payment, and how much. The payment keeps its full
 * price; what they gave goes on their tab as money you owe back.
 */
export function ChipInFields({
  value,
  onChange,
  total,
  currency,
}: {
  value: ChipIn[];
  onChange: (v: ChipIn[]) => void;
  /** The payment's full price in minor units (0 while not typed). */
  total: number;
  currency: string;
}) {
  const theme = useTheme();
  const { people } = usePeople();
  const nextKey = () => Math.max(0, ...value.map((c) => c.key)) + 1;
  const set = (key: number, patch: Partial<ChipIn>) => onChange(value.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  if (!value.length)
    return (
      <Pressable
        onPress={() => onChange([{ key: 1, personId: null, amount: '' }])}
        hitSlop={6}
        accessibilityRole="button"
        style={[styles.open, { backgroundColor: theme.backgroundElement }]}>
        <ThemedText type="smallBold">👥 Someone chipped in?</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          A friend gave you a few dinars toward it
        </ThemedText>
      </Pressable>
    );

  const given = value.reduce((s, c) => s + (parseAmount(c.amount, currency) ?? 0), 0);
  const names = value
    .filter((c) => c.personId && parseAmount(c.amount, currency))
    .map((c) => `${people.find((p) => p.id === c.personId)?.name ?? '?'} ${formatMoney(parseAmount(c.amount, currency)!, currency)}`);

  return (
    <View style={[styles.box, { backgroundColor: theme.backgroundElement }]}>
      <View style={styles.head}>
        <ThemedText type="smallBold" style={styles.flex}>
          👥 Who chipped in?
        </ThemedText>
        <Pressable onPress={() => onChange([])} hitSlop={8} accessibilityRole="button" accessibilityLabel="Nobody chipped in">
          <ThemedText type="small" themeColor="textSecondary">
            Remove
          </ThemedText>
        </Pressable>
      </View>
      {value.map((c, i) => (
        <View key={c.key} style={[styles.row, i > 0 && { borderTopColor: theme.backgroundSelected, borderTopWidth: StyleSheet.hairlineWidth }]}>
          <PersonPicker value={c.personId} onChange={(id) => set(c.key, { personId: id })} exclude={value.filter((x) => x.key !== c.key).map((x) => x.personId ?? '')} />
          <View style={styles.amountRow}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.flex} numberOfLines={1}>
              Gave you
            </ThemedText>
            <TextInput
              value={c.amount}
              onChangeText={(t) => set(c.key, { amount: t })}
              placeholder={amountPlaceholder(currency)}
              placeholderTextColor={theme.textMuted}
              keyboardType="decimal-pad"
              style={[styles.amount, { color: theme.text, backgroundColor: theme.background }]}
              accessibilityLabel="Amount they gave"
            />
            <ThemedText type="small" themeColor="textSecondary">
              DT
            </ThemedText>
            {value.length > 1 && (
              <Pressable onPress={() => onChange(value.filter((x) => x.key !== c.key))} hitSlop={8} accessibilityLabel="Remove this person">
                <ThemedText type="small" themeColor="textSecondary">
                  ✕
                </ThemedText>
              </Pressable>
            )}
          </View>
        </View>
      ))}
      <Pressable onPress={() => onChange([...value, { key: nextKey(), personId: null, amount: '' }])} hitSlop={6} accessibilityRole="button">
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          ＋ Another person
        </ThemedText>
      </Pressable>
      {total > 0 && given > 0 && (
        <ThemedText type="small" themeColor={given >= total ? undefined : 'textSecondary'} style={given >= total ? { color: theme.expense } : undefined}>
          {given >= total
            ? 'They gave the whole price or more — log it from their page instead.'
            : `You pay ${formatMoney(total - given, currency)} yourself · ${names.join(', ')} goes on their tab (you owe it back).`}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  open: { borderRadius: Radius.medium, padding: Spacing.three, gap: Spacing.half },
  box: { borderRadius: Radius.medium, padding: Spacing.three, gap: Spacing.three },
  head: { flexDirection: 'row', alignItems: 'center' },
  row: { gap: Spacing.two, paddingTop: Spacing.two },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  amount: { minWidth: 90, fontSize: 18, fontWeight: 700, textAlign: 'right', paddingVertical: Spacing.one, paddingHorizontal: Spacing.two, borderRadius: 10, fontVariant: ['tabular-nums'] },
  flex: { flex: 1 },
});
