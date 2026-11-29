import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EyeIcon } from '@/components/eye-icon';
import { FireField } from '@/components/fire';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatMoney } from '@/lib/money';
import { POTS } from '@/lib/pots';
import { useFinance } from '@/providers/finance-provider';
import { usePanic } from '@/providers/panic-provider';
import { MASKED, usePrivacy } from '@/providers/privacy-provider';

/**
 * Wallet-style balance card: spendable total (card + cash) as the big figure, then each pot in three columns.
 * Hidden behind Face ID when locked. Panic mode lives here as a small red capsule.
 */
export function BalanceCard() {
  const theme = useTheme();
  const { balances, loading } = useFinance();
  const { enabled, locked, unlock, lock } = usePrivacy();
  const panic = usePanic();
  const [failed, setFailed] = useState(false);
  const fmt = (minor: number) => (locked ? `${MASKED} DT` : loading ? '—' : formatMoney(minor, balances.currency));
  const spendable = balances.card + balances.cash;

  async function tryUnlock() {
    setFailed(false);
    if (!(await unlock())) setFailed(true);
  }

  return (
    <Pressable
      onPress={locked ? tryUnlock : undefined}
      disabled={!locked}
      accessibilityRole={locked ? 'button' : undefined}
      accessibilityLabel={locked ? 'Balances hidden. Unlock with Face ID' : undefined}
      style={[styles.card, { backgroundColor: theme.card }]}>
      {panic.active && <FireField embers={14} smoke={4} seed={2} />}
      <View style={styles.topRow}>
        <ThemedText type="label" style={styles.flex}>
          {panic.active && !locked && panic.report && panic.report.burned > 0
            ? `Available · 🔥 ${fmt(panic.report.burned)} burned`
            : 'Available'}
        </ThemedText>
        {enabled && (
          <Pressable
            onPress={locked ? tryUnlock : lock}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={locked ? 'Show balances with Face ID' : 'Hide balances'}
            style={[styles.iconButton, { backgroundColor: theme.backgroundElement }]}>
            <EyeIcon closed={locked} color={theme.accent} size={16} />
          </Pressable>
        )}
        <Pressable
          onPress={() => router.push('/panic')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={panic.active ? 'Panic mode is on. Open the damage report' : 'Panic: recount your money'}
          style={({ pressed }) => [styles.panic, { backgroundColor: theme.expense + '22' }, pressed && styles.pressed]}>
          <ThemedText type="label" style={{ color: theme.expense, fontWeight: 600 }}>
            {panic.active ? '🔥 Panic on' : 'Panic'}
          </ThemedText>
        </Pressable>
      </View>

      <ThemedText
        style={[styles.amount, locked && styles.masked]}
        numberOfLines={1}
        adjustsFontSizeToFit
        accessibilityLabel={locked ? 'Balance hidden' : `Available ${fmt(spendable)}`}>
        {fmt(spendable)}
      </ThemedText>

      <View style={[styles.pots, { borderTopColor: theme.border }]}>
        {POTS.map((p, i) => (
          <View
            key={p.value}
            accessible
            accessibilityLabel={`${p.label}: ${locked ? 'hidden' : fmt(balances[p.value])}`}
            style={[styles.pot, i > 0 && { borderLeftColor: theme.border, borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: Spacing.three }]}>
            <ThemedText type="caption">
              {p.icon} {p.label}
            </ThemedText>
            <ThemedText type="label" themeColor="text" style={styles.potAmount} numberOfLines={1} adjustsFontSizeToFit>
              {fmt(balances[p.value])}
            </ThemedText>
          </View>
        ))}
      </View>

      {locked && (
        <ThemedText type="caption" style={styles.hint}>
          {failed
            ? 'Face ID didn’t work. Tap to try again, or sign out and back in with your password to reset the lock.'
            : 'Tap to show with Face ID'}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderCurve: 'continuous',
    borderRadius: Radius.large,
    overflow: 'hidden',
    padding: Spacing.three,
    gap: Spacing.one,
  },
  flex: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  iconButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  panic: { paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  amount: {
    fontSize: 40,
    lineHeight: 48,
    fontWeight: 700,
    fontFamily: Fonts.rounded,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.2,
  },
  masked: { letterSpacing: 2 },
  pots: { flexDirection: 'row', marginTop: Spacing.two, paddingTop: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth },
  pot: { flex: 1, gap: 2, paddingRight: Spacing.two },
  potAmount: { fontWeight: 600, fontVariant: ['tabular-nums'] },
  hint: { textAlign: 'center', marginTop: Spacing.one },
});
