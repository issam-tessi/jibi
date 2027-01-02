import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BarChart } from '@/components/bar-chart';
import { DateStepper } from '@/components/entry-form';
import { FoodIcon } from '@/components/food-icon';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, SectionTitle } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addDays, today } from '@/lib/dates';
import { between, dayRange, kcalRange, kindOfHour, MEAL_KINDS, roundly, standing, total, zoneOf, type FoodProfile, type Macros, type Meal } from '@/lib/food';
import { iconOf } from '@/lib/food-icons';
import { useClaude } from '@/providers/claude-provider';
import { dayOfMeal, useFood } from '@/providers/food-provider';

const num = (v: number) => Math.round(v).toLocaleString('fr-FR').replace(/\u202f/g, ' ');
const timeOf = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const openGoal = () => router.push('/food-goal');

/** Food: what a day adds up to against your goal, its meals, and the last week. */
export function FoodModule() {
  const { meals, profile, loading, error } = useFood();
  const [day, setDay] = useState(today());
  const eaten = meals.filter((m) => dayOfMeal(m) === day).reverse();

  if (loading) return null;
  return (
    <>
      <DateStepper value={day} onChange={setDay} />
      <DayCard meals={eaten} profile={profile} isToday={day === today()} />
      {error && <ThemedText type="small">{error}</ThemedText>}
      <ShareWithClaude />
      {meals.length === 0 && <HowTo />}
      <Meals meals={eaten} day={day} />
      <Usuals meals={meals} day={day} />
      <Week meals={meals} profile={profile} day={day} onSelect={setDay} />
    </>
  );
}

function DayCard({ meals, profile, isToday }: { meals: Meal[]; profile: FoodProfile | null; isToday: boolean }) {
  const theme = useTheme();
  const sum = total(meals);
  const { low, high } = dayRange(meals);
  const zone = profile && zoneOf(profile.kcal);
  const eaten = meals.length ? between(low, high) : '0';
  const status = profile && standing(sum.kcal, profile.kcal, isToday);
  return (
    <View style={[styles.hero, { backgroundColor: theme.hero }]}>
      <View
        accessible
        accessibilityLabel={`Eaten: ${eaten.replace('–', ' to ')} calories.${zone ? ` Your zone: ${zone.low} to ${zone.high}. ${status}.` : ''}`}
        style={styles.heroTop}>
        <ThemedText type="small" style={{ color: theme.heroTextSecondary }}>
          {isToday ? 'Eaten today' : 'Eaten'}
        </ThemedText>
        <ThemedText style={[styles.big, { color: theme.heroText }]}>
          {eaten}
          <ThemedText style={{ color: theme.heroTextSecondary }}> kcal</ThemedText>
        </ThemedText>
        {zone && (
          <>
            <ZoneBar low={low} high={high} zone={zone} />
            <ThemedText type="headline" style={{ color: theme.heroText }}>
              {status}
            </ThemedText>
            <ThemedText type="small" style={{ color: theme.heroTextSecondary }}>
              <ThemedText type="small" style={styles.zoneText}>
                ▌
              </ThemedText>
              Your zone: {between(zone.low, zone.high)} a day
            </ThemedText>
          </>
        )}
      </View>
      <View style={styles.macros}>
        <MacroBar label="Protein" value={sum.protein} goal={profile?.protein} color="#FF5C9A" />
        <MacroBar label="Carbs" value={sum.carbs} goal={profile?.carbs} color="#FFD23F" />
        <MacroBar label="Fat" value={sum.fat} goal={profile?.fat} color="#2EC4D6" />
      </View>
      <Pressable onPress={openGoal} accessibilityRole="button" style={styles.goalLink}>
        <ThemedText type="smallBold" style={styles.heroLink}>
          {profile ? 'Change goal ›' : 'Work out my goal ›'}
        </ThemedText>
      </Pressable>
    </View>
  );
}

/** Solid up to what you've surely eaten, faded up to what it may be, with the zone to land in marked behind. */
function ZoneBar({ low, high, zone }: { low: number; high: number; zone: { low: number; high: number } }) {
  const max = Math.max(zone.high * 1.15, high * 1.05);
  const at = (v: number) => `${(v / max) * 100}%` as const;
  const color = low > zone.high ? '#FF9F1C' : '#FFFFFF';
  return (
    <View style={styles.bar}>
      <View style={[styles.zone, { left: at(zone.low), width: at(zone.high - zone.low) }]} />
      <View style={styles.barTrack}>
        <View style={[styles.maybe, { width: at(high), backgroundColor: color }]} />
        <View style={[styles.sure, { width: at(low), backgroundColor: color }]} />
      </View>
    </View>
  );
}

/** Grams to the nearest 5; small amounts to the gram. */
const near = (v: number) => (v < 10 ? Math.round(v) : Math.round(v / 5) * 5);

function MacroBar({ label, value, goal, color }: { label: string; value: number; goal?: number; color: string }) {
  const theme = useTheme();
  return (
    <View style={styles.flex}>
      <ThemedText type="small" style={{ color: theme.heroTextSecondary }}>
        {label}
      </ThemedText>
      <ThemedText type="smallBold" style={{ color: theme.heroText }}>
        {value >= 1 ? `~${near(value)}` : 0}
        {goal ? ` / ${near(goal)}` : ''} g
      </ThemedText>
      <View style={styles.track}>
        <View style={[styles.fill, { backgroundColor: color, width: `${goal ? Math.min(100, (value / goal) * 100) : 0}%` }]} />
      </View>
    </View>
  );
}

/** Connected to Claude, but this area's switch is off: photos sent there couldn't land here. */
function ShareWithClaude() {
  const { connection, setArea } = useClaude();
  if (!connection || connection.areas.includes('food')) return null;
  return (
    <Card style={styles.card}>
      <ThemedText type="smallBold">📸 Log meals by sending Claude a photo</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Lets Claude read your meals and goal (with your height and weight) and add meals here. You can switch it off in Settings.
      </ThemedText>
      <Button title="Turn on" onPress={() => setArea('food', true)} />
    </Card>
  );
}

function HowTo() {
  return (
    <Card style={styles.card}>
      <ThemedText type="smallBold">For a better estimate</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Take the photo from an angle, with the whole plate and a fork or a glass in it for scale. Say what can’t be seen: fried or grilled, sugar
        in the coffee, half left on the plate.
      </ThemedText>
    </Card>
  );
}

function Meals({ meals, day }: { meals: Meal[]; day: string }) {
  const theme = useTheme();
  return (
    <>
      <SectionTitle
        title={day === today() ? 'Today’s meals' : 'Meals'}
        right={
          <Pressable
            onPress={() => router.push({ pathname: '/meal/[id]', params: { id: 'new', day } })}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.touch}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              ＋ Add by hand
            </ThemedText>
          </Pressable>
        }
      />
      <Card style={styles.list}>
        {meals.length === 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            Nothing logged {day === today() ? 'yet' : 'this day'}.
          </ThemedText>
        )}
        {meals.map((m) => (
          <MealRow key={m.id} meal={m} />
        ))}
      </Card>
    </>
  );
}

function MealRow({ meal }: { meal: Meal }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/meal/[id]', params: { id: meal.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${meal.name}, ${kcalRange(meal)} calories. Open`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <FoodIcon id={iconOf(meal)} size={40} />
      <View style={styles.flex}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {meal.name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {MEAL_KINDS.find((k) => k.id === meal.kind)?.label} {timeOf(meal.eaten_at)} · ~{near(meal.protein)} g protein
        </ThemedText>
      </View>
      <View style={styles.right}>
        <ThemedText type="smallBold">{kcalRange(meal)}</ThemedText>
        <ThemedText type="small" themeColor="textMuted">
          kcal
        </ThemedText>
      </View>
    </Pressable>
  );
}

/** Meals eaten more than once, one tap to log again. */
function Usuals({ meals, day }: { meals: Meal[]; day: string }) {
  const theme = useTheme();
  const { saveMeal } = useFood();
  const [error, setError] = useState<string | null>(null);
  const groups = new Map<string, { meal: Meal; times: number }>();
  for (const m of meals) {
    const key = m.name.toLowerCase();
    const g = groups.get(key);
    if (g) g.times++;
    else groups.set(key, { meal: m, times: 1 });
  }
  const usual = [...groups.values()].filter((g) => g.times > 1).sort((a, b) => b.times - a.times).slice(0, 6);
  if (!usual.length) return null;

  async function again(meal: Meal) {
    const now = new Date();
    const [y, mo, d] = day.split('-').map(Number);
    const old = new Date(meal.eaten_at);
    const at = day === today() ? now : new Date(y, mo - 1, d, old.getHours(), old.getMinutes());
    const { id: _id, created_at: _created, ...rest } = meal;
    // Already your numbers: nothing was corrected in this copy.
    setError(await saveMeal({ ...rest, corrected: false, eaten_at: at.toISOString(), kind: day === today() ? kindOfHour(now.getHours()) : meal.kind }));
  }

  return (
    <>
      <SectionTitle title="Eat it again" />
      <View style={styles.chips}>
        {usual.map(({ meal }) => (
          <Pressable
            key={meal.id}
            onPress={() => again(meal)}
            accessibilityRole="button"
            accessibilityLabel={`Log ${meal.name} again, ${kcalRange(meal)} calories`}
            style={({ pressed }) => [styles.usual, { backgroundColor: theme.card }, pressed && styles.pressed]}>
            <FoodIcon id={iconOf(meal)} size={40} />
            <ThemedText type="small" numberOfLines={2} style={styles.center}>
              {meal.name}
            </ThemedText>
            <ThemedText type="smallBold">{kcalRange(meal)}</ThemedText>
          </Pressable>
        ))}
      </View>
      {error && <ThemedText type="small">{error}</ThemedText>}
    </>
  );
}

function Week({ meals, profile, day, onSelect }: { meals: Meal[]; profile: FoodProfile | null; day: string; onSelect: (day: string) => void }) {
  const theme = useTheme();
  // The week that ends today, or on the chosen day when that's further back.
  const last = day > addDays(today(), -7) ? today() : day;
  const days = Array.from({ length: 7 }, (_, i) => addDays(last, i - 6));
  const sums = days.map((d) => total(meals.filter((m) => dayOfMeal(m) === d)));
  if (!sums.some((s) => s.kcal > 0)) return null;
  // Averages leave out days without meals, and today while it isn't over.
  const full = sums.filter((s, i) => s.kcal > 0 && days[i] !== today());
  const mean = (k: keyof Macros) => Math.round(full.reduce((t, s) => t + s[k], 0) / full.length);
  return (
    <>
      <SectionTitle title="7 days" />
      <Card style={styles.card}>
        <BarChart
          bars={days.map((d, i) => ({ key: d, value: sums[i].kcal, label: weekday(d) }))}
          color={theme.accent}
          selectedKey={day}
          onSelect={(d) => d && onSelect(d)}
          reference={profile ? { value: profile.kcal, label: `goal ~${num(roundly(profile.kcal))}` } : undefined}
          formatValue={(v) => `~${num(roundly(v))} kcal`}
          height={110}
        />
        {full.length > 0 && (
          <ThemedText type="small">
            On average about {num(roundly(mean('kcal')))} kcal and {near(mean('protein'))} g of protein a day
            {profile ? `, ${describe(mean('kcal'), profile.kcal)}` : ''}.
          </ThemedText>
        )}
        <ThemedText type="small" themeColor="textMuted">
          Only days with meals count, without today. A day with a missing meal looks lower than it was.
        </ThemedText>
      </Card>
    </>
  );
}
const weekday = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' });
};
const describe = (kcal: number, goal: number) => {
  const zone = zoneOf(goal);
  return kcal < zone.low ? `about ${num(roundly(zone.low - kcal))} under your zone` : kcal > zone.high ? `about ${num(roundly(kcal - zone.high))} above your zone` : 'in your zone';
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { borderRadius: Radius.large, padding: Spacing.three, gap: Spacing.three },
  heroTop: { gap: Spacing.one },
  big: { fontSize: 34, lineHeight: 42, fontWeight: 700, fontVariant: ['tabular-nums'] },
  bar: { height: 28, justifyContent: 'center', marginVertical: Spacing.one },
  barTrack: { height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' },
  zone: { position: 'absolute', top: 0, bottom: 0, borderRadius: 6, backgroundColor: '#3ddc84' },
  maybe: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.45 },
  sure: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  zoneText: { color: '#3ddc84' },
  goalLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  heroLink: { color: '#FFD23F' },
  macros: { flexDirection: 'row', gap: Spacing.three },
  track: { height: 6, borderRadius: 3, marginTop: Spacing.one, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  card: { gap: Spacing.two },
  list: { gap: Spacing.two },
  touch: { minHeight: 44, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48 },
  right: { alignItems: 'flex-end' },
  pressed: { opacity: 0.6 },
  // Three in a row.
  usual: { width: '31.5%', alignItems: 'center', gap: Spacing.one, padding: Spacing.two, borderRadius: Radius.large },
  center: { textAlign: 'center', flexGrow: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
