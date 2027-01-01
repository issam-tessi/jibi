import { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { lookForUpdate, onUpdateReady, reloadApp } from '@/lib/app-update';

/** How often an app left open looks for a new version; it also looks when it comes back to the front or you pull to refresh. */
const EVERY_MS = 10 * 60_000;

/** Web: says when a newer version is online. Loading it waits for a tap, so nothing half-typed is lost. */
export function UpdateBanner() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || ready) return;
    const look = () => {
      if (AppState.currentState === 'active') lookForUpdate();
    };
    const off = onUpdateReady(() => setReady(true));
    const timer = setInterval(look, EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') look();
    });
    return () => {
      off();
      clearInterval(timer);
      sub.remove();
    };
  }, [ready]);

  if (!ready) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={reloadApp}
      style={[styles.banner, { top: insets.top + Spacing.two, backgroundColor: theme.accent }]}>
      <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
        ✨ New version ready · Tap to update
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { position: 'absolute', alignSelf: 'center', zIndex: 100, borderRadius: 999, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
});
