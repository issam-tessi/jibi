import {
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
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';

/** Text field: filled, 50 pt tall, Body text. */
export function Input(props: TextInputProps) {
  const theme = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.textMuted}
      selectionColor={theme.accent}
      {...props}
      style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }, props.style]}
    />
  );
}

type ButtonProps = PressableProps & {
  title: string;
  /** primary = filled accent (one per screen); secondary = tinted; danger = tinted red. */
  variant?: 'primary' | 'secondary' | 'danger';
};

/** Capsule button, 50 pt tall, title in Headline. */
export function Button({ title, variant = 'primary', disabled, ...props }: ButtonProps) {
  const theme = useTheme();
  const tint = variant === 'danger' ? theme.expense : theme.accent;
  const bg = variant === 'primary' ? tint : tint + '1F';
  const fg = variant === 'primary' ? theme.onAccent : tint;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      {...props}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <ThemedText type="headline" style={{ color: fg }}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

/** Inset grouped surface, like a Settings section. */
export function Card({ style, ...props }: ViewProps) {
  const theme = useTheme();
  return <View {...props} style={[styles.card, { backgroundColor: theme.card }, style]} />;
}

/** Section header above a card: Title 3, with an optional trailing accessory. */
export function SectionTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionTitle} accessibilityRole="header">
      <ThemedText type="title3" style={styles.flex}>
        {title}
      </ThemedText>
      {right}
    </View>
  );
}

/** Pill-shaped selectable option (a toggle button). */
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
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.accent : theme.backgroundElement,
          borderColor: selected ? theme.accent : color ?? 'transparent',
        },
        pressed && styles.pressed,
      ]}>
      <ThemedText type={selected ? 'smallBold' : 'small'} style={{ color: selected ? theme.onAccent : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** iOS segmented control: a capsule track with a raised capsule thumb. */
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
  // iOS raises the thumb: white on light, a lighter gray than the track on dark.
  const thumb = useColorScheme() === 'dark' ? '#5A5A5E' : theme.card;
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
            style={[styles.segment, selected && [styles.thumb, { backgroundColor: thumb }]]}>
            <ThemedText type={selected ? 'smallBold' : 'small'} numberOfLines={1}>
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
    minHeight: 50,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontSize: 17,
  },
  button: {
    minHeight: 50,
    borderRadius: 999,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.65 },
  disabled: { opacity: 0.4 },
  card: {
    borderRadius: Radius.large,
    borderCurve: 'continuous',
    padding: Spacing.three,
  },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.one,
    marginTop: Spacing.two,
  },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  segmented: {
    flexDirection: 'row',
    minHeight: 36,
    borderRadius: 999,
    padding: 3,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
    borderRadius: 999,
    minHeight: 30,
  },
  thumb: {
    boxShadow: '0 3px 8px rgba(0,0,0,0.12), 0 1px 1px rgba(0,0,0,0.04)',
  },
});

