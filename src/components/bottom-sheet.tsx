import { router } from 'expo-router';
import { useEffect, useMemo, useRef, type PropsWithChildren } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * A panel that slides up from the bottom over the current screen (shown on a transparent modal route).
 * Drag it down anywhere, flick it, or tap the dimmed area to close it; it springs back if you let go early.
 * The body doesn't scroll, so the drag never fights a list: lay children out with flex to fill it.
 */
export function BottomSheet({ title, children }: PropsWithChildren<{ title: string }>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(height)).current;
  const closing = useRef(false);

  const close = useMemo(
    () => () => {
      if (closing.current) return;
      closing.current = true;
      Animated.timing(y, { toValue: height, duration: 220, useNativeDriver: true }).start(() => router.back());
    },
    [height, y]
  );
  const settle = useMemo(
    () => () => Animated.spring(y, { toValue: 0, useNativeDriver: true, damping: 22, stiffness: 220, mass: 0.9 }).start(),
    [y]
  );

  useEffect(() => {
    settle();
  }, [settle]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // Only a clear vertical drag takes over, so taps and small wobbles still reach the buttons.
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        // Capture too: a drag that starts on a button still moves the sheet (the press is cancelled).
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => y.setValue(g.dy > 0 ? g.dy : g.dy * 0.15),
        onPanResponderRelease: (_, g) => (g.dy > height * 0.22 || g.vy > 1.1 ? close() : settle()),
        onPanResponderTerminate: () => settle(),
      }),
    [close, settle, height, y]
  );

  const backdrop = y.interpolate({ inputRange: [0, height], outputRange: [0.55, 0], extrapolate: 'clamp' });

  return (
    <View style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdrop }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View
        {...pan.panHandlers}
        style={[
          styles.sheet,
          {
            marginTop: insets.top + Spacing.two,
            paddingBottom: insets.bottom + Spacing.two,
            backgroundColor: theme.background,
            transform: [{ translateY: y }],
          },
        ]}>
        <View style={styles.handleArea}>
          <View style={[styles.grabber, { backgroundColor: theme.backgroundSelected }]} />
          <View style={styles.header}>
            <ThemedText type="title3" accessibilityRole="header" style={styles.title}>
              {title}
            </ThemedText>
            <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close" style={[styles.x, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                ✕
              </ThemedText>
            </Pressable>
          </View>
        </View>
        <View style={styles.body}>{children}</View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: { backgroundColor: '#000' },
  sheet: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  handleArea: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3 },
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.two },
  title: { flex: 1 },
  x: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, paddingHorizontal: Spacing.three, gap: Spacing.two },
});
