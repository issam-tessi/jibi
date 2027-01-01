import AsyncStorage from '@react-native-async-storage/async-storage';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { CategorySettings } from '@/components/category-settings';
import { ClaudeSettings } from '@/components/claude-settings';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, SectionTitle, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { usernameFromEmail } from '@/hooks/use-app-users';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import { db } from '@/lib/db';
import { WORKOUT_DRAFT_KEY } from '@/lib/workouts';
import { useAuth } from '@/providers/auth-provider';
import { useCigarettes } from '@/providers/cigarette-provider';
import { useFinance } from '@/providers/finance-provider';
import { useGym } from '@/providers/gym-provider';
import { usePanic } from '@/providers/panic-provider';
import { usePlan } from '@/providers/plan-provider';
import { usePrayers } from '@/providers/prayer-provider';
import { usePreferences } from '@/providers/preferences-provider';
import { RELOCK_CHOICES, usePrivacy } from '@/providers/privacy-provider';
import { useSession } from '@/providers/session-provider';
import { useWorkouts } from '@/providers/workout-provider';

export default function SettingsScreen() {
  const { session, signOut } = useAuth();
  const { appearance, homeView, weekStart, setPreference, reset } = usePreferences();

  return (
    <Screen title="Settings">
      <SectionTitle title="Appearance" />
      <Card style={styles.section}>
        <Setting label="Theme">
          <Segmented
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value={appearance}
            onChange={(v) => setPreference('appearance', v)}
          />
        </Setting>
      </Card>

      <CategorySettings />

      <SectionTitle title="Home" />
      <Card style={styles.section}>
        <Setting label="Open on" hint="The Activity view Home starts with.">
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
        </Setting>
        <Setting label="Week starts on">
          <Segmented
            options={[
              { value: '1', label: 'Monday' },
              { value: '0', label: 'Sunday' },
            ]}
            value={String(weekStart) as '0' | '1'}
            onChange={(v) => setPreference('weekStart', v === '0' ? 0 : 1)}
          />
        </Setting>
      </Card>

      <PrivacySetting />

      <ClaudeSettings />

      <SectionTitle title="Account" />
      <Card style={styles.section}>
        <ThemedText type="small" themeColor="textSecondary">
          Signed in as <ThemedText type="smallBold">{usernameFromEmail(session?.user.email)}</ThemedText>
        </ThemedText>
        <Button
          title="Sign out"
          variant="secondary"
          onPress={async () => {
            if (await confirmAction('Sign out?', 'Your data stays on this device. You’ll need your password to come back.', 'Sign out', false))
              signOut();
          }}
        />
      </Card>

      <Button
        title="Reset appearance & Home settings"
        variant="danger"
        onPress={async () => {
          if (await confirmAction('Reset settings?', 'Theme, Home view, week start, gym goal and prayer city go back to their defaults. Your entries are not touched.', 'Reset'))
            reset();
        }}
      />

      <ResetData />
    </Screen>
  );
}

/** Wipes everything this person logged on this device and starts again from the default pots and categories. */
function ResetData() {
  const theme = useTheme();
  const finance = useFinance();
  const cigarettes = useCigarettes();
  const gym = useGym();
  const prayers = usePrayers();
  const workouts = useWorkouts();
  const plan = usePlan();
  const panic = usePanic();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  async function resetData() {
    setMessage(null);
    const first = await confirmAction(
      'Reset all your data?',
      'This deletes every payment, balance, category, bill, prayer, gym visit, workout and cigarette you logged on this device, and your undo history. It can’t be undone. Your profile, password, settings and routines stay.',
      'Continue'
    );
    if (!first) return;
    const sure = await confirmAction('Are you sure?', 'Everything is deleted for good, with no way to get it back.', 'Delete everything');
    if (!sure) return;

    setBusy(true);
    try {
      if (panic.active) await panic.deactivate(false);
      // A gym session in progress would otherwise be saved later against the wiped data.
      if (session.active) await session.discard();
      await db.resetProfileData();
      await AsyncStorage.removeItem(WORKOUT_DRAFT_KEY).catch(() => {});
      await Promise.all([finance.refresh(), cigarettes.refresh(), gym.refresh(), prayers.refresh(), workouts.refresh(), plan.refresh()]);
      setMessage({ text: 'Your data was reset. You’re starting fresh.', ok: true });
    } catch (e) {
      setMessage({ text: `Couldn’t reset: ${e instanceof Error ? e.message : String(e)}`, ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionTitle title="Your data" />
      <Card style={styles.section}>
        <ThemedText type="small" themeColor="textSecondary">
          Start over: delete everything you logged on this device and go back to the default pots and categories. Your
          profile, password, settings and routines stay.
        </ThemedText>
        <Button title={busy ? 'Resetting…' : 'Reset my data'} variant="danger" disabled={busy} onPress={resetData} />
        {message && (
          <ThemedText type="small" style={{ color: message.ok ? theme.income : theme.expense }}>
            {message.text}
          </ThemedText>
        )}
      </Card>
    </>
  );
}

function Setting({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={styles.setting}>
      <View style={styles.settingHeader}>
        <ThemedText type="smallBold">{label}</ThemedText>
        {hint && (
          <ThemedText type="small" themeColor="textSecondary">
            {hint}
          </ThemedText>
        )}
      </View>
      {children}
    </View>
  );
}

function PrivacySetting() {
  const theme = useTheme();
  const { enabled, locked, available, enable, disable, lock, relockMinutes, setRelockMinutes } = usePrivacy();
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
    <>
      <SectionTitle title="Privacy" />
      <Card style={styles.section}>
        <View style={styles.privacyRow}>
          <View style={styles.settingText}>
            <ThemedText type="smallBold">👁️ Hide balances with Face ID</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {available
                ? 'Hides your Card, Cash and Savings totals until you tap the eye. They hide again only after you stop using the app for the time below.'
                : 'This device or browser doesn’t support Face ID / fingerprint unlock.'}
            </ThemedText>
          </View>
          <Switch
            value={enabled}
            onValueChange={toggle}
            disabled={busy || (!available && !enabled)}
            trackColor={{ true: theme.accent }}
            accessibilityLabel="Hide balances with Face ID"
          />
        </View>
        {enabled && (
          <View style={styles.relock}>
            <ThemedText type="small" themeColor="textSecondary">
              Hide again after not using the app for
            </ThemedText>
            <Segmented
              options={RELOCK_CHOICES.map((c) => ({ value: String(c.minutes), label: c.label }))}
              value={String(relockMinutes)}
              onChange={(v) => setRelockMinutes(Number(v))}
            />
          </View>
        )}
        {enabled && !locked && <Button title="Hide balances now" variant="secondary" onPress={lock} />}
        {message && (
          <ThemedText type="small" style={{ color: theme.expense }}>
            {message}
          </ThemedText>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three },
  relock: { gap: Spacing.two },
  setting: { gap: Spacing.two },
  settingHeader: { gap: Spacing.half },
  settingText: { flex: 1, gap: Spacing.half },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
