import Svg, { Circle, Path, Rect } from 'react-native-svg';

type IconProps = { color: string; size?: number; strong?: boolean };

/** Outline at rest; the selected tab gets a soft fill and a heavier stroke, like a filled SF Symbol. */
const base = (color: string, strong?: boolean) => ({
  fill: 'none',
  stroke: color,
  strokeWidth: strong ? 2.1 : 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});
const fill = (color: string, strong?: boolean) => (strong ? { fill: color, fillOpacity: 0.22 } : {});

export function MoneyIcon({ color, size = 26, strong }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...base(color, strong)}>
      <Rect x="2.5" y="6" width="19" height="14" rx="3" {...fill(color, strong)} />
      <Path d="M5.5 6l9.6-2.8a1.6 1.6 0 0 1 2 1.1L17.5 6" />
      <Path d="M21.5 11h-4a2 2 0 0 0 0 4h4" />
      <Circle cx="17.6" cy="13" r="0.6" fill={color} />
    </Svg>
  );
}

export function InsightsIcon({ color, size = 26, strong }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...base(color, strong)}>
      <Rect x="3.5" y="12" width="4" height="8.5" rx="1.2" {...fill(color, strong)} />
      <Rect x="10" y="7" width="4" height="13.5" rx="1.2" {...fill(color, strong)} />
      <Rect x="16.5" y="3.5" width="4" height="17" rx="1.2" {...fill(color, strong)} />
    </Svg>
  );
}

export function PrayerIcon({ color, size = 26, strong }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...base(color, strong)}>
      <Path d="M15.5 3.2A8.5 8.5 0 1 0 20.8 14a6.8 6.8 0 0 1-5.3-10.8z" {...fill(color, strong)} />
      <Path d="M18.5 4.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" />
    </Svg>
  );
}

export function HealthIcon({ color, size = 26, strong }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...base(color, strong)}>
      <Path
        d="M12 20.5s-8-4.6-8-10.7A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8c0 6.1-8 10.7-8 10.7z"
        {...fill(color, strong)}
      />
      <Path d="M7 12.5h2.6l1.4-2.5 2 4.5 1.4-2h2.6" />
    </Svg>
  );
}

export function SettingsIcon({ color, size = 26, strong }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...base(color, strong)}>
      <Path
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
        {...fill(color, strong)}
      />
      <Circle cx="12" cy="12" r="3" />
    </Svg>
  );
}
