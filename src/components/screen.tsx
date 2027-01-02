import { useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useRef, useState, type PropsWithChildren, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BalanceCard } from '@/components/balance-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WebPull } from '@/components/web-pull';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useCigarettes } from '@/providers/cigarette-provider';
import { useFinance } from '@/providers/finance-provider';
import { useFood } from '@/providers/food-provider';
import { useGym } from '@/providers/gym-provider';
import { usePlan } from '@/providers/plan-provider';
import { usePrayers } from '@/providers/prayer-provider';
import { lookForUpdate, reloadApp } from '@/lib/app-update';
import { onScrollToTop } from '@/lib/scroll-top';
import { useSession } from '@/providers/session-provider';
import { useWorkouts } from '@/providers/workout-provider';

/** iOS overscroll (points past the top) where the hint shows, and where letting go reloads the whole page. */
const DEEP_HINT = 110;
const DEEP_PULL = 190;

/**
 * Tab screen shell on the grouped background, clear of the floating tab bar. Pull down to refresh the data;
 * keep pulling and let go to reload the whole page (on the web, the app itself).
 * Tapping the current tab again scrolls back to the top.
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
  const food = useFood();
  const session = useSession();
  const [refreshing, setRefreshing] = useState(false);
  const [pageKey, setPageKey] = useState(0);
  const [deep, setDeep] = useState<0 | 1 | 2>(0);
  const scrollRef = useRef<ScrollView>(null);
  const fade = useRef(new Animated.Value(1)).current;

  /** Rebuilds everything on the page (fresh state, scrolled to top) with a soft fade-in, and reloads the data. */
  async function reloadPage() {
    fade.setValue(0);
    setPageKey((k) => k + 1);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    Animated.timing(fade, { toValue: 1, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
    if (!refreshing) await reload();
  }

  async function reload() {
    setRefreshing(true);
    try {
      await Promise.all([
        finance.refresh(),
        cigarettes.refresh(),
        gym.refresh(),
        prayers.refresh(),
        workouts.refresh(),
        plan.refresh(),
        food.refresh(),
        session.refresh(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  useFocusEffect(useCallback(() => onScrollToTop(() => scrollRef.current?.scrollTo({ y: 0, animated: true })), []));

  // How far past the top you've pulled (iOS bounces to negative offsets).
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const over = -e.nativeEvent.contentOffset.y;
    const stage = over >= DEEP_PULL ? 2 : over >= DEEP_HINT ? 1 : 0;
    if (stage !== deep) setDeep(stage);
  };
  const onScrollEndDrag = () => {
    if (deep === 2) reloadPage();
    setDeep(0);
  };

  const pageRef = useRef<View>(null);
  const [headerEnd, setHeaderEnd] = useState(0);
  // A small pull only reloads the data; a newer version is offered in a banner (a big pull loads it too).
  const pullRefresh = () => {
    lookForUpdate();
    return reload();
  };

  return (
    <ThemedView style={styles.container}>
      {deep > 0 && (
        <View pointerEvents="none" style={[styles.deepHint, { top: insets.top + Spacing.two }]}>
          <View style={[styles.deepPill, { backgroundColor: deep === 2 ? theme.accent : theme.backgroundSelected }]}>
            <ThemedText type="smallBold" style={{ color: deep === 2 ? theme.onAccent : theme.text }}>
              {deep === 2 ? '↻ Let go to reload the whole page' : '↓ Keep pulling to reload the page'}
            </ThemedText>
          </View>
        </View>
      )}
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        {title === undefined && header !== null && (
          <View style={styles.header} onLayout={(e) => setHeaderEnd(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
            {header === undefined ? <BalanceCard /> : header}
          </View>
        )}
        <ScrollView
          ref={scrollRef}
          scrollEventThrottle={16}
          onScroll={Platform.OS === 'ios' ? onScroll : undefined}
          onScrollEndDrag={Platform.OS === 'ios' ? onScrollEndDrag : undefined}
          contentContainerStyle={[styles.content, { paddingBottom: BottomTabInset + insets.bottom + Spacing.five }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            Platform.OS === 'web' ? undefined : (
              <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={theme.textSecondary} />
            )
          }>
          <Animated.View ref={pageRef} style={[styles.moving, { opacity: fade }]}>
          {title !== undefined && (
            <View style={styles.largeTitle}>
              <ThemedText type="title" accessibilityRole="header" style={styles.flex}>
                {title}
              </ThemedText>
              {header}
            </View>
          )}
          <Fragment key={pageKey}>{children}</Fragment>
          </Animated.View>
        </ScrollView>
        {Platform.OS === 'web' && (
          <WebPull scroll={scrollRef} content={pageRef} top={headerEnd || insets.top} onRefresh={pullRefresh} onReload={reloadApp} />
        )}
      </SafeAreaView>
    </ThemedView>
  );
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
  deepHint: { position: 'absolute', left: 0, right: 0, zIndex: 10, alignItems: 'center' },
  deepPill: { borderRadius: 999, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  moving: { gap: Spacing.three },
});
