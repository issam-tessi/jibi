import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * iOS text styles (HIG, default Dynamic Type size): title = Large Title, subtitle = Title 1, headline,
 * default = Body, small = Subheadline, label = Footnote, caption = Caption 1.
 */
export type ThemedTextProps = TextProps & {
  type?:
    | 'default'
    | 'title'
    | 'subtitle'
    | 'title3'
    | 'headline'
    | 'small'
    | 'smallBold'
    | 'label'
    | 'caption'
    | 'link'
    | 'linkPrimary'
    | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const flat = StyleSheet.flatten([
    { color: theme[themeColor ?? (type === 'label' || type === 'caption' ? 'textSecondary' : 'text')] },
    styles[type],
    type === 'linkPrimary' && { color: theme.accent },
    style,
  ]);
  return <Text style={withNumberFace(flat)} {...rest} />;
}

/** Big bold figures use SF Rounded, as Apple's Health, Fitness and Wallet apps do for their numbers. */
export function withNumberFace(style: TextStyle): TextStyle {
  if (style.fontFamily) return style;
  const weight = style.fontWeight === 'bold' ? 700 : Number(style.fontWeight ?? 400) || 400;
  if (weight >= 600 && (style.fontSize ?? 17) >= 22) return { ...style, fontFamily: Fonts.rounded };
  return style;
}

const styles = StyleSheet.create({
  title: { fontSize: 34, lineHeight: 41, fontWeight: 700, letterSpacing: 0.4 },
  subtitle: { fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: 0.36 },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: 600, letterSpacing: 0.38 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: 600, letterSpacing: -0.41 },
  default: { fontSize: 17, lineHeight: 22, fontWeight: 400, letterSpacing: -0.41 },
  small: { fontSize: 15, lineHeight: 20, fontWeight: 400, letterSpacing: -0.24 },
  smallBold: { fontSize: 15, lineHeight: 20, fontWeight: 600, letterSpacing: -0.24 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: 400, letterSpacing: -0.08 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: 400 },
  link: { fontSize: 15, lineHeight: 20 },
  linkPrimary: { fontSize: 15, lineHeight: 20 },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
