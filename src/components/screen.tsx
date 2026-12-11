import { useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState, type PropsWithChildren, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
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
import { onScrollToTop } from '@/lib/scroll-top';
import { useSession } from '@/providers/session-provider';
import { useWorkouts } from '@/providers/workout-provider';

/** Web pull, in points the content moves (the finger moves twice as far): refresh the data, or reload the page. */
const PULL_TRIGGER = 64;
const PULL_DEEP = 140;
const PULL_MAX = 180;
const PULL_HOLD = 52;
/** iOS overscroll (points past the top) where the hint shows, and where letting go reloads the whole page. */
const DEEP_HINT = 110;
const DEEP_PULL = 190;

/**
 * Tab screen shell on the grouped background, clear of the floating tab bar. Pull down to refresh the data;
 * keep pulling (on iOS) and let go to reload the whole page, which also resets everything on it.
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

  const pull = useWebPull(reload, reloadPage, refreshing);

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
          <View style={styles.header} onLayout={(e) => pull.setTop(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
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
          }
          {...pull.handlers}>
          <Animated.View style={[styles.moving, { opacity: fade, transform: [{ translateY: pull.offset }] }]}>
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
        {Platform.OS === 'web' && <PullIndicator offset={pull.offset} refreshing={refreshing} top={pull.top || insets.top} />}
      </SafeAreaView>
    </ThemedView>
  );
}

/**
 * Pull-to-refresh for the web (RefreshControl does nothing there), built to stay smooth: the finger drives an
 * animated value, so nothing re-renders while you drag. Pull and let go to reload the data; pull further, past
 * the second notch, to reload the whole page.
 */
function useWebPull(onRefresh: () => Promise<void> | void, onReloadPage: () => Promise<void> | void, refreshing: boolean) {
  const offset = useRef(new Animated.Value(0)).current;
  const [top, setTop] = useState(0);
  const scrollY = useRef(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const dir = useRef<'down' | 'other' | null>(null);
  const current = useRef(0);
  const busy = useRef(false);

  // Spring back once the refresh is over.
  useEffect(() => {
    if (!refreshing && busy.current) {
      busy.current = false;
      Animated.spring(offset, { toValue: 0, useNativeDriver: false, bounciness: 0, speed: 16 }).start();
    }
  }, [refreshing, offset]);

  if (Platform.OS !== 'web') return { offset, top, setTop, handlers: {} };

  const point = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches[0];
    return t ? { x: t.pageX, y: t.pageY } : null;
  };
  const settle = (to: number) => Animated.spring(offset, { toValue: to, useNativeDriver: false, bounciness: 0, speed: 16 }).start();

  return {
    offset,
    top,
    setTop,
    handlers: {
      onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
        scrollY.current = e.nativeEvent.contentOffset.y;
      },
      scrollEventThrottle: 16,
      onTouchStart: (e: GestureResponderEvent) => {
        start.current = scrollY.current <= 0 && !busy.current ? point(e) : null;
        dir.current = null;
        current.current = 0;
      },
      onTouchMove: (e: GestureResponderEvent) => {
        const p = point(e);
        if (!start.current || !p) return;
        const dx = p.x - start.current.x;
        const dy = p.y - start.current.y;
        // Decide once: a mostly-downward drag from the top is a pull; anything else (swiping a strip, scrolling) isn't.
        if (!dir.current && Math.abs(dx) + Math.abs(dy) > 8) dir.current = dy > Math.abs(dx) && scrollY.current <= 0 ? 'down' : 'other';
        if (dir.current !== 'down') return;
        // Resistance: half the finger's travel, easing off towards the end.
        const raw = Math.max(0, dy * 0.5);
        const d = raw < PULL_DEEP ? raw : Math.min(PULL_MAX, PULL_DEEP + (raw - PULL_DEEP) * 0.4);
        current.current = d;
        offset.setValue(d);
      },
      onTouchEnd: () => {
        const d = current.current;
        start.current = null;
        current.current = 0;
        if (dir.current !== 'down') return;
        dir.current = null;
        if (refreshing) settle(0);
        else if (d >= PULL_DEEP) {
          busy.current = true;
          settle(PULL_HOLD);
          onReloadPage();
        } else if (d >= PULL_TRIGGER) {
          busy.current = true;
          settle(PULL_HOLD);
          onRefresh();
        } else settle(0);
      },
    },
  };
}

/** The pill above the content while pulling: arrow, then "let go to refresh", then "let go to reload the page". */
function PullIndicator({ offset, refreshing, top }: { offset: Animated.Value; refreshing: boolean; top: number }) {
  const theme = useTheme();
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  // Only the pill re-renders, and only when the stage changes.
  useEffect(() => {
    const id = offset.addListener(({ value }) => {
      const next = value >= PULL_DEEP ? 2 : value >= PULL_TRIGGER ? 1 : 0;
      setStage((s) => (s === next ? s : next));
    });
    return () => offset.removeListener(id);
  }, [offset]);

  const opacity = offset.interpolate({ inputRange: [0, 24, PULL_MAX], outputRange: [0, 1, 1], extrapolate: 'clamp' });
  const translateY = offset.interpolate({ inputRange: [0, PULL_MAX], outputRange: [-36, PULL_MAX - 44], extrapolate: 'clamp' });
  const rotate = offset.interpolate({ inputRange: [0, PULL_TRIGGER], outputRange: ['0deg', '180deg'], extrapolate: 'clamp' });
  const deep = stage === 2 && !refreshing;

  return (
    <Animated.View pointerEvents="none" style={[styles.pullWrap, { top, opacity, transform: [{ translateY }] }]}>
      <View style={[styles.pullPill, { backgroundColor: deep ? theme.accent : theme.card, borderColor: theme.border }]}>
        {refreshing ? (
          <ActivityIndicator size="small" color={theme.textSecondary} />
        ) : stage === 0 ? (
          <Animated.Text style={[styles.arrow, { color: theme.textSecondary, transform: [{ rotate }] }]}>↓</Animated.Text>
        ) : (
          <ThemedText type="smallBold" style={{ color: deep ? theme.onAccent : theme.text }}>
            {deep ? '↻ Let go to reload the whole page' : '↻ Let go to refresh · pull more to reload the page'}
          </ThemedText>
        )}
      </View>
    </Animated.View>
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
  pullWrap: { position: 'absolute', left: 0, right: 0, zIndex: 10, alignItems: 'center' },
  pullPill: { minWidth: 40, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.three, alignItems: 'center', justifyContent: 'center' },
  arrow: { fontSize: 18, fontWeight: 700 },
});
