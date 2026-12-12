import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { PackArt } from '@/components/cig-art';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip } from '@/components/ui';
import { Wheel, range } from '@/components/wheel';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { BRANDS, allBrands, brandById } from '@/lib/cigarettes';
import { addDays, formatDay, toISODate, today, yesterday } from '@/lib/dates';
import { SMOKE_WINDOW_DAYS, useCigarettes } from '@/providers/cigarette-provider';

const COUNTS = range(0, 80, 1);

/**
 * Log smokes after the fact: pick the day, roll how many you smoked in total, save. Adds the missing ones
 * (spread over the day so the stats stay right) or removes extras if you'd logged too many.
 */
export default function SmokesDayScreen() {
  const theme = useTheme();
  const { smokes, stock, setDayCount } = useCigarettes();
  const [day, setDay] = useState(yesterday());
  const logged = smokes.filter((s) => toISODate(new Date(s.smoked_at)) === day);
  const [count, setCount] = useState<number | null>(null);
  const total = count ?? logged.length;
  const brands = allBrands([...Object.keys(stock), ...smokes.map((s) => s.brand)]);
  const [brand, setBrand] = useState(logged[0]?.brand ?? smokes[0]?.brand ?? brands[0]?.id ?? BRANDS[0].id);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const oldest = addDays(today(), -(SMOKE_WINDOW_DAYS - 1));
  const diff = total - logged.length;
  const left = stock[brand] ?? 0;

  const pickDay = (d: string) => {
    setDay(d);
    setCount(null);
    setMessage(null);
  };

  async function save() {
    setBusy(true);
    setMessage(null);
    const err = await setDayCount(day, total, brand);
    setBusy(false);
    if (err) return setMessage(err);
    setCount(null);
    setMessage(`✓ ${formatDay(day)}: ${total} cigarette${total === 1 ? '' : 's'}`);
  }

  return (
    <Sheet title="Log past smokes">
      <View style={[styles.day, { backgroundColor: theme.backgroundElement }]}>
        <Step label="‹" disabled={day <= oldest} onPress={() => pickDay(addDays(day, -1))} />
        <ThemedText type="headline" style={styles.dayText}>
          📅 {formatDay(day)}
        </ThemedText>
        <Step label="›" disabled={day >= today()} onPress={() => pickDay(addDays(day, 1))} />
      </View>
      <View style={styles.chips}>
        {[
          ['Yesterday', yesterday()],
          ['2 days ago', addDays(today(), -2)],
          ['3 days ago', addDays(today(), -3)],
          ['Today', today()],
        ].map(([label, d]) => (
          <Chip key={label} label={label} selected={day === d} onPress={() => pickDay(d)} />
        ))}
      </View>

      <View style={[styles.counter, { backgroundColor: theme.card }]}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          How many did you smoke that day, in total?
        </ThemedText>
        <View style={styles.wheel}>
          <Wheel key={day} label="cigarettes" values={COUNTS} value={total} onChange={setCount} />
        </View>
        <View style={styles.chips}>
          {[5, 10, 15, 20].map((n) => (
            <Chip key={n} label={n === 20 ? '20 · a pack' : String(n)} selected={total === n} onPress={() => setCount(n)} />
          ))}
        </View>
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          {logged.length ? `${logged.length} already logged that day` : 'Nothing logged that day yet'}
          {diff > 0 ? ` · adds ${diff}` : diff < 0 ? ` · removes ${-diff}` : ''}
        </ThemedText>
      </View>

      {diff > 0 && (
        <>
          <ThemedText type="smallBold">Which ones?</ThemedText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.brands}>
            {(brands.length ? brands : BRANDS).map((b) => {
              const selected = b.id === brand;
              return (
                <Pressable
                  key={b.id}
                  onPress={() => setBrand(b.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[styles.brand, { borderColor: selected ? theme.text : 'transparent', backgroundColor: theme.backgroundElement }]}>
                  <PackArt style={b.style} name={b.name} size={32} />
                  <ThemedText type="small" numberOfLines={1}>
                    {b.name}
                  </ThemedText>
                </Pressable>
              );
            })}
          </ScrollView>
          {diff > left && (
            <ThemedText type="small" themeColor="textSecondary">
              Only {Math.max(0, left)} {brandById(brand).name} left in your packs — the count is saved anyway; log the pack you bought to keep the stock right.
            </ThemedText>
          )}
        </>
      )}

      {message && (
        <ThemedText type="smallBold" style={{ color: message.startsWith('✓') ? theme.income : theme.expense }}>
          {message}
        </ThemedText>
      )}
      <Button
        title={busy ? 'Saving…' : diff === 0 ? 'Nothing to change' : `Save · ${total} on ${formatDay(day)}`}
        disabled={busy || diff === 0}
        onPress={save}
      />
      <Button title="Done" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </Sheet>
  );
}

function Step({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} accessibilityRole="button" style={[styles.step, { backgroundColor: theme.card }, disabled && { opacity: 0.35 }]}>
      <ThemedText type="headline">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  day: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two, borderRadius: Radius.large },
  dayText: { flex: 1, textAlign: 'center' },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'center' },
  counter: { borderRadius: Radius.large, padding: Spacing.three, gap: Spacing.two },
  wheel: { flexDirection: 'row', alignSelf: 'center', width: 160 },
  center: { textAlign: 'center' },
  brands: { gap: Spacing.two },
  brand: { alignItems: 'center', gap: Spacing.one, padding: Spacing.two, borderRadius: Radius.medium, borderWidth: 2, width: 92 },
});
