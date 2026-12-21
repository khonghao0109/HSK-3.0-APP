import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { useTheme } from '../theme/theme';
import { ICONS, LOGOS, type IconElement } from './icon-paths';

export type IconName = keyof typeof ICONS;
export type LogoName = keyof typeof LOGOS;

const ELEMENTS = { path: Path, circle: Circle, rect: Rect, ellipse: Ellipse };

// Mirrors `.icon` in docs/ui_reference/shared/css: 24×24 viewBox, stroke currentColor 1.8, round caps.
function renderElements(elements: readonly IconElement[], tint: string) {
  return elements.map(({ t, a }, index) => {
    const Element = ELEMENTS[t];
    const props: Record<string, string> = {};
    for (const [key, value] of Object.entries(a)) props[key] = value === 'currentColor' ? tint : value;
    return <Element key={index} {...props} />;
  });
}

type IconProps = { name: IconName; size?: number; color?: string; strokeWidth?: number };

/** Decorative icon: hidden from screen readers; label the control that contains it. */
export function Icon({ name, size = 20, color, strokeWidth = 1.8 }: IconProps) {
  const { semantic } = useTheme();
  color ??= semantic.textStrong;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`icon-${name}`}
    >
      {renderElements(ICONS[name], color)}
    </Svg>
  );
}

export function Logo({ name, size = 20 }: { name: LogoName; size?: number }) {
  const { semantic } = useTheme();
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`logo-${name}`}
    >
      {renderElements(LOGOS[name], semantic.textStrong)}
    </Svg>
  );
}
