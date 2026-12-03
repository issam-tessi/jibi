import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EyeIcon } from '@/components/eye-icon';
import { FireField } from '@/components/fire';
import { PanicButton } from '@/components/panic-button';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, Spacing, Sunset } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatMoney } from '@/lib/money';
import { POTS } from '@/lib/pots';
import { useFinance } from '@/providers/finance-provider';
import { usePanic } from '@/providers/panic-provider';
import { MASKED, usePrivacy } from '@/providers/privacy-provider';

/** Always-visible summary: spendable total (card + cash) and each pot. Hidden behind Face ID when locked. */
export function BalanceCard() {
  const theme = useTheme();
  const { balances, loading } = useFinance();
  const { enabled, locked, unlock, lock } = usePrivacy();
  const panic = usePanic();
  const [failed, setFailed] = useState(false);
  const fmt = (minor: number) =>
    locked ? `${MASKED} DT` : loading ? '—' : formatMoney(minor, balances.currency);
  const spendable = balances.card + balances.cash;
  // `locked` is also true for a moment while the setting loads; only offer unlocking when the lock is really on.
  const canUnlock = enabled && locked;

  async function tryUnlock() {
    setFailed(false);
    if (!(await unlock())) setFailed(true);
  }

  return (
    <Pressable
      onPress={canUnlock ? tryUnlock : undefined}
      disabled={!canUnlock}
      accessibilityRole={canUnlock ? 'button' : undefined}
      accessibilityLabel={canUnlock ? 'Balances hidden. Unlock with Face ID' : undefined}
      style={[styles.card, { backgroundColor: theme.hero }]}>
      {panic.active && <FireField embers={14} smoke={4} seed={2} />}
      {!panic.active && (
        <View style={styles.sunset} pointerEvents="none">
          {Sunset.map((c) => (
            <View key={c} style={[styles.sunsetBand, { backgroundColor: c }]} />
          ))}
        </View>
      )}
      <View style={styles.totalRow}>
        <View style={styles.flex}>
          <ThemedText style={[styles.label, { color: theme.heroTextSecondary }]}>
            {panic.active && !locked && panic.report && panic.report.burned > 0
              ? `Balance · 🔥 ${fmt(panic.report.burned)} burned`
              : 'Balance'}
          </ThemedText>
          <ThemedText
            style={[styles.amount, heroSize(fmt(spendable)), { color: theme.heroText }, locked && styles.masked]}
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityLabel={locked ? 'Balance hidden' : `Balance ${fmt(spendable)}`}>
            {fmt(spendable)}
          </ThemedText>
        </View>
        <PanicButton active={panic.active} onPress={() => router.push('/panic')} />
        {enabled && (
          <Pressable
            onPress={locked ? tryUnlock : lock}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={locked ? 'Show balances with Face ID' : 'Hide balances'}
            style={styles.lockButton}>
            <EyeIcon closed={locked} color={theme.heroText} size={18} />
          </Pressable>
        )}
      </View>

      <View style={styles.pots}>
        {POTS.map((p) => (
          <View
            key={p.value}
            accessible
            accessibilityLabel={`${p.label}: ${locked ? 'hidden' : fmt(balances[p.value])}`}
            style={[
              styles.pot,
              { backgroundColor: p.value === 'savings' ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.10)' },
            ]}>
            <ThemedText style={styles.potIcon}>{p.icon}</ThemedText>
            <ThemedText
              type="smallBold"
              style={[styles.potAmount, potSize(fmt(balances[p.value])), { color: theme.heroText }]}
              numberOfLines={1}
              adjustsFontSizeToFit>
              {fmt(balances[p.value])}
            </ThemedText>
          </View>
        ))}
      </View>

      {canUnlock && (
        <ThemedText style={[styles.hint, { color: theme.heroTextSecondary }]}>
          {failed
            ? 'Face ID didn’t work — tap to try again, or sign out and back in with your password to reset the lock'
            : 'Tap to show with Face ID'}
        </ThemedText>
      )}
    </Pressable>
  );
}

// adjustsFontSizeToFit only works on iOS/Android; step the size down by length so long amounts fit everywhere.
function heroSize(text: string) {
  const n = text.length;
  if (n <= 9) return null;
  if (n <= 11) return { fontSize: 34, lineHeight: 42 };
  if (n <= 13) return { fontSize: 28, lineHeight: 36 };
  return { fontSize: 24, lineHeight: 32 };
}

function potSize(text: string) {
  const n = text.length;
  if (n <= 8) return null;
  if (n <= 10) return { fontSize: 12, lineHeight: 18 };
  return { fontSize: 10, lineHeight: 14, letterSpacing: -0.2 };
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
    borderRadius: Radius.large,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingTop: Spacing.three,
    paddingBottom: Spacing.three + 12,
    paddingHorizontal: Spacing.three,
  },
  flex: { flex: 1 },
  /** Signature: the icon's sunset as five thin bands along the bottom edge. */
  sunset: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  sunsetBand: { height: 2.5 },
  totalRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  label: { fontSize: 15, lineHeight: 20, fontWeight: 500 },
  amount: { fontFamily: Fonts.rounded, fontSize: 40, lineHeight: 48, fontWeight: 700, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  masked: { letterSpacing: 2 },
  lockButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  pots: { flexDirection: 'row', gap: Spacing.two - Spacing.half },
  pot: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.medium,
  },
  potIcon: { fontSize: 14, lineHeight: 20 },
  potAmount: { flex: 1, fontFamily: Fonts.rounded, fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
