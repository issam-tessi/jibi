import { useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type PressableProps,
  type TextInputProps,
  type ViewProps,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typefaces } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Input(props: TextInputProps) {
  const theme = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.textMuted}
      {...props}
      style={[
        styles.input,
        { backgroundColor: theme.backgroundElement, color: theme.text },
        props.style,
      ]}
    />
  );
}

type ButtonProps = PressableProps & {
  title: string;
  variant?: 'primary' | 'secondary' | 'danger';
};

export function Button({ title, variant = 'primary', disabled, ...props }: ButtonProps) {
  const theme = useTheme();
  const bg =
    variant === 'primary' ? theme.text : variant === 'danger' ? 'transparent' : theme.backgroundElement;
  const fg = variant === 'primary' ? theme.background : variant === 'danger' ? theme.expense : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      {...props}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: variant === 'danger' ? theme.expense + '66' : 'transparent' },
        pressed && [styles.lit, { borderColor: variant === 'primary' ? theme.accent : theme.text }],
        disabled && styles.dimmed,
      ]}>
      <ThemedText type="smallBold" style={[styles.buttonLabel, { color: fg }]}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

/** Panel surface for grouping content. */
export function Card({ style, ...props }: ViewProps) {
  const theme = useTheme();
  return (
    <View
      {...props}
      style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style]}
    />
  );
}

/** Section header: a small diamond, the tracked title, then a hairline rule running to the edge. */
export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.sectionTitle}>
      <Diamond color={theme.textMuted} />
      <ThemedText type="label" themeColor="textSecondary">
        {title}
      </ThemedText>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
      {right}
    </View>
  );
}

/** The app's one repeated motif: a small rotated square, echoing the facets of the Ghost mark. */
export function Diamond({ color, size = 6 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />;
}

/**
 * Stat readout: tracked label above a big number, on a panel with a thin top edge. `special` marks a record or
 * streak in the special (gold) color, the way Destiny reserves gold for exotics.
 */
export function StatTile({
  value,
  label,
  special,
  style,
}: {
  value: string;
  label: string;
  special?: boolean;
  style?: ViewProps['style'];
}) {
  const theme = useTheme();
  const edge = special ? theme.special : theme.textMuted;
  return (
    <View style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border, borderTopColor: edge }, style]}>
      <ThemedText type="label" themeColor="textMuted" numberOfLines={1}>
        {label}
      </ThemedText>
      <ThemedText style={[styles.tileValue, special && { color: theme.special }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </ThemedText>
    </View>
  );
}

/** Two-up grid of stat tiles. */
export function StatGrid({ children }: { children: ReactNode }) {
  return <View style={styles.tiles}>{children}</View>;
}

/** Progress shown as discrete segments rather than one long bar, so it can be read at a glance. */
export function SegmentBar({
  value,
  color,
  segments = 10,
  style,
}: {
  value: number;
  color: string;
  segments?: number;
  style?: ViewProps['style'];
}) {
  const theme = useTheme();
  const filled = Math.max(0, Math.min(1, value)) * segments;
  return (
    <View style={[styles.segments, style]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      {Array.from({ length: segments }, (_, i) => {
        const part = Math.max(0, Math.min(1, filled - i));
        return (
          <View key={i} style={[styles.segment_, { backgroundColor: theme.backgroundElement }]}>
            {part > 0 && <View style={[styles.segmentFill, { width: `${part * 100}%`, backgroundColor: color }]} />}
          </View>
        );
      })}
    </View>
  );
}

/**
 * Hold-to-confirm: the button fills while held and fires only once full. Replaces "are you sure?" dialogs
 * for destructive actions. Letting go early drains it back.
 */
export function HoldButton({
  title,
  onConfirm,
  duration = 900,
  disabled,
}: {
  title: string;
  onConfirm: () => void;
  duration?: number;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const [progress] = useState(() => new Animated.Value(0));
  const [holding, setHolding] = useState(false);

  function start() {
    setHolding(true);
    Animated.timing(progress, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: false }).start(({ finished }) => {
      if (!finished) return;
      setHolding(false);
      progress.setValue(0);
      onConfirm();
    });
  }
  function cancel() {
    setHolding(false);
    Animated.timing(progress, { toValue: 0, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint="Press and hold to confirm"
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={onConfirm}
      disabled={disabled}
      onPressIn={start}
      onPressOut={cancel}
      style={[styles.button, styles.hold, { borderColor: theme.expense + '99' }, holding && styles.lit, disabled && styles.dimmed]}>
      <Animated.View
        style={[
          styles.holdFill,
          { backgroundColor: theme.expense + '55', width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
        ]}
      />
      <ThemedText type="smallBold" style={[styles.buttonLabel, { color: theme.expense }]}>
        {holding ? 'Keep holding…' : `Hold to ${title.toLowerCase()}`}
      </ThemedText>
    </Pressable>
  );
}

/** Squared selectable option. */
export function Chip({
  label,
  selected,
  onPress,
  color,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  color?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.text : theme.backgroundElement,
          borderColor: selected ? theme.text : color ?? 'transparent',
        },
        pressed && styles.dimmed,
      ]}>
      <ThemedText type="small" style={{ color: selected ? theme.background : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** Segmented control with equal-width options. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: theme.backgroundElement }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, selected && { backgroundColor: theme.card }]}>
            <ThemedText type="smallBold" themeColor={selected ? 'text' : 'textSecondary'}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    fontSize: 16,
    fontFamily: Typefaces.body,
  },
  button: {
    borderRadius: Radius.medium,
    borderWidth: 1,
    paddingVertical: Spacing.three,
    alignItems: 'center',
  },
  // Touch feedback with light, not dimming: the control swells slightly and its edge lights up.
  lit: { transform: [{ scale: 1.02 }] },
  hold: { overflow: 'hidden', backgroundColor: 'transparent' },
  holdFill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radius.small,
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 2,
  },
  tileValue: { fontSize: 26, lineHeight: 32, fontWeight: 700, fontVariant: ['tabular-nums'] },
  segments: { flexDirection: 'row', gap: 2, height: 6 },
  segment_: { flex: 1, overflow: 'hidden', borderRadius: 1 },
  segmentFill: { height: '100%' },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  // Callsign-style labels: uppercase and widely tracked.
  buttonLabel: { textTransform: 'uppercase', letterSpacing: 1.6 },
  dimmed: { opacity: 0.6 },
  card: {
    borderRadius: Radius.large,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
  },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.one,
  },
  chip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    borderWidth: 1,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: Radius.medium,
    padding: Spacing.one,
    gap: Spacing.one,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Radius.small,
  },
});
