/**
 * App colors for light and dark mode. Components read these through `useTheme()`.
 */

import '@/global.css';

import { Platform } from 'react-native';

/**
 * My GTA palette: neon nights. iOS grouped-list structure with a violet cast, night-purple hero,
 * hot-pink accent (deeper in light mode for contrast) and teal as the second neon.
 * Text colors meet 4.5:1 on the surfaces they sit on (checked against card and background).
 */
export const Colors = {
  light: {
    text: '#120A1C',
    textSecondary: '#6B6475', // 5.0:1 on background, 5.7:1 on card
    textMuted: '#77707F', // 4.8:1 on card
    background: '#F3F0F7',
    backgroundElement: '#ECE8F2',
    backgroundSelected: '#E1DBEA',
    card: '#FFFFFF',
    border: 'rgba(42,11,69,0.14)',
    // Hero balance card: night purple with a sunset stripe
    hero: '#2A0B45',
    heroText: '#FFFFFF', // 17:1
    heroTextSecondary: '#D9C8F0', // 10.9:1
    // Money semantics (always paired with a sign/icon, never color alone)
    income: '#1F7A35', // 5.4:1
    expense: '#D70015', // 5.4:1
    savings: '#5856D6', // 5.7:1
    unsorted: '#B3ABBE',
    accent: '#D6246E', // hot pink, 4.8:1 on white
    onAccent: '#FFFFFF', // 4.8:1 on accent
    neon: '#0FA3B5', // teal, second neon
    backgroundTint: '#F3F0F7',
    cardTint: '#FFFFFF',
  },
  dark: {
    text: '#FFFFFF',
    textSecondary: '#A99DB8', // 7.1:1 on card
    textMuted: '#9A8EAA', // 5.9:1 on card
    background: '#0B0614',
    backgroundElement: '#2A2038',
    backgroundSelected: '#382B4A',
    card: '#1A1226',
    border: 'rgba(201,184,232,0.16)',
    hero: '#2A0B45',
    heroText: '#FFFFFF',
    heroTextSecondary: '#D9C8F0',
    income: '#30D158',
    expense: '#FF453A',
    savings: '#7D7AFF',
    unsorted: '#5E5470',
    accent: '#FF5C9A', // 6.3:1 on card
    onAccent: '#1A0630', // 6.5:1 on accent
    neon: '#2EC4D6',
    backgroundTint: '#0B0614',
    cardTint: '#1A1226',
  },
} as const;

/** Sunset stripe colors, top to bottom (from the app icon). */
export const Sunset = ['#FFD23F', '#FF9F1C', '#FF6B3D', '#FF3C83', '#C81E8A'] as const;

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
  onAccent: '#140606',
  neon: '#ffb020',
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

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  small: 10,
  medium: 16,
  large: 24,
} as const;

/** Height of the bottom tab bar (above the safe-area inset). */
export const BottomTabInset = 72;
export const MaxContentWidth = 720;
