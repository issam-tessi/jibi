import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { usernameFromEmail } from '@/hooks/use-app-users';
import { useTheme } from '@/hooks/use-theme';
import { APP_USERS } from '@/lib/users';
import { useAuth } from '@/providers/auth-provider';

/** The signed-in person's avatar at the top right of each tab; opens Settings, as in Apple's own apps. */
export function ProfileButton() {
  const theme = useTheme();
  const { session } = useAuth();
  const username = usernameFromEmail(session?.user.email);
  const user = APP_USERS.find((u) => u.username === username);
  return (
    <Pressable
      onPress={() => router.push('/settings')}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Account and settings"
      style={({ pressed }) => [styles.avatar, { backgroundColor: theme.backgroundElement }, pressed && styles.pressed]}>
      <ThemedText style={styles.emoji}>{user?.icon ?? '👤'}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 20, lineHeight: 24 },
  pressed: { opacity: 0.6 },
});
