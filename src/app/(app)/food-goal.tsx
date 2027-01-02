import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Input, SectionTitle, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ACTIVITIES, between, GOALS, targetFor, withMacros, zoneOf, type Body, type FoodProfile } from '@/lib/food';
import { useFood } from '@/providers/food-provider';

const toNumber = (text: string) => Number(text.replace(',', '.')) || 0;

/** Works out how much to eat in a day; the calories can be overruled. */
export default function FoodGoalScreen() {
  const { profile, loading } = useFood();
  if (loading) return <Sheet title="Your daily goal" />;
  return <GoalForm profile={profile} />;
}

function GoalForm({ profile }: { profile: FoodProfile | null }) {
  const theme = useTheme();
  const { saveProfile } = useFood();
  const year = new Date().getFullYear();
  const [sex, setSex] = useState<Body['sex'] | null>(profile?.sex ?? null);
  const [age, setAge] = useState(profile ? String(year - profile.birth_year) : '');
  const [height, setHeight] = useState(profile ? String(profile.height_cm) : '');
  const [weight, setWeight] = useState(profile ? String(profile.weight_kg) : '');
  const [activity, setActivity] = useState<Body['activity']>(profile?.activity ?? 'light');
  const [goal, setGoal] = useState<Body['goal']>(profile?.goal ?? 'keep');
  // A number of your own shows up again only if it differs from the worked-out one.
  const [own, setOwn] = useState(profile && targetFor(profile).kcal !== profile.kcal ? String(profile.kcal) : '');
  const [error, setError] = useState<string | null>(null);

  const ok = sex && toNumber(age) >= 18 && toNumber(age) <= 95 && toNumber(height) >= 120 && toNumber(height) <= 230 && toNumber(weight) >= 35 && toNumber(weight) <= 300;
  const body: Body | null = ok ? { sex, birth_year: year - Math.round(toNumber(age)), height_cm: toNumber(height), weight_kg: toNumber(weight), activity, goal } : null;
  const worked = body && targetFor(body);
  const target = body && worked ? (own ? withMacros(Math.round(toNumber(own)), body) : worked) : null;

  async function save() {
    if (!body || !target) return setError('Fill in your details first. The calculator is for adults: age 18 to 95, height in cm, weight in kg.');
    if (target.kcal < 1200 || target.kcal > 8000) return setError('Pick a number between 1200 and 8000 kcal.');
    const err = await saveProfile({ ...body, ...target });
    if (err) return setError(err);
    router.back();
  }

  return (
    <Sheet title="Your daily goal">
      <Segmented
        options={[
          { value: 'male', label: 'Man' },
          { value: 'female', label: 'Woman' },
        ]}
        value={sex as Body['sex']}
        onChange={setSex}
      />
      <View style={styles.fields}>
        <Field label="Age" value={age} onChange={setAge} />
        <Field label="Height, cm" value={height} onChange={setHeight} />
        <Field label="Weight, kg" value={weight} onChange={setWeight} />
      </View>

      <SectionTitle title="How active are you?" />
      <View style={styles.chips}>
        {ACTIVITIES.map((a) => (
          <Chip key={a.id} label={a.label} selected={activity === a.id} onPress={() => setActivity(a.id)} />
        ))}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {ACTIVITIES.find((a) => a.id === activity)!.hint}
      </ThemedText>

      <SectionTitle title="What do you want?" />
      <Segmented options={GOALS.map((g) => ({ value: g.id, label: g.label }))} value={goal} onChange={setGoal} />

      {target && worked && (
        <Card style={styles.card}>
          <ThemedText style={styles.kcal}>
            {between(zoneOf(target.kcal).low, zoneOf(target.kcal).high)}
            <ThemedText themeColor="textSecondary"> kcal a day</ThemedText>
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Your zone, around {target.kcal}. Protein ~{target.protein} g · Carbs ~{target.carbs} g · Fat ~{target.fat} g
          </ThemedText>
          <Input placeholder="Or your own number" value={own} onChangeText={setOwn} keyboardType="number-pad" maxLength={4} accessibilityLabel="Your own calories" />
          <ThemedText type="small" themeColor="textMuted">
            A starting point, usually within 10% or so. Weigh yourself now and then: if your weight isn’t moving the way you want after 3 weeks, change
            it by 150. Ask a doctor first if you have a health condition.
          </ThemedText>
        </Card>
      )}
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title="Save goal" onPress={save} />
    </Sheet>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <Input value={value} onChangeText={onChange} keyboardType="decimal-pad" maxLength={5} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { flexDirection: 'row', gap: Spacing.two },
  field: { flex: 1, gap: Spacing.one },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  card: { gap: Spacing.two },
  kcal: { fontSize: 34, lineHeight: 42, fontWeight: 700, fontVariant: ['tabular-nums'] },
});
