/**
 * App colors for light and dark mode. Components read these through `useTheme()`.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  // Cool off-white "menu" light mode: slate ink, steel surfaces.
  light: {
    text: '#0c111a',
    textSecondary: '#4a5466',
    textMuted: '#7d8796',
    background: '#eef1f5',
    backgroundElement: '#e2e7ee',
    backgroundSelected: '#d3dae4',
    card: '#f8fafc',
    border: 'rgba(12,17,26,0.14)',
    // Hero balance card
    hero: '#16203a',
    heroText: '#ffffff',
    heroTextSecondary: '#a9b8d2',
    // Money semantics (always paired with a sign/icon, never color alone)
    income: '#006300',
    expense: '#c23434',
    savings: '#2a78d6',
    unsorted: '#a8a69f',
    // Ghost-eye blue: focus rings, active tab, links.
    accent: '#1d8fd6',
    // The one "special" color, like an exotic: records, streaks, goals reached. Never decoration.
    special: '#a8820e',
    // Faint steel tints that page and tab-bar gradients fade into.
    backgroundTint: '#e1e7f0',
    cardTint: '#f0f3f8',
  },
  // Deep space slate with hairline steel borders and a Ghost-eye blue accent.
  dark: {
    text: '#f2f4f7',
    textSecondary: '#b4bdcb',
    textMuted: '#7c8799',
    background: '#0b0f18',
    backgroundElement: '#1a2130',
    backgroundSelected: '#263042',
    card: '#121926',
    border: 'rgba(200,215,240,0.16)',
    hero: '#16223b',
    heroText: '#ffffff',
    heroTextSecondary: '#9fb0cc',
    income: '#0ca30c',
    expense: '#e66767',
    savings: '#3987e5',
    unsorted: '#5c5b57',
    accent: '#7fd4ff',
    special: '#e2c15a',
    backgroundTint: '#121c30',
    cardTint: '#18223a',
  },
} as const;

/** Panic mode: ember-on-charcoal, used in both light and dark mode while panic mode is on. */
export const PanicColors = {
  text: '#fff4ec',
  textSecondary: '#f4b9a2',
  textMuted: '#a97a6c',
  background: '#140606',
  backgroundElement: '#2a0d0a',
  backgroundSelected: '#45140f',
  card: '#1e0907',
  border: 'rgba(255,120,80,0.20)',
  hero: '#6e1007',
  heroText: '#ffffff',
  heroTextSecondary: '#ffc1a6',
  income: '#4cc76a',
  expense: '#ff6a3d',
  savings: '#ffb020',
  unsorted: '#6b4a44',
  accent: '#ff7a1a',
  special: '#ffd060',
  backgroundTint: '#2a0905',
  cardTint: '#2e0c08',
} as const satisfies Record<keyof typeof Colors.dark, string>;

/** Fire gradient stops, hottest last. */
export const Fire = {
  smoke: '#8a807c',
  red: '#d7261e',
  orange: '#ff6a1a',
  amber: '#ffaa1f',
  yellow: '#ffe066',
  core: '#fff6c8',
} as const;

/**
 * Fixed categorical palette (validated for color-vision deficiency in this order).
 * Category N always uses slot N; never cycle — categories without a slot fold into "Other".
 */
export const CategoryPalette = {
  light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948'],
  dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'],
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

/**
 * App typefaces, loaded in the root layout. Each weight is its own family, so pick one here instead of
 * setting `fontWeight` (ThemedText does this for you).
 * One grotesque (Inter) carries text, labels and headings; Rajdhani is kept for large numbers and display
 * headings only, where its squared figures read like a HUD readout.
 */
export const Typefaces = {
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
  displaySemiBold: 'Rajdhani_600SemiBold',
  displayBold: 'Rajdhani_700Bold',
} as const;

/** Rajdhani runs small for its size; display text is scaled up by this to match the body face. */
export const DisplayScale = 1.1;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Hard-edged panels: just enough rounding to soften the corners. */
export const Radius = {
  small: 2,
  medium: 4,
  large: 6,
} as const;

/** Height of the bottom tab bar (above the safe-area inset). */
export const BottomTabInset = 64;
export const MaxContentWidth = 720;
