import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { CategorySettings } from '@/components/category-settings';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Card, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { usernameFromEmail } from '@/hooks/use-app-users';
import { useTheme } from '@/hooks/use-theme';
import { APP_USERS } from '@/lib/users';
import { useAuth } from '@/providers/auth-provider';
import { usePreferences } from '@/providers/preferences-provider';
import { usePrivacy } from '@/providers/privacy-provider';

/** Settings, opened from the avatar on every tab: grouped like the iOS Settings app. */
export default function SettingsScreen() {
  const theme = useTheme();
  const { session, signOut } = useAuth();
  const { appearance, homeView, weekStart, setPreference, reset } = usePreferences();
  const username = usernameFromEmail(session?.user.email);
  const user = APP_USERS.find((u) => u.username === username);

  return (
    <Sheet title="Settings" dismiss="done">
      <Card style={styles.profile}>
        <View style={[styles.avatar, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText style={styles.avatarEmoji}>{user?.icon ?? '👤'}</ThemedText>
        </View>
        <View style={styles.flex}>
          <ThemedText type="title3">{user?.display_name ?? username}</ThemedText>
          <ThemedText type="label">Data stays on this device</ThemedText>
        </View>
      </Card>

      <Group header="Appearance">
        <Row label="Theme" stacked>
          <Segmented
            options={[
              { value: 'system', label: 'Automatic' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value={appearance}
            onChange={(v) => setPreference('appearance', v)}
          />
        </Row>
      </Group>

      <Group header="Money" footer="Activity opens on this view, and weeks start on this day everywhere.">
        <Row label="Activity opens on" stacked>
          <Segmented
            options={[
              { value: 'recent', label: 'Recent' },
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
            ]}
            value={homeView}
            onChange={(v) => setPreference('homeView', v)}
          />
        </Row>
        <Row label="Week starts on" stacked divider>
          <Segmented
            options={[
              { value: '1', label: 'Monday' },
              { value: '0', label: 'Sunday' },
            ]}
            value={String(weekStart) as '0' | '1'}
            onChange={(v) => setPreference('weekStart', v === '0' ? 0 : 1)}
          />
        </Row>
      </Group>

      <PrivacyGroup />

      <CategorySettings />

      <Group>
        <ActionRow label="Reset Appearance and Money Settings" onPress={reset} />
        <ActionRow label="Sign Out" destructive onPress={signOut} divider />
      </Group>
    </Sheet>
  );
}

/** Grouped section: small uppercase header, rounded card, optional footer note. */
function Group({ header, footer, children }: { header?: string; footer?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      {header && (
        <ThemedText type="label" style={styles.groupHeader}>
          {header.toUpperCase()}
        </ThemedText>
      )}
      <Card style={styles.groupCard}>{children}</Card>
      {footer && (
        <ThemedText type="label" style={styles.groupFooter}>
          {footer}
        </ThemedText>
      )}
    </View>
  );
}

function Row({
  label,
  stacked,
  divider,
  children,
}: {
  label: string;
  stacked?: boolean;
  divider?: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        stacked ? styles.stackedRow : styles.row,
        divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
      ]}>
      <ThemedText style={!stacked && styles.flex}>{label}</ThemedText>
      {children}
    </View>
  );
}

function ActionRow({
  label,
  onPress,
  destructive,
  divider,
}: {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  divider?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
        pressed && styles.pressed,
      ]}>
      <ThemedText style={{ color: destructive ? theme.expense : theme.accent }}>{label}</ThemedText>
    </Pressable>
  );
}

function PrivacyGroup() {
  const theme = useTheme();
  const { enabled, locked, available, enable, disable, lock } = usePrivacy();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setBusy(true);
    setMessage(null);
    const ok = next ? await enable() : await disable();
    setBusy(false);
    if (!ok) setMessage(next ? 'Face ID was cancelled or isn’t available.' : 'Face ID is needed to turn the lock off.');
  }

  return (
    <Group
      header="Privacy"
      footer={
        message ??
        (available
          ? 'Hides your Card, Cash and Savings totals until you unlock them. They hide again when you leave the app.'
          : 'This device or browser doesn’t support Face ID or fingerprint unlock.')
      }>
      <Row label="Hide Balances with Face ID">
        <Switch
          value={enabled}
          onValueChange={toggle}
          disabled={busy || (!available && !enabled)}
          trackColor={{ true: theme.income }}
          accessibilityLabel="Hide balances with Face ID"
        />
      </Row>
      {enabled && !locked && <ActionRow label="Hide Balances Now" onPress={lock} divider />}
    </Group>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  avatar: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  avatarEmoji: { fontSize: 32, lineHeight: 38 },
  group: { gap: 6 },
  groupHeader: { paddingHorizontal: Spacing.three },
  groupFooter: { paddingHorizontal: Spacing.three },
  groupCard: { paddingVertical: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 44, paddingVertical: Spacing.two },
  stackedRow: { gap: Spacing.two, paddingVertical: Spacing.three },
  pressed: { opacity: 0.6 },
});
