import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { DisplayScale, Fonts, ThemeColor, Typefaces } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code' | 'label';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();

  const flat = StyleSheet.flatten([
    { color: theme[themeColor ?? 'text'] },
    type === 'default' && styles.default,
    type === 'title' && styles.title,
    type === 'small' && styles.small,
    type === 'smallBold' && styles.smallBold,
    type === 'subtitle' && styles.subtitle,
    type === 'link' && styles.link,
    type === 'linkPrimary' && styles.linkPrimary,
    type === 'code' && styles.code,
    type === 'label' && styles.label,
    style,
  ]);

  return <Text style={withTypeface(flat)} {...rest} />;
}

/** Text at or above this size and semibold is a "readout" (numbers, display headings) and gets Rajdhani. */
const DISPLAY_MIN_SIZE = 20;

/**
 * Maps the requested weight onto the app typefaces. Large semibold text (numbers, display headings) gets the
 * squared display face, scaled to match; everything else stays in Inter, as Destiny keeps one grotesque for
 * labels and copy. Explicit `fontFamily` (e.g. code) is left alone.
 */
export function withTypeface(style: TextStyle): TextStyle {
  if (style.fontFamily) return style;
  const weight = style.fontWeight === 'bold' ? 700 : Number(style.fontWeight ?? 400) || 400;
  if (weight < 600) {
    return { ...style, fontFamily: weight >= 500 ? Typefaces.bodyMedium : Typefaces.body, fontWeight: 'normal' };
  }
  if ((style.fontSize ?? 14) < DISPLAY_MIN_SIZE) {
    return { ...style, fontFamily: Typefaces.bodySemiBold, fontWeight: 'normal' };
  }
  const scale = (n: number | undefined) => (n === undefined ? undefined : Math.round(n * DisplayScale));
  return {
    ...style,
    fontFamily: weight >= 700 ? Typefaces.displayBold : Typefaces.displaySemiBold,
    fontWeight: 'normal',
    fontSize: scale(style.fontSize ?? 14),
    lineHeight: scale(style.lineHeight),
  };
}

const styles = StyleSheet.create({
  /** Callsign label: small, uppercase, widely tracked. Sits above a number or names a section. */
  label: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: 600,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
  },
  small: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 500,
  },
  smallBold: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 700,
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: 500,
  },
  title: {
    fontSize: 48,
    fontWeight: 600,
    lineHeight: 52,
  },
  subtitle: {
    fontSize: 32,
    lineHeight: 44,
    fontWeight: 600,
  },
  link: {
    lineHeight: 30,
    fontSize: 14,
  },
  linkPrimary: {
    lineHeight: 30,
    fontSize: 14,
    color: '#3c87f7',
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
