import { Tabs, TabList, TabSlot, TabTrigger, type TabListProps, type TabTriggerSlotProps } from 'expo-router/ui';
import type { ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { frosted } from '@/components/screen';
import { HealthIcon, MoneyIcon, MoonIcon, SummaryIcon } from '@/components/tab-icons';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Icon = ComponentType<{ color: string; strong?: boolean; size?: number }>;

/**
 * Four tabs in a floating, frosted capsule, after the iOS 26 tab bar: filled glyph + label for the selected
 * tab, tinted with the accent; outlined and gray otherwise.
 */
export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <BottomBar>
          <TabTrigger name="index" href="/" asChild>
            <Tab icon={SummaryIcon} label="Summary" />
          </TabTrigger>
          <TabTrigger name="money" href="/money" asChild>
            <Tab icon={MoneyIcon} label="Money" />
          </TabTrigger>
          <TabTrigger name="health" href="/health" asChild>
            <Tab icon={HealthIcon} label="Health" />
          </TabTrigger>
          <TabTrigger name="prayer" href="/prayer" asChild>
            <Tab icon={MoonIcon} label="Prayer" />
          </TabTrigger>
        </BottomBar>
      </TabList>
    </Tabs>
  );
}

function BottomBar({ children, style, ...props }: TabListProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const dark = theme.background === '#000000';
  return (
    <View {...props} style={[styles.bar, { paddingBottom: Math.max(insets.bottom - 6, Spacing.two) }]} pointerEvents="box-none">
      <View
        style={[
          styles.capsule,
          {
            backgroundColor: dark ? 'rgba(37,37,40,0.72)' : 'rgba(255,255,255,0.72)',
            borderColor: dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.06)',
          },
          frosted,
        ]}>
        {children}
      </View>
    </View>
  );
}

function Tab({ icon: Icon, label, isFocused, ...props }: TabTriggerSlotProps & { icon: Icon; label: string }) {
  const theme = useTheme();
  const color = isFocused ? theme.accent : theme.text;
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [styles.tab, isFocused && { backgroundColor: theme.backgroundElement }, pressed && styles.pressed]}>
      <Icon color={color} strong={isFocused} size={24} />
      <ThemedText style={[styles.label, { color, fontWeight: isFocused ? 600 : 500 }]}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: { height: '100%' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: Spacing.three },
  capsule: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 420,
    padding: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 8px 24px rgba(0,0,0,0.14)',
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1, paddingVertical: 6, borderRadius: 999 },
  label: { fontSize: 10, lineHeight: 12, letterSpacing: 0.1 },
  pressed: { opacity: 0.6 },
});
