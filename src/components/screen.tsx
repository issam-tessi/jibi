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

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useCigarettes } from '@/providers/cigarette-provider';
import { useFinance } from '@/providers/finance-provider';
import { useGym } from '@/providers/gym-provider';
import { usePrayers } from '@/providers/prayer-provider';
import { useWorkouts } from '@/providers/workout-provider';

/** Frosted-glass backdrop on web (iOS draws its own materials). */
export const frosted = (Platform.OS === 'web' ? { backdropFilter: 'blur(20px) saturate(180%)' } : null) as object | null;

const PULL_TRIGGER = 70;
const PULL_MAX = 110;

/**
 * Tab screen shell, laid out like an iOS large-title screen: the title (and optional trailing actions) scroll
 * with the content; once it scrolls away a compact bar with the inline title fades in over a frosted backdrop.
 * Content stays clear of the floating tab bar. Pull down to reload.
 */
export function Screen({
  children,
  title,
  subtitle,
  right,
}: PropsWithChildren<{ title: string; subtitle?: string; right?: ReactNode }>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const finance = useFinance();
  const cigarettes = useCigarettes();
  const gym = useGym();
  const prayers = usePrayers();
  const workouts = useWorkouts();
  const [refreshing, setRefreshing] = useState(false);
  const [compact, setCompact] = useState(false);

  async function reload() {
    setRefreshing(true);
    try {
      await Promise.all([finance.refresh(), cigarettes.refresh(), gym.refresh(), prayers.refresh(), workouts.refresh()]);
    } finally {
      setRefreshing(false);
    }
  }

  const pull = useWebPull(reload, refreshing);
  const onScroll = (e: { nativeEvent: { contentOffset: { y: number } } }) => {
    pull.onScroll?.(e);
    const next = e.nativeEvent.contentOffset.y > 36;
    if (next !== compact) setCompact(next);
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: BottomTabInset + insets.bottom + Spacing.five }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            Platform.OS === 'web' ? undefined : (
              <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={theme.textSecondary} />
            )
          }
          {...pull.handlers}
          onScroll={onScroll}
          scrollEventThrottle={16}>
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
          <View style={styles.titleRow}>
            <View style={styles.flex}>
              {subtitle && (
                <ThemedText type="label" style={styles.subtitle}>
                  {subtitle.toUpperCase()}
                </ThemedText>
              )}
              <ThemedText type="title" accessibilityRole="header">
                {title}
              </ThemedText>
            </View>
            {right}
          </View>
          {children}
        </ScrollView>
        <View
          pointerEvents="none"
          style={[
            styles.compactBar,
            { backgroundColor: theme.background + 'cc', borderBottomColor: theme.border, opacity: compact ? 1 : 0 },
            frosted,
          ]}>
          <ThemedText type="headline">{title}</ThemedText>
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

/** Pull-to-refresh for web (RefreshControl is a no-op there): drag down from the top of the list. */
function useWebPull(onRefresh: () => void, refreshing: boolean) {
  const [distance, setDistance] = useState(0);
  const scrollY = useRef(0);
  const startY = useRef<number | null>(null);

  if (Platform.OS !== 'web') return { distance: 0, handlers: {}, onScroll: undefined };

  const y = (e: GestureResponderEvent) => e.nativeEvent.touches[0]?.pageY ?? 0;
  return {
    distance,
    onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      scrollY.current = e.nativeEvent.contentOffset.y;
    },
    handlers: {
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
  flex: { flex: 1 },
  subtitle: { fontWeight: 600 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.one, paddingTop: Spacing.two },
  content: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  compactBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pull: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: -Spacing.three },
});
