/**
 * App colors for light and dark mode. Components read these through `useTheme()`.
 */

import '@/global.css';

import { Platform } from 'react-native';

/**
 * iOS system colors (Human Interface Guidelines). Grouped backgrounds, label hierarchy and system tints, so the
 * app reads like a first-party Apple app in both modes.
 */
export const Colors = {
  light: {
    text: '#000000',
    textSecondary: 'rgba(60,60,67,0.6)',
    textMuted: '#8e8e93',
    background: '#f2f2f7', // systemGroupedBackground
    backgroundElement: 'rgba(118,118,128,0.12)', // tertiarySystemFill: inputs, segmented tracks, chips
    backgroundSelected: 'rgba(118,118,128,0.2)',
    card: '#ffffff', // secondarySystemGroupedBackground
    border: 'rgba(60,60,67,0.18)', // separator
    // Featured card (gym, prayer, workouts heroes)
    hero: '#007aff',
    heroText: '#ffffff',
    heroTextSecondary: 'rgba(255,255,255,0.75)',
    // Money semantics (always paired with a sign/icon, never color alone)
    income: '#248a3d', // accessible systemGreen for text on white
    expense: '#ff3b30',
    savings: '#007aff',
    unsorted: '#aeaeb2',
    accent: '#007aff',
    special: '#ff9500',
    backgroundTint: '#f2f2f7',
    cardTint: '#ffffff',
  },
  dark: {
    text: '#ffffff',
    textSecondary: 'rgba(235,235,245,0.6)',
    textMuted: '#8e8e93',
    background: '#000000',
    backgroundElement: 'rgba(118,118,128,0.24)',
    backgroundSelected: 'rgba(118,118,128,0.36)',
    card: '#1c1c1e',
    border: 'rgba(84,84,88,0.6)',
    hero: '#0a84ff',
    heroText: '#ffffff',
    heroTextSecondary: 'rgba(255,255,255,0.75)',
    income: '#30d158',
    expense: '#ff453a',
    savings: '#0a84ff',
    unsorted: '#636366',
    accent: '#0a84ff',
    special: '#ff9f0a',
    backgroundTint: '#000000',
    cardTint: '#1c1c1e',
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
  // iOS system blue, orange, green, yellow, pink, teal, indigo, red.
  light: ['#007aff', '#ff9500', '#34c759', '#ffcc00', '#ff2d55', '#30b0c7', '#5856d6', '#ff3b30'],
  dark: ['#0a84ff', '#ff9f0a', '#30d158', '#ffd60a', '#ff375f', '#40c8e0', '#5e5ce6', '#ff453a'],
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

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** iOS corner radii; pair with `borderCurve: 'continuous'` for Apple's squircle corners. */
export const Radius = {
  small: 8,
  medium: 12,
  large: 20,
} as const;

/** Height of the bottom tab bar (above the safe-area inset). */
export const BottomTabInset = 72;
export const MaxContentWidth = 720;
