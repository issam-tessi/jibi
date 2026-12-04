import { useRef, useState, type PropsWithChildren, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BalanceCard } from '@/components/balance-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useCigarettes } from '@/providers/cigarette-provider';
import { useFinance } from '@/providers/finance-provider';
import { useGym } from '@/providers/gym-provider';
import { usePlan } from '@/providers/plan-provider';
import { usePrayers } from '@/providers/prayer-provider';
import { useWorkouts } from '@/providers/workout-provider';

const PULL_TRIGGER = 70;
const PULL_MAX = 110;

/**
 * Tab screen shell on the grouped background, clear of the floating tab bar. Pull down to reload.
 * With a `title`, the screen opens on an iOS large title that scrolls with the content (and `header`
 * becomes an optional accessory beside it). Without one, `header` is pinned above the content and
 * defaults to the balance card.
 */
export function Screen({
  children,
  header,
  title,
}: PropsWithChildren<{ header?: ReactNode; title?: string }>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const finance = useFinance();
  const cigarettes = useCigarettes();
  const gym = useGym();
  const prayers = usePrayers();
  const workouts = useWorkouts();
  const plan = usePlan();
  const [refreshing, setRefreshing] = useState(false);

  async function reload() {
    setRefreshing(true);
    try {
      await Promise.all([finance.refresh(), cigarettes.refresh(), gym.refresh(), prayers.refresh(), workouts.refresh(), plan.refresh()]);
    } finally {
      setRefreshing(false);
    }
  }

  const pull = useWebPull(reload, refreshing);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        {title === undefined && header !== null && (
          <View style={styles.header}>{header === undefined ? <BalanceCard /> : header}</View>
        )}
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: BottomTabInset + insets.bottom + Spacing.five }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            Platform.OS === 'web' ? undefined : (
              <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={theme.textSecondary} />
            )
          }
          {...pull.handlers}>
          {Platform.OS === 'web' && (pull.distance > 0 || refreshing) && (
            <View style={[styles.pull, { height: refreshing ? 48 : pull.distance }]}>
              {refreshing ? (
                <ActivityIndicator color={theme.textSecondary} />
              ) : (
                <ThemedText
                  type="small"
                  themeColor="textSecondary"
                  style={{ transform: [{ rotate: pull.distance >= PULL_TRIGGER ? '180deg' : '0deg' }] }}>
                  ↓
                </ThemedText>
              )}
            </View>
          )}
          {title !== undefined && (
            <View style={styles.largeTitle}>
              <ThemedText type="title" accessibilityRole="header" style={styles.flex}>
                {title}
              </ThemedText>
              {header}
            </View>
          )}
          {children}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

/** Pull-to-refresh for web (RefreshControl is a no-op there): drag down from the top of the list. */
function useWebPull(onRefresh: () => void, refreshing: boolean) {
  const [distance, setDistance] = useState(0);
  const scrollY = useRef(0);
  const startY = useRef<number | null>(null);

  if (Platform.OS !== 'web') return { distance: 0, handlers: {} };

  const y = (e: GestureResponderEvent) => e.nativeEvent.touches[0]?.pageY ?? 0;
  return {
    distance,
    handlers: {
      onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
        scrollY.current = e.nativeEvent.contentOffset.y;
      },
      scrollEventThrottle: 16,
      onTouchStart: (e: GestureResponderEvent) => {
        startY.current = scrollY.current <= 0 && !refreshing ? y(e) : null;
      },
      onTouchMove: (e: GestureResponderEvent) => {
        if (startY.current === null) return;
        const dy = y(e) - startY.current;
        setDistance(dy > 0 ? Math.min(PULL_MAX, dy * 0.5) : 0);
      },
      onTouchEnd: () => {
        if (startY.current !== null && distance >= PULL_TRIGGER) onRefresh();
        startY.current = null;
        setDistance(0);
      },
    },
  };
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  header: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  content: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  flex: { flex: 1 },
  largeTitle: { flexDirection: "row", alignItems: "center", gap: Spacing.two, paddingHorizontal: Spacing.one, paddingTop: Spacing.two },
  pull: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: -Spacing.three },
});
