import { router } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Shell for modal screens: an iOS sheet nav bar (Cancel leading, centred title) over a grouped, scrolling body. */
/** `closeLabel` replaces "Cancel" when closing keeps what's on screen (e.g. a session that keeps running). */
export function Sheet({ title, closeLabel = 'Cancel', children }: PropsWithChildren<{ title: string; closeLabel?: string }>) {
  const theme = useTheme();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[styles.grabber, { backgroundColor: theme.backgroundSelected }]} />
          <View style={styles.header}>
            <Pressable onPress={close} hitSlop={12} accessibilityRole="button" style={styles.side}>
              <ThemedText style={{ color: theme.accent }}>{closeLabel}</ThemedText>
            </Pressable>
            <ThemedText type="headline" style={styles.title} numberOfLines={1} accessibilityRole="header">
              {title}
            </ThemedText>
            <View style={styles.side} />
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center' },
  safeArea: { flex: 1, width: '100%', maxWidth: 560 },
  flex: { flex: 1 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: Spacing.two },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: Spacing.three,
  },
  side: { minWidth: 72, minHeight: 44, justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center' },
  content: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.six,
  },
});
