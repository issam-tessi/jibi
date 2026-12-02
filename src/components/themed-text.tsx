import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * iOS text styles (Dynamic Type "Large" sizes). Older names map onto them:
 * title = Large Title, subtitle = Title 1, default = Body, small = Subheadline.
 */
export type ThemedTextProps = TextProps & {
  type?:
    | 'title'
    | 'subtitle'
    | 'title2'
    | 'title3'
    | 'headline'
    | 'default'
    | 'small'
    | 'smallBold'
    | 'footnote'
    | 'caption'
    | 'link'
    | 'linkPrimary'
    | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const linkColor = type === 'link' || type === 'linkPrimary' ? theme.accent : undefined;

  return (
    <Text
      maxFontSizeMultiplier={type === 'title' || type === 'subtitle' ? 1.6 : 2.2}
      style={[{ color: linkColor ?? theme[themeColor ?? 'text'] }, styles[type], style]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 34, lineHeight: 41, fontWeight: 700, letterSpacing: 0.37 },
  subtitle: { fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: 0.36 },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: 700, letterSpacing: 0.35 },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: 600, letterSpacing: 0.38 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: 600, letterSpacing: -0.43 },
  default: { fontSize: 17, lineHeight: 22, fontWeight: 400, letterSpacing: -0.43 },
  small: { fontSize: 15, lineHeight: 20, fontWeight: 400, letterSpacing: -0.23 },
  smallBold: { fontSize: 15, lineHeight: 20, fontWeight: 600, letterSpacing: -0.23 },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: 400, letterSpacing: -0.08 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: 400 },
  link: { fontSize: 15, lineHeight: 20, fontWeight: 400 },
  linkPrimary: { fontSize: 15, lineHeight: 20, fontWeight: 600 },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 13,
  },
});
