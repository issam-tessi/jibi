import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Wheel, range } from '@/components/wheel';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  BAR_KG,
  SET_TYPES,
  describeSet,
  isBarbell,
  nextSet,
  setTypeInfo,
  usesLevel,
  type ExerciseKind,
  type PlanSet,
} from '@/lib/exercises';

const WEIGHT = range(0, 300, 0.5);
const BAR_SIDE = range(0, 150, 1.25);
const REPS = range(1, 60, 1);
const EXTRA = range(0, 100, 2.5);
const ASSIST = range(0, 120, 2.5);
const MINUTES = range(1, 120, 1);
const SPEED = range(0, 25, 0.1);
const INCLINE = range(0, 20, 0.5);
const LEVEL = range(1, 30, 1);
const SECONDS = range(5, 600, 5);

const kg = (v: number) => (v ? String(v) : '—');
const fixed1 = (v: number) => v.toFixed(1);

/**
 * The inputs for one set, as scroll wheels: kg | reps for weights (barbells per side: "10 each side" = 40 kg),
 * reps | extra kg for bodyweight, help kg | reps for assisted machines, minutes | km/h | incline for cardio,
 * seconds for holds. Below them, what kind of set it is.
 */
export function SetWheels({ kind, name, value, onChange, showType = true }: { kind: ExerciseKind; name: string; value: PlanSet; onChange: (v: PlanSet) => void; showType?: boolean }) {
  const theme = useTheme();
  const barbell = kind === 'weights' && isBarbell(name);
  const [perSide, setPerSide] = useState(barbell);
  const set = (patch: Partial<PlanSet>) => onChange({ ...value, ...patch });

  let wheels: React.ReactNode;
  switch (kind) {
    case 'weights':
      wheels = (
        <>
          {barbell && perSide ? (
            <Wheel
              label="kg each side"
              values={BAR_SIDE}
              value={Math.max(0, ((value.weight ?? BAR_KG) - BAR_KG) / 2)}
              onChange={(v) => set({ weight: BAR_KG + v * 2 })}
              format={(v) => (v ? String(v) : 'bar')}
            />
          ) : (
            <Wheel label="kg" values={WEIGHT} value={value.weight ?? 0} onChange={(v) => set({ weight: v || null })} format={kg} />
          )}
          <Wheel label="reps" values={REPS} value={value.reps ?? 10} onChange={(reps) => set({ reps })} />
        </>
      );
      break;
    case 'bodyweight':
      wheels = (
        <>
          <Wheel label="reps" values={REPS} value={value.reps ?? 10} onChange={(reps) => set({ reps })} />
          <Wheel label="+ kg extra" values={EXTRA} value={value.weight ?? 0} onChange={(v) => set({ weight: v || null })} format={(v) => (v ? `+${v}` : 'none')} />
        </>
      );
      break;
    case 'assisted':
      wheels = (
        <>
          <Wheel label="kg of help" values={ASSIST} value={value.weight ?? 0} onChange={(v) => set({ weight: v || null })} format={(v) => (v ? String(v) : 'none')} />
          <Wheel label="reps" values={REPS} value={value.reps ?? 8} onChange={(reps) => set({ reps })} />
        </>
      );
      break;
    case 'cardio':
      wheels = (
        <>
          <Wheel label="min" values={MINUTES} value={Math.round((value.seconds ?? 300) / 60)} onChange={(m) => set({ seconds: m * 60 })} />
          <Wheel label="km/h" values={SPEED} value={value.speed ?? 0} onChange={(v) => set({ speed: v || null })} format={(v) => (v ? fixed1(v) : '—')} />
          {usesLevel(name) ? (
            <Wheel label="level" values={LEVEL} value={value.incline ?? 1} onChange={(incline) => set({ incline })} />
          ) : (
            <Wheel label="% incline" values={INCLINE} value={value.incline ?? 0} onChange={(v) => set({ incline: v || null })} format={(v) => String(v)} />
          )}
        </>
      );
      break;
    case 'timed':
      wheels = <Wheel label="seconds" values={SECONDS} value={value.seconds ?? 45} onChange={(seconds) => set({ seconds })} />;
      break;
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.wheels}>{wheels}</View>
      {barbell && (
        <View style={styles.barRow}>
          <ThemedText type="smallBold">= {value.weight ?? BAR_KG} kg</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
            {perSide ? ` bar ${BAR_KG} + ${Math.max(0, ((value.weight ?? BAR_KG) - BAR_KG) / 2)} each side` : ''}
          </ThemedText>
          <Pressable onPress={() => setPerSide(!perSide)} hitSlop={8} accessibilityRole="button">
            <ThemedText type="small" style={{ color: theme.accent }}>
              {perSide ? 'Enter total' : 'Enter per side'}
            </ThemedText>
          </Pressable>
        </View>
      )}
      {showType && kind !== 'cardio' && (
        <View style={styles.types}>
          {SET_TYPES.map((t) => {
            const on = (value.type ?? 'working') === t.value;
            return (
              <Pressable
                key={t.value}
                onPress={() => set({ type: t.value })}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.type, { borderColor: on ? t.color : theme.border, backgroundColor: on ? t.color + '26' : 'transparent' }]}>
                <ThemedText type="small" style={{ color: on ? t.color : theme.textSecondary, fontWeight: on ? 700 : 500 }} numberOfLines={1}>
                  {t.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

/** The little round badge in front of a set: its number, or W / F / ↘. */
export function SetBadge({ type, n, done, phase }: { type?: PlanSet['type']; n: number; done?: boolean; phase?: boolean }) {
  const theme = useTheme();
  const info = setTypeInfo(type);
  const color = done ? info.color : theme.textMuted;
  return (
    <View style={[styles.badge, { backgroundColor: done ? info.color + '2E' : theme.backgroundSelected }]}>
      <ThemedText type="smallBold" style={{ color: done ? color : theme.textSecondary }}>
        {phase ? n : info.short || n}
      </ThemedText>
    </View>
  );
}

/**
 * A list of sets you can shape: tap one to roll its values, add sets, warm-ups and drops, duplicate or
 * remove. Used to build routines and to log or fix past workouts.
 */
export function PlanEditor({ kind, name, sets, onChange }: { kind: ExerciseKind; name: string; sets: PlanSet[]; onChange: (sets: PlanSet[]) => void }) {
  const theme = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  const cardio = kind === 'cardio';
  const workingNo = (i: number) => sets.slice(0, i + 1).filter((s) => s.type !== 'warmup' && s.type !== 'drop').length;

  const replace = (i: number, s: PlanSet) => onChange(sets.map((x, j) => (j === i ? s : x)));
  const insert = (at: number, s: PlanSet) => {
    onChange([...sets.slice(0, at), s, ...sets.slice(at)]);
    setOpen(at);
  };

  return (
    <View style={styles.list}>
      {sets.map((s, i) => {
        const isOpen = open === i;
        return (
          <View key={i} style={[styles.row, isOpen && { backgroundColor: theme.backgroundElement }]}>
            <Pressable onPress={() => setOpen(isOpen ? null : i)} accessibilityRole="button" style={styles.rowHead}>
              <SetBadge type={s.type} n={cardio ? i + 1 : workingNo(i)} done phase={cardio} />
              <ThemedText type="headline" style={styles.flex} numberOfLines={1}>
                {describeSet(s, kind, name)}
              </ThemedText>
              <ThemedText type="small" themeColor="textMuted">
                {isOpen ? 'Done' : cardio ? `Phase ${i + 1}` : setTypeInfo(s.type).value === 'working' ? 'Edit' : setTypeInfo(s.type).label}
              </ThemedText>
            </Pressable>
            {isOpen && (
              <View style={styles.editor}>
                <SetWheels kind={kind} name={name} value={s} onChange={(v) => replace(i, v)} />
                <View style={styles.actions}>
                  <Small label="⧉ Duplicate" onPress={() => insert(i + 1, { ...s })} />
                  <Small
                    label="✕ Remove"
                    danger
                    onPress={() => {
                      onChange(sets.filter((_, j) => j !== i));
                      setOpen(null);
                    }}
                  />
                  <Small label="✓ Done" accent onPress={() => setOpen(null)} />
                </View>
              </View>
            )}
          </View>
        );
      })}
      <View style={styles.adders}>
        <Small label={cardio ? '＋ Phase' : '＋ Set'} accent onPress={() => insert(sets.length, nextSet(sets.at(-1), kind, name, sets.at(-1)?.type === 'drop' ? 'working' : undefined))} />
        {!cardio && (
          <Small
            label="＋ Warm-up"
            onPress={() => {
              const at = sets.filter((s) => s.type === 'warmup').length;
              insert(at, nextSet(sets.find((s) => s.type !== 'warmup'), kind, name, 'warmup'));
            }}
          />
        )}
        {(kind === 'weights' || kind === 'assisted') && sets.length > 0 && (
          <Small label="＋ Drop" onPress={() => insert(sets.length, nextSet(sets.at(-1), kind, name, 'drop'))} />
        )}
      </View>
    </View>
  );
}

function Small({ label, onPress, accent, danger }: { label: string; onPress: () => void; accent?: boolean; danger?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      style={({ pressed }) => [styles.small, { backgroundColor: theme.card, borderColor: theme.border }, pressed && styles.pressed]}>
      <ThemedText type="smallBold" style={{ color: danger ? theme.expense : accent ? theme.accent : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { gap: Spacing.two },
  wheels: { flexDirection: 'row', gap: Spacing.one },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  types: { flexDirection: 'row', gap: 6 },
  type: { flex: 1, borderWidth: 1.5, borderRadius: 999, paddingVertical: 6, alignItems: 'center' },
  badge: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  list: { gap: 4 },
  row: { borderRadius: Radius.medium },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, paddingHorizontal: Spacing.one },
  editor: { gap: Spacing.two, padding: Spacing.two, paddingTop: 0 },
  actions: { flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end', flexWrap: 'wrap' },
  adders: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', paddingTop: Spacing.one },
  small: { borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  pressed: { opacity: 0.6 },
});
