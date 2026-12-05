import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { usesLevel, type ExerciseKind, type SetData } from '@/lib/exercises';

/** What's typed, per field (text so half-typed numbers like "62," survive). */
export type SetFields = { weight: string; reps: string; minutes: string; seconds: string; speed: string; incline: string };
type Key = keyof SetFields;

type FieldDef = {
  key: Key;
  label: string;
  step: number;
  min?: number;
  decimal?: boolean;
  placeholder?: string;
  /** Quick buttons: `delta` adds to the value, `set` replaces it. */
  quick?: { label: string; delta?: number; set?: number }[];
};

function fieldsFor(kind: ExerciseKind, name: string): FieldDef[] {
  const kgQuick = [{ label: '−5', delta: -5 }, { label: '−2.5', delta: -2.5 }, { label: '+2.5', delta: 2.5 }, { label: '+5', delta: 5 }];
  const repsQuick = [5, 8, 10, 12, 15].map((n) => ({ label: String(n), set: n }));
  switch (kind) {
    case 'weights':
      return [
        { key: 'weight', label: 'kg', step: 2.5, min: 0, decimal: true, placeholder: '0', quick: kgQuick },
        { key: 'reps', label: 'reps', step: 1, min: 1, quick: repsQuick },
      ];
    case 'bodyweight':
      return [
        { key: 'reps', label: 'reps', step: 1, min: 1, quick: repsQuick },
        { key: 'weight', label: '+ kg extra', step: 2.5, min: 0, decimal: true, placeholder: '0', quick: [{ label: 'none', set: 0 }, { label: '+5', delta: 5 }] },
      ];
    case 'cardio':
      return [
        { key: 'minutes', label: 'minutes', step: 1, min: 1, quick: [10, 15, 20, 30, 45].map((n) => ({ label: `${n}′`, set: n })) },
        { key: 'speed', label: 'km/h', step: 0.5, min: 0, decimal: true, placeholder: '—', quick: [{ label: '−0.5', delta: -0.5 }, { label: '+0.5', delta: 0.5 }] },
        usesLevel(name)
          ? { key: 'incline', label: 'level', step: 1, min: 0, placeholder: '—', quick: [{ label: '−1', delta: -1 }, { label: '+1', delta: 1 }] }
          : { key: 'incline', label: '% incline', step: 0.5, min: 0, decimal: true, placeholder: '—', quick: [{ label: '−1', delta: -1 }, { label: '+1', delta: 1 }] },
      ];
    case 'timed':
      return [{ key: 'seconds', label: 'seconds', step: 5, min: 5, quick: [30, 45, 60, 90].map((n) => ({ label: `${n}s`, set: n })) }];
  }
}

const toText = (n: number | null | undefined) => (n == null ? '' : String(Math.round(n * 100) / 100));
const parse = (t: string) => {
  const n = Number(t.replace(',', '.'));
  return t.trim() && Number.isFinite(n) ? n : null;
};

/** Fields pre-filled from a set (or a routine target when there's no set yet). */
export function fieldsFrom(set: SetData | null, kind: ExerciseKind, target?: { reps?: number; minutes?: number; seconds?: number } | null): SetFields {
  if (kind === 'cardio')
    return {
      weight: '',
      reps: '',
      minutes: set?.seconds ? toText(Math.round(set.seconds / 60)) : String(target?.minutes ?? 20),
      seconds: '',
      speed: toText(set?.speed),
      incline: toText(set?.incline),
    };
  if (kind === 'timed') return { weight: toText(set?.weight), reps: '', minutes: '', seconds: String(set?.seconds ?? target?.seconds ?? 45), speed: '', incline: '' };
  return { weight: toText(set?.weight), reps: String(set?.reps ?? target?.reps ?? 10), minutes: '', seconds: '', speed: '', incline: '' };
}

/** Turns what's typed into a set; cardio distance comes from speed × time. */
export function parseFields(f: SetFields, kind: ExerciseKind): SetData {
  if (kind === 'cardio') {
    const minutes = parse(f.minutes);
    const speed = parse(f.speed);
    return {
      weight: null,
      reps: null,
      seconds: minutes ? Math.round(minutes * 60) : null,
      speed,
      incline: parse(f.incline),
      distance: minutes && speed ? Math.round(((speed * minutes) / 60) * 100) / 100 : null,
    };
  }
  if (kind === 'timed') {
    const s = parse(f.seconds);
    return { weight: parse(f.weight) || null, reps: null, seconds: s ? Math.round(s) : null, speed: null, incline: null, distance: null };
  }
  const reps = parse(f.reps);
  return { weight: parse(f.weight) || null, reps: reps ? Math.round(reps) : null, seconds: null, speed: null, incline: null, distance: null };
}

/**
 * The right inputs for the exercise: kg × reps for weights, reps (+ extra kg) for bodyweight,
 * minutes / speed / incline (or level) for cardio, seconds for holds. Big steppers with quick buttons,
 * or a compact row of boxes for forms.
 */
export function SetInput({
  kind,
  name,
  value,
  onChange,
  compact,
}: {
  kind: ExerciseKind;
  name: string;
  value: SetFields;
  onChange: (v: SetFields) => void;
  compact?: boolean;
}) {
  const theme = useTheme();
  const defs = fieldsFor(kind, name);
  const set = (key: Key, text: string) => onChange({ ...value, [key]: text });
  const bump = (d: FieldDef, by: number) => {
    const cur = parse(value[d.key]) ?? 0;
    set(d.key, toText(Math.max(d.min ?? 0, Math.round((cur + by) * 100) / 100)));
  };

  if (compact) {
    return (
      <View style={styles.compactRow}>
        {defs.map((d) => (
          <View key={d.key} style={styles.compactField}>
            <TextInput
              value={value[d.key]}
              onChangeText={(t) => set(d.key, t)}
              placeholder={d.placeholder ?? d.label}
              placeholderTextColor={theme.textMuted}
              keyboardType={d.decimal ? 'decimal-pad' : 'number-pad'}
              selectTextOnFocus
              accessibilityLabel={d.label}
              style={[styles.compactInput, { backgroundColor: theme.card, color: theme.text }]}
            />
            <ThemedText type="small" themeColor="textMuted" numberOfLines={1}>
              {d.label}
            </ThemedText>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={[styles.fields, defs.length === 2 && styles.fieldsRow]}>
      {defs.map((d) => (
        <View key={d.key} style={[styles.field, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.stepper}>
            <Pressable onPress={() => bump(d, -d.step)} accessibilityRole="button" accessibilityLabel={`Less ${d.label}`} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
              <ThemedText style={styles.sign}>−</ThemedText>
            </Pressable>
            <View style={styles.mid}>
              <TextInput
                value={value[d.key]}
                onChangeText={(t) => set(d.key, t)}
                placeholder={d.placeholder}
                placeholderTextColor={theme.textMuted}
                keyboardType={d.decimal ? 'decimal-pad' : 'number-pad'}
                selectTextOnFocus
                accessibilityLabel={d.label}
                style={[styles.input, { color: theme.text }]}
              />
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {d.label}
              </ThemedText>
            </View>
            <Pressable onPress={() => bump(d, d.step)} accessibilityRole="button" accessibilityLabel={`More ${d.label}`} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
              <ThemedText style={styles.sign}>＋</ThemedText>
            </Pressable>
          </View>
          {d.quick && (
            <View style={styles.quick}>
              {d.quick.map((q) => (
                <Pressable
                  key={q.label}
                  onPress={() => (q.set !== undefined ? set(d.key, q.set ? String(q.set) : '') : bump(d, q.delta ?? 0))}
                  accessibilityRole="button"
                  accessibilityLabel={`${d.label} ${q.label}`}
                  style={({ pressed }) => [styles.quickBtn, { backgroundColor: theme.card }, pressed && styles.pressed]}>
                  <ThemedText type="small" style={styles.quickText}>
                    {q.label}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: Spacing.two },
  fieldsRow: { flexDirection: 'row' },
  field: { flex: 1, borderRadius: Radius.large, padding: Spacing.one, gap: Spacing.one },
  stepper: { flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  stepBtn: { width: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  sign: { fontSize: 26, lineHeight: 32, fontWeight: 700 },
  mid: { flex: 1, alignItems: 'center' },
  input: { fontSize: 28, fontWeight: 800, textAlign: 'center', minWidth: 56, paddingVertical: 0, fontVariant: ['tabular-nums'] },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'center', paddingBottom: Spacing.one },
  quickBtn: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, minWidth: 36, alignItems: 'center' },
  quickText: { fontWeight: 600 },
  pressed: { opacity: 0.6 },
  compactRow: { flex: 1, flexDirection: 'row', gap: Spacing.two },
  compactField: { flex: 1, alignItems: 'center', gap: 2 },
  compactInput: { alignSelf: 'stretch', borderRadius: Radius.small, paddingHorizontal: Spacing.two, paddingVertical: Spacing.two, fontSize: 16, textAlign: 'center' },
});
