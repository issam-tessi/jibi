import Svg, { Path, Rect } from 'react-native-svg';

/** Brand colors of the My GTA mark (neon sunset). */
export const BrandColors = {
  night: '#2A0B45',
  pink: '#FF3C83',
  teal: '#2EC4D6',
  gold: '#FFD23F',
} as const;

const SUN = [
  [
    'M512 240 L410.6 259 L371.2 278 L342.7 297 L320.2 316 L301.8 335 L286.5 354 L273.7 373 L263 392 L254.1 411 L246.9 430 L777.1 430 L769.9 411 L761 392 L750.3 373 L737.5 354 L722.2 335 L703.8 316 L681.3 297 L652.8 278 L613.4 259 L512 240 Z',
    '#FFD23F',
  ],
  [
    'M246.9 430 L244.6 437 L242.5 444 L240.6 451 L239 458 L237.5 465 L236.1 472 L235 479 L234.1 486 L233.3 493 L232.7 500 L791.3 500 L790.7 493 L789.9 486 L789 479 L787.9 472 L786.5 465 L785 458 L783.4 451 L781.5 444 L779.4 437 L777.1 430 Z',
    '#FFA41C',
  ],
  [
    'M232.7 500 L232.4 506 L232.1 512 L232 518 L232 524 L232.2 530 L232.5 536 L232.9 542 L233.4 548 L234.1 554 L234.9 560 L789.1 560 L789.9 554 L790.6 548 L791.1 542 L791.5 536 L791.8 530 L792 524 L792 518 L791.9 512 L791.6 506 L791.3 500 Z',
    '#FF6B3D',
  ],
  [
    'M237.3 574 L238.2 578.6 L239.2 583.2 L240.3 587.8 L241.5 592.4 L242.8 597 L244.2 601.6 L245.6 606.2 L247.1 610.8 L248.8 615.4 L250.5 620 L773.5 620 L775.2 615.4 L776.9 610.8 L778.4 606.2 L779.8 601.6 L781.2 597 L782.5 592.4 L783.7 587.8 L784.8 583.2 L785.8 578.6 L786.7 574 Z',
    '#FF3C83',
  ],
  [
    'M259 640 L261 644 L263 648 L265.1 652 L267.2 656 L269.5 660 L271.9 664 L274.3 668 L276.8 672 L279.5 676 L282.2 680 L741.8 680 L744.5 676 L747.2 672 L749.7 668 L752.1 664 L754.5 660 L756.8 656 L758.9 652 L761 648 L763 644 L765 640 Z',
    '#EE2A8C',
  ],
  [
    'M302.7 706 L305.6 709.2 L308.6 712.4 L311.6 715.6 L314.8 718.8 L318.1 722 L321.5 725.2 L325 728.4 L328.6 731.6 L332.4 734.8 L336.3 738 L687.7 738 L691.6 734.8 L695.4 731.6 L699 728.4 L702.5 725.2 L705.9 722 L709.2 718.8 L712.4 715.6 L715.4 712.4 L718.4 709.2 L721.3 706 Z',
    '#C81E8A',
  ],
  [
    'M385.9 770 L392 773 L398.6 776 L405.6 779 L413.2 782 L421.6 785 L430.9 788 L441.6 791 L454.3 794 L471.1 797 L512 800 L512 800 L552.9 797 L569.7 794 L582.4 791 L593.1 788 L602.4 785 L610.8 782 L618.4 779 L625.4 776 L632 773 L638.1 770 Z',
    '#C81E8A',
  ],
] as const;
const PALM = [
  ['M690 812 Q702 620 652 446', 46],
  ['M652 440 Q560 372 454 446', 52],
  ['M652 440 Q604 322 506 300', 48],
  ['M652 440 Q722 318 826 324', 48],
  ['M652 440 Q770 404 842 500', 52],
  ['M652 440 Q596 452 560 540', 40],
] as const;
const SEA = [
  [150, 798, 724, 28],
  [262, 854, 500, 16],
] as const;

/**
 * My GTA mark: a striped neon sun setting behind a palm, over a teal sea line.
 * Same geometry as the app icon (assets/expo.icon, scripts/render-icons.mjs).
 * `bare` drops the night tile for use on a dark surface.
 */
export function Logo({ size = 32, bare = false }: { size?: number; bare?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" accessibilityLabel="My GTA">
      {!bare && <Rect width="1024" height="1024" rx="230" fill={BrandColors.night} />}
      {SUN.map(([d, fill]) => (
        <Path key={d} d={d} fill={fill} />
      ))}
      {SEA.map(([x, y, w, h]) => (
        <Rect key={y} x={x} y={y} width={w} height={h} rx={h / 2} fill={BrandColors.teal} />
      ))}
      {PALM.map(([d, w]) => (
        <Path key={d} d={d} fill="none" stroke="#12041F" strokeWidth={w} strokeLinecap="round" />
      ))}
    </Svg>
  );
}
