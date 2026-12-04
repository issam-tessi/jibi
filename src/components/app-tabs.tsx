import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { router } from 'expo-router';
import { Tabs, TabList, TabSlot, TabTrigger, type TabListProps, type TabTriggerSlotProps } from 'expo-router/ui';
import { type ComponentType } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo } from '@/components/logo';
import { scrollToTop } from '@/lib/scroll-top';
import { HealthIcon, InsightsIcon, MoneyIcon, PrayerIcon } from '@/components/tab-icons';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

type Icon = ComponentType<{ color: string; strong?: boolean; size?: number }>;

const BAR_HEIGHT = 62;
const glass = isLiquidGlassAvailable();

/**
 * Four tabs around the My GTA logo in a floating bar: Liquid Glass on iOS 26, a frosted capsule elsewhere.
 * The logo opens the quick menu (log a payment, a prayer, a smoke, a gym visit… or jump to a screen).
 * Settings stays a tab route, reached from the quick menu, so it has no button in the bar.
 */
export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <BottomBar>
          <TabTrigger name="index" href="/" asChild>
            <Tab icon={MoneyIcon} label="Money" />
          </TabTrigger>
          <TabTrigger name="insights" href="/insights" asChild>
            <Tab icon={InsightsIcon} label="Insights" />
          </TabTrigger>
          <QuickButton />
          <TabTrigger name="prayer" href="/prayer" asChild>
            <Tab icon={PrayerIcon} label="Prayer" />
          </TabTrigger>
          <TabTrigger name="health" href="/health" asChild>
            <Tab icon={HealthIcon} label="Health" />
          </TabTrigger>
          <TabTrigger name="settings" href="/settings" style={styles.hidden} />
        </BottomBar>
      </TabList>
    </Tabs>
  );
}

function QuickButton() {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push('/quick')}
      accessibilityRole="button"
      accessibilityLabel="Quick add"
      accessibilityHint="Log a payment, prayer, cigarette or gym visit, or open a screen"
      style={({ pressed }) => [styles.quick, pressed && styles.quickPressed]}>
      <View style={[styles.quickRing, { borderColor: theme.accent }]}>
        <Logo size={42} />
      </View>
    </Pressable>
  );
}

function BottomBar({ children, style, ...props }: TabListProps) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom - Spacing.two, Spacing.two);

  const surface = glass ? (
    <GlassView style={StyleSheet.absoluteFill} glassEffectStyle="regular" />
  ) : (
    <View
      style={[
        StyleSheet.absoluteFill,
        styles.frost,
        {
          backgroundColor: scheme === 'dark' ? 'rgba(32,22,46,0.8)' : 'rgba(255,255,255,0.8)',
          borderColor: theme.border,
        },
      ]}
    />
  );

  return (
    <View {...props} style={[styles.bar, { bottom }]} accessibilityRole="tablist">
      {surface}
      <View style={styles.row}>{children}</View>
    </View>
  );
}

function Tab({ icon: Icon, label, isFocused, onPress, ...props }: TabTriggerSlotProps & { icon: Icon; label: string }) {
  const theme = useTheme();
  const color = isFocused ? theme.accent : theme.textSecondary;
  return (
    <Pressable
      {...props}
      onPress={(e) => {
        // Tapping the tab you're on takes you back to the top of it.
        if (isFocused) scrollToTop();
        onPress?.(e);
      }}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [styles.tab, isFocused && { backgroundColor: theme.accent + '1A' }, pressed && styles.pressed]}>
      <Icon color={color} strong={isFocused} size={24} />
      <ThemedText style={[styles.label, { color }, isFocused && styles.labelOn]} numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: { height: '100%' },
  bar: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    height: BAR_HEIGHT,
    maxWidth: 520,
    alignSelf: 'center',
    borderRadius: BAR_HEIGHT / 2,
    overflow: 'hidden',
    boxShadow: '0 8px 28px rgba(0,0,0,0.14), 0 1px 3px rgba(0,0,0,0.06)',
  },
  frost: {
    borderRadius: BAR_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
    ...(Platform.OS === 'web' ? { backdropFilter: 'blur(24px) saturate(180%)' } : null),
  },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 5 },
  tab: {
    flex: 1,
    height: BAR_HEIGHT - 10,
    borderRadius: (BAR_HEIGHT - 10) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  label: { fontSize: 10, lineHeight: 12, fontWeight: 500 },
  labelOn: { fontWeight: 600 },
  pressed: { opacity: 0.6 },
  hidden: { display: 'none' },
  quick: { width: 64, height: BAR_HEIGHT - 6, alignItems: 'center', justifyContent: 'center' },
  quickRing: { padding: 2, borderRadius: 14, borderWidth: 2 },
  quickPressed: { transform: [{ scale: 0.92 }] },
});

