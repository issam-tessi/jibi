import type { ReactNode } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type PressableProps,
  type TextInputProps,
  type ViewProps,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Squircle corners on iOS (ignored elsewhere). */
const continuous = { borderCurve: 'continuous' } as const;

export function Input(props: TextInputProps) {
  const theme = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.textMuted}
      {...props}
      style={[styles.input, { backgroundColor: theme.card, color: theme.text }, props.style]}
    />
  );
}

type ButtonProps = PressableProps & {
  title: string;
  /** primary = filled tint, secondary = gray, danger = red text on gray, plain = tinted text only. */
  variant?: 'primary' | 'secondary' | 'danger' | 'plain';
};

/** iOS-style large button: 50pt tall, 12pt continuous corners, 17pt semibold label. */
export function Button({ title, variant = 'primary', disabled, ...props }: ButtonProps) {
  const theme = useTheme();
  const bg = variant === 'primary' ? theme.accent : variant === 'plain' ? 'transparent' : theme.backgroundElement;
  const fg = variant === 'primary' ? '#ffffff' : variant === 'danger' ? theme.expense : theme.accent;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      {...props}
      style={({ pressed }) => [styles.button, { backgroundColor: bg }, pressed && styles.pressed, disabled && styles.disabled]}>
      <ThemedText type="headline" style={{ color: fg }}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

/** Destructive button that asks first, the iOS way (alert on device, confirm() on web). */
export function DeleteButton({
  title,
  message,
  onConfirm,
  disabled,
}: {
  title: string;
  message?: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  async function ask() {
    const ok =
      Platform.OS === 'web'
        ? window.confirm(message ? `${title}?\n\n${message}` : `${title}?`)
        : await new Promise<boolean>((resolve) =>
            Alert.alert(`${title}?`, message, [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
            ])
          );
    if (ok) onConfirm();
  }
  return <Button title={title} variant="danger" disabled={disabled} onPress={ask} />;
}

/** Inset grouped surface: white (or elevated gray in dark mode), no border, continuous corners. */
export function Card({ style, ...props }: ViewProps) {
  const theme = useTheme();
  return <View {...props} style={[styles.card, { backgroundColor: theme.card }, style]} />;
}

/** Section header above a group: bold Title 3, with an optional trailing action (e.g. "See All"). */
export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <ThemedText type="title3" style={styles.flex}>
        {title}
      </ThemedText>
      {right}
    </View>
  );
}

/**
 * Health-style metric tile: a small tinted label on top, then a big rounded number.
 * `special` tints the number too, for records and streaks.
 */
export function StatTile({
  value,
  label,
  special,
  tint,
  style,
}: {
  value: string;
  label: string;
  special?: boolean;
  tint?: string;
  style?: ViewProps['style'];
}) {
  const theme = useTheme();
  const color = tint ?? (special ? theme.special : theme.textSecondary);
  return (
    <View style={[styles.tile, { backgroundColor: theme.card }, style]}>
      <ThemedText type="label" style={{ color }} numberOfLines={1}>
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

/** Thin rounded progress bar, as in Apple's Fitness and Screen Time. */
export function ProgressBar({ value, color, style }: { value: number; color: string; style?: ViewProps['style'] }) {
  const theme = useTheme();
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <View
      style={[styles.track, { backgroundColor: theme.backgroundElement }, style]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}>
      <View style={[styles.fill, { width: `${pct}%`, backgroundColor: color }]} />
    </View>
  );
}

/** Capsule-shaped selectable option. */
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
  const tint = color ?? theme.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: selected ? tint : theme.backgroundElement },
        pressed && styles.pressed,
      ]}>
      <ThemedText type="small" style={{ color: selected ? '#ffffff' : theme.text, fontWeight: selected ? 600 : 400 }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** iOS segmented control: gray track, raised white (dark: gray) thumb, 13pt labels. */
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
  const dark = theme.background === '#000000';
  return (
    <View style={[styles.segmented, { backgroundColor: theme.backgroundElement }]} accessibilityRole="tablist">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, selected && [styles.thumb, { backgroundColor: dark ? '#636366' : '#ffffff' }]]}>
            <ThemedText type="label" themeColor="text" style={{ fontWeight: selected ? 600 : 500 }}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  input: {
    ...continuous,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: 13,
    fontSize: 17,
  },
  button: {
    ...continuous,
    minHeight: 50,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.4 },
  card: {
    ...continuous,
    borderRadius: Radius.large,
    padding: Spacing.three,
  },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.two,
    paddingHorizontal: Spacing.one,
    marginTop: Spacing.two,
    marginBottom: -Spacing.one,
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two + Spacing.one },
  tile: {
    ...continuous,
    flexBasis: '46%',
    flexGrow: 1,
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radius.large,
  },
  tileValue: { fontSize: 28, lineHeight: 34, fontWeight: 700, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  segmented: {
    ...continuous,
    flexDirection: 'row',
    borderRadius: 9,
    padding: 2,
  },
  segment: {
    ...continuous,
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 7,
  },
  thumb: {
    boxShadow: '0 3px 8px rgba(0,0,0,0.12), 0 3px 1px rgba(0,0,0,0.04)',
  },
});
