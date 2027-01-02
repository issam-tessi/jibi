import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { DateStepper } from '@/components/entry-form';
import { FoodIcon, FoodIconPicker } from '@/components/food-icon';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Input, SectionTitle } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import { toISODate, today } from '@/lib/dates';
import { kcalRange, kindOfHour, MEAL_KINDS, roundly, scale, total, type FoodItem, type Meal, type MealKind } from '@/lib/food';
import { iconOf } from '@/lib/food-icons';
import { useFood } from '@/providers/food-provider';

const PORTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const PORTION_LABEL: Record<number, string> = { 0.5: 'Half', 0.75: '¾', 1: 'As is', 1.25: '1¼', 1.5: '1½', 2: 'Double' };
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const toNumber = (text: string) => Number(text.replace(',', '.')) || 0;

/** A meal: fix the portions of an estimate, or add one by hand (`new`, with `?day=`). */
export default function MealScreen() {
  const { id, day } = useLocalSearchParams<{ id: string; day?: string }>();
  const { meals, loading } = useFood();
  const meal = meals.find((m) => m.id === id);
  if (id !== 'new' && !meal) {
    return (
      <Sheet title="Meal">
        <ThemedText themeColor="textSecondary">{loading ? 'Loading…' : 'This meal no longer exists.'}</ThemedText>
      </Sheet>
    );
  }
  return <MealForm key={id} meal={meal} day={day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today() ? day : today()} />;
}

function MealForm({ meal, day: startDay }: { meal?: Meal; day: string }) {
  const theme = useTheme();
  const { saveMeal, deleteMeal } = useFood();
  const at = meal ? new Date(meal.eaten_at) : new Date();
  const [day, setDay] = useState(meal ? toISODate(at) : startDay);
  const [minutes, setMinutes] = useState(at.getHours() * 60 + at.getMinutes());
  const [name, setName] = useState(meal?.name ?? '');
  const [kind, setKind] = useState<MealKind>(meal?.kind ?? kindOfHour(at.getHours()));
  const [items, setItems] = useState<FoodItem[]>(meal?.items ?? []);
  // What's typed per item, so a half-typed amount isn't rewritten under your finger.
  const [grams, setGrams] = useState<string[]>((meal?.items ?? []).map((i) => String(Math.round(i.grams))));
  // The estimate each row started from: amounts always scale from it, so emptying the field loses nothing.
  const [originals, setOriginals] = useState<FoodItem[]>(meal?.items ?? []);
  const [portion, setPortion] = useState(1);
  const [typed, setTyped] = useState({
    kcal: meal ? String(meal.kcal) : '',
    protein: meal?.protein ? String(meal.protein) : '',
    carbs: meal?.carbs ? String(meal.carbs) : '',
    fat: meal?.fat ? String(meal.fat) : '',
  });
  const [icon, setIcon] = useState<string | null>(meal?.icon ?? null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shownIcon = iconOf({ name, items, icon });
  const itemized = (meal?.items.length ?? 0) > 0;
  const base = itemized ? total(items) : { kcal: Math.round(toNumber(typed.kcal)), protein: toNumber(typed.protein), carbs: toNumber(typed.carbs), fat: toNumber(typed.fat) };
  const sum = scale(base, portion);
  const changed = !!meal && (sum.kcal !== meal.kcal || sum.protein !== meal.protein || sum.carbs !== meal.carbs || sum.fat !== meal.fat);
  // The uncertainty of an estimate shrinks or grows with the portion. Calories typed over it are yours, and exact.
  const ratio = meal ? sum.kcal / Math.max(1, meal.kcal) : 1;
  const estimate =
    meal?.kcal_low != null && meal.kcal_high != null && (itemized || !changed)
      ? { kcal: sum.kcal, kcal_low: Math.round(meal.kcal_low * ratio), kcal_high: Math.round(meal.kcal_high * ratio) }
      : null;

  function setAmount(index: number, text: string) {
    setGrams(grams.map((g, i) => (i === index ? text : g)));
    const original = originals[index];
    setItems(items.map((it, i) => (i === index ? { ...scale(original, toNumber(text) / original.grams), grams: toNumber(text) } : it)));
  }
  function removeItem(index: number) {
    setItems(items.filter((_, i) => i !== index));
    setGrams(grams.filter((_, i) => i !== index));
    setOriginals(originals.filter((_, i) => i !== index));
  }

  async function save() {
    if (!name.trim()) return setError('Give it a name, e.g. Chicken and rice.');
    if (!(sum.kcal > 0)) return setError(itemized ? 'Nothing is left in this meal. Delete it instead.' : 'Enter the calories.');
    const [y, m, d] = day.split('-').map(Number);
    const when = new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
    if (when.getTime() > Date.now() + 60_000) return setError('That time hasn’t happened yet.');
    setBusy(true);
    const err = await saveMeal(
      {
        eaten_at: when.toISOString(),
        kind,
        name: name.trim(),
        ...sum,
        kcal_low: estimate?.kcal_low ?? null,
        kcal_high: estimate?.kcal_high ?? null,
        items: items.filter((i) => i.grams > 0).map((i) => ({ ...scale(i, portion), grams: Math.round(i.grams * portion) })),
        note: meal?.note ?? null,
        icon,
        source: meal?.source ?? 'me',
        corrected: !!meal && (meal.corrected || (changed && meal.source === 'claude')),
      },
      meal?.id
    );
    setBusy(false);
    if (err) return setError(err);
    router.back();
  }

  async function remove() {
    if (!meal || !(await confirmAction(`Delete “${meal.name}”?`, 'Its calories leave that day. There is no undo.', 'Delete'))) return;
    const err = await deleteMeal(meal.id);
    if (err) return setError(err);
    router.back();
  }

  return (
    <Sheet title={meal ? 'Meal' : 'Add a meal'}>
      <Pressable onPress={() => setPicking(!picking)} accessibilityRole="button" accessibilityLabel="Change the icon" style={styles.art}>
        <FoodIcon id={shownIcon} size={88} />
        <ThemedText type="small" style={{ color: theme.accent }}>
          {picking ? 'Close' : 'Change icon'}
        </ThemedText>
      </Pressable>
      {picking && (
        <FoodIconPicker
          value={shownIcon}
          onChange={(next) => {
            setIcon(next);
            setPicking(false);
          }}
        />
      )}
      <Input placeholder="What did you eat?" value={name} onChangeText={setName} maxLength={80} autoFocus={!meal} accessibilityLabel="Meal name" />

      <View style={styles.sum} accessible accessibilityLabel={estimate ? `${kcalRange(estimate)} calories` : `${sum.kcal} calories`}>
        <ThemedText style={styles.kcal}>
          {estimate ? kcalRange(estimate) : sum.kcal}
          <ThemedText themeColor="textSecondary"> kcal</ThemedText>
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Protein {Math.round(sum.protein)} g · Carbs {Math.round(sum.carbs)} g · Fat {Math.round(sum.fat)} g
        </ThemedText>
        {estimate && (
          <ThemedText type="small" themeColor="textMuted">
            Best guess: about {roundly(sum.kcal)}
          </ThemedText>
        )}
      </View>

      {!itemized && (
        <View style={styles.fields}>
          {(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => (
            <View key={k} style={styles.field}>
              <ThemedText type="small" themeColor="textSecondary">
                {k === 'kcal' ? 'Calories' : `${k[0].toUpperCase()}${k.slice(1)} g`}
              </ThemedText>
              <NumberField value={typed[k]} onChange={(v) => setTyped({ ...typed, [k]: v })} label={k === 'kcal' ? 'Calories' : k} />
            </View>
          ))}
        </View>
      )}

      {meal && (
        <>
          <SectionTitle title="How much did you eat?" />
          <View style={styles.chips}>
            {PORTIONS.map((p) => (
              <Chip key={p} label={PORTION_LABEL[p]} selected={portion === p} onPress={() => setPortion(p)} />
            ))}
          </View>
        </>
      )}

      {itemized && (
        <>
          <SectionTitle title="On the plate" />
          <Card style={styles.list}>
            {items.map((it, i) => (
              <View key={`${it.name}-${i}`} style={styles.item}>
                <FoodIcon id={iconOf({ name: it.name, items: [] })} size={28} />
                <View style={styles.flex}>
                  <ThemedText type="smallBold">{it.name}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    ~{roundly(it.kcal) || it.kcal} kcal · P {Math.round(it.protein)} · C {Math.round(it.carbs)} · F {Math.round(it.fat)}
                  </ThemedText>
                </View>
                <View style={styles.amount}>
                  <NumberField value={grams[i]} onChange={(v) => setAmount(i, v)} label={`Grams of ${it.name}`} />
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  g
                </ThemedText>
                <Pressable onPress={() => removeItem(i)} accessibilityRole="button" accessibilityLabel={`Remove ${it.name}`} style={styles.remove}>
                  <ThemedText themeColor="textMuted">✕</ThemedText>
                </Pressable>
              </View>
            ))}
            <ThemedText type="small" themeColor="textMuted">
              Fix a weight that looks wrong: the calories follow, and Claude uses your version next time.
            </ThemedText>
          </Card>
        </>
      )}

      {meal?.note && (
        <View style={[styles.note, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="smallBold">What was assumed</ThemedText>
          <ThemedText type="small">{meal.note}</ThemedText>
        </View>
      )}

      <SectionTitle title="When" />
      <View style={styles.chips}>
        {MEAL_KINDS.map((k) => (
          <Chip key={k.id} label={`${k.icon} ${k.label}`} selected={kind === k.id} onPress={() => setKind(k.id)} />
        ))}
      </View>
      <DateStepper value={day} onChange={setDay} />
      <View style={[styles.time, { backgroundColor: theme.backgroundElement }]}>
        <Step label="−" hint="15 minutes earlier" onPress={() => setMinutes((minutes + 1440 - 15) % 1440)} />
        <ThemedText type="smallBold" style={styles.timeText}>
          🕒 {hhmm(minutes)}
        </ThemedText>
        <Step label="＋" hint="15 minutes later" onPress={() => setMinutes((minutes + 15) % 1440)} />
      </View>

      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={save} />
      {meal && <Button title="Delete meal" variant="danger" onPress={remove} />}
    </Sheet>
  );
}

function NumberField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const theme = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      keyboardType="decimal-pad"
      selectTextOnFocus
      maxLength={5}
      accessibilityLabel={label}
      style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
    />
  );
}

function Step({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={hint} style={styles.step}>
      <ThemedText type="headline">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  art: { alignItems: 'center', alignSelf: 'center', gap: Spacing.one, minHeight: 44 },
  sum: { alignItems: 'center', gap: Spacing.one },
  kcal: { fontSize: 40, lineHeight: 48, fontWeight: 700, fontVariant: ['tabular-nums'] },
  fields: { flexDirection: 'row', gap: Spacing.two },
  field: { flex: 1, gap: Spacing.one },
  // 16 px keeps iOS from zooming in on the field.
  input: { minHeight: 44, width: '100%', borderRadius: Radius.medium, paddingHorizontal: Spacing.two, fontSize: 16, textAlign: 'center', fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  list: { gap: Spacing.three },
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  amount: { width: 64 },
  remove: { width: 32, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  note: { gap: Spacing.one, padding: Spacing.three, borderRadius: Radius.large },
  time: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.medium },
  timeText: { flex: 1, textAlign: 'center' },
  step: { width: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
