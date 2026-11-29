import { router } from 'expo-router';
import type { PropsWithChildren, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Shell for modal screens, laid out like an iOS sheet: grabber, a navigation bar with Cancel on the left, the
 * title centred and an optional action on the right, then a grouped scrolling body.
 */
export function Sheet({
  title,
  right,
  dismiss = 'cancel',
  children,
}: PropsWithChildren<{ title: string; right?: ReactNode; dismiss?: 'cancel' | 'done' }>) {
  const theme = useTheme();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {Platform.OS === 'web' && <View style={[styles.grabber, { backgroundColor: theme.textMuted }]} />}
          <View style={styles.header}>
            <View style={styles.side}>
              {dismiss === 'cancel' && (
                <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cancel">
                  <ThemedText style={{ color: theme.accent }}>Cancel</ThemedText>
                </Pressable>
              )}
            </View>
            <ThemedText type="headline" numberOfLines={1} style={styles.title}>
              {title}
            </ThemedText>
            <View style={[styles.side, styles.right]}>
              {right ??
                (dismiss === 'done' && (
                  <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Done">
                    <ThemedText type="headline" style={{ color: theme.accent }}>
                      Done
                    </ThemedText>
                  </Pressable>
                ))}
            </View>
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
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 6, opacity: 0.5 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  side: { width: 84 },
  right: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center' },
  content: { gap: Spacing.four, paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.six },
});
