import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { STATUSES, useStatusColors } from '@/components/modules/prayer-module';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PrayerStatus } from '@/lib/database.types';
import { today, toISODate } from '@/lib/dates';
import { PRAYERS, cityById, prayerTimes } from '@/lib/prayer-times';
import { useCigarettes } from '@/providers/cigarette-provider';
import { useGym } from '@/providers/gym-provider';
import { usePreferences } from '@/providers/preferences-provider';
import { usePrayers } from '@/providers/prayer-provider';

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Leaves the menu for another sheet (entry, smoke, workout). */
const openSheet = (href: Href) => router.replace(href);
/** Closes the menu and lands on a tab. */
const openTab = (href: Href) => router.dismissTo(href);

/** The middle button's menu: log the everyday things in a tap or two, or jump to the full screen. */
export default function QuickMenu() {
  const theme = useTheme();
  return (
    <Sheet title="Quick add">
      <Section title="Money" onOpen={() => openTab('/')}>
        <View style={styles.tiles}>
          <Tile icon="−" tint="expense" label="Payment" onPress={() => openSheet({ pathname: '/entry', params: { type: 'expense' } })} />
          <Tile icon="＋" tint="income" label="Add money" onPress={() => openSheet({ pathname: '/entry', params: { type: 'income' } })} />
          <Tile icon="⇄" label="Move" onPress={() => openSheet({ pathname: '/entry', params: { type: 'transfer' } })} />
        </View>
        <View style={styles.links}>
          <Pressable
            onPress={() => openTab({ pathname: '/insights', params: { view: 'plan', at: String(Date.now()) } })}
            accessibilityRole="link"
            hitSlop={6}>
            <ThemedText type="small" style={{ color: theme.accent }}>
              Month plan ›
            </ThemedText>
          </Pressable>
          <Pressable onPress={() => openSheet('/bill/new')} accessibilityRole="link" hitSlop={6}>
            <ThemedText type="small" style={{ color: theme.accent }}>
              ＋ Add a payment
            </ThemedText>
          </Pressable>
        </View>
      </Section>

      <Section title="Prayer" onOpen={() => openTab('/prayer')}>
        <PrayerQuick />
      </Section>

      <Section title="Health" onOpen={() => openTab({ pathname: '/health', params: { section: 'gym', at: String(Date.now()) } })}>
        <HealthQuick />
      </Section>

      <Pressable
        onPress={() => openTab('/settings')}
        accessibilityRole="button"
        accessibilityLabel="Open Settings"
        style={({ pressed }) => [pressed && styles.pressed]}>
        <Card style={styles.settingsRow}>
          <ThemedText style={styles.settingsIcon}>⚙️</ThemedText>
          <ThemedText style={styles.flex}>Settings</ThemedText>
          <ThemedText themeColor="textSecondary">›</ThemedText>
        </Card>
      </Pressable>
    </Sheet>
  );
}

function Section({ title, onOpen, children }: { title: string; onOpen: () => void; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <ThemedText type="title3" style={styles.flex} accessibilityRole="header">
          {title}
        </ThemedText>
        <Pressable
          onPress={onOpen}
          hitSlop={8}
          accessibilityRole="link"
          accessibilityLabel={`Open ${title}`}
          style={styles.openLink}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Open ›
          </ThemedText>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

function Tile({
  icon,
  label,
  hint,
  tint,
  done,
  disabled,
  onPress,
}: {
  icon: string;
  label: string;
  hint?: string;
  tint?: 'income' | 'expense';
  done?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = tint === 'income' ? theme.income : tint === 'expense' ? theme.expense : theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: theme.card },
        done && { borderColor: theme.income, borderWidth: 1.5 },
        disabled && !done && styles.disabled,
        pressed && styles.pressed,
      ]}>
      <ThemedText style={[styles.tileIcon, { color }]}>{done ? '✓' : icon}</ThemedText>
      <ThemedText type="smallBold" numberOfLines={1}>
        {label}
      </ThemedText>
      {hint && (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {hint}
        </ThemedText>
      )}
    </Pressable>
  );
}

/** The prayer that is due now (the latest whose time has come), with one-tap statuses. */
function PrayerQuick() {
  const theme = useTheme();
  const colors = useStatusColors();
  const { logs, mark } = usePrayers();
  const { prayerCity } = usePreferences();
  const city = cityById(prayerCity);
  const [error, setError] = useState<string | null>(null);

  const now = new Date();
  const day = today();
  const times = prayerTimes(now, city.lat, city.lng);
  const due = [...PRAYERS].reverse().find((p) => times[p.key] <= now);
  const logged = new Map(logs.filter((l) => l.day === day).map((l) => [l.prayer, l.status]));

  if (!due) {
    return (
      <Card>
        <ThemedText themeColor="textSecondary">
          Nothing due yet. Fajr is at {hhmm(times.fajr)}.
        </ThemedText>
      </Card>
    );
  }

  const status = logged.get(due.key);
  const earlier = PRAYERS.slice(0, PRAYERS.indexOf(due)).filter((p) => !logged.has(p.key));

  async function set(s: PrayerStatus) {
    setError(null);
    const err = await mark(day, due!.key, status === s ? null : s);
    if (err) setError(err);
  }

  return (
    <Card style={styles.prayer}>
      <View style={styles.prayerHeader}>
        <ThemedText type="headline" style={styles.flex}>
          {due.name} <ThemedText themeColor="textSecondary">{due.arabic}</ThemedText>
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {status ? 'Logged ✓' : `since ${hhmm(times[due.key])}`}
        </ThemedText>
      </View>
      <View style={styles.statuses}>
        {STATUSES.map((s) => {
          const selected = status === s.value;
          return (
            <Pressable
              key={s.value}
              onPress={() => set(s.value)}
              accessibilityRole="button"
              accessibilityLabel={`${due.name}: ${s.label}`}
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.status,
                { backgroundColor: selected ? colors[s.value] : theme.backgroundElement },
                pressed && styles.pressed,
              ]}>
              <ThemedText style={[styles.statusIcon, { color: selected ? '#ffffff' : theme.text }]}>{s.icon}</ThemedText>
              <ThemedText type="small" style={{ color: selected ? '#ffffff' : theme.textSecondary }} numberOfLines={1}>
                {s.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
      {earlier.length > 0 && (
        <Pressable onPress={() => openTab('/prayer')} accessibilityRole="link" hitSlop={6}>
          <ThemedText type="small" style={{ color: theme.accent }}>
            {earlier.map((p) => p.name).join(', ')} not logged yet ›
          </ThemedText>
        </Pressable>
      )}
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
    </Card>
  );
}

function HealthQuick() {
  const theme = useTheme();
  const { stock } = useCigarettes();
  const { visits, checkIn } = useGym();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const left = Object.values(stock).reduce((s, n) => s + Math.max(0, n), 0);
  const day = today();
  const atGymToday = visits.some((v) => toISODate(new Date(v.visited_at)) === day);

  async function gym() {
    setBusy(true);
    setError(null);
    const err = await checkIn({ at: new Date(), workout: null, note: '' });
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <>
      <View style={styles.tiles}>
        <Tile
          icon="🚬"
          label="Smoke one"
          hint={left ? `${left} left` : 'No stash'}
          disabled={!left}
          onPress={() => openSheet('/smoke')}
        />
        <Tile
          icon="💪"
          label="Gym"
          hint={atGymToday ? 'Done today' : busy ? 'Saving…' : 'Check in now'}
          done={atGymToday}
          disabled={busy || atGymToday}
          onPress={gym}
        />
        <Tile icon="🏋️" label="Workout" hint="Log sets" onPress={() => openSheet('/workout')} />
      </View>
      <View style={styles.links}>
        <Pressable
          onPress={() => openTab({ pathname: '/health', params: { section: 'packs', at: String(Date.now()) } })}
          accessibilityRole="link"
          hitSlop={6}>
          <ThemedText type="small" style={{ color: theme.accent }}>
            Packs ›
          </ThemedText>
        </Pressable>
        <Pressable
          onPress={() => openTab({ pathname: '/health', params: { section: 'workouts', at: String(Date.now()) } })}
          accessibilityRole="link"
          hitSlop={6}>
          <ThemedText type="small" style={{ color: theme.accent }}>
            Workouts ›
          </ThemedText>
        </Pressable>
      </View>
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: Spacing.two },
  sectionHeader: { flexDirection: 'row', alignItems: 'center' },
  openLink: { minHeight: 44, justifyContent: 'center', paddingLeft: Spacing.two },
  tiles: { flexDirection: 'row', gap: Spacing.two },
  tile: {
    flex: 1,
    minHeight: 88,
    borderRadius: Radius.large,
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    padding: Spacing.two,
  },
  tileIcon: { fontSize: 24, lineHeight: 30, fontWeight: 700 },
  prayer: { gap: Spacing.two },
  prayerHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  statuses: { flexDirection: 'row', gap: Spacing.one },
  status: {
    flex: 1,
    minHeight: 56,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  statusIcon: { fontSize: 18, lineHeight: 22, fontWeight: 700 },
  links: { flexDirection: 'row', gap: Spacing.four, paddingHorizontal: Spacing.one },
  settingsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 52 },
  settingsIcon: { fontSize: 20 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.6 },
});
