import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';

const SIZE = 320;

// Static accent glow for dark themes. Place inside a relative wrapper, behind the card.
export default function AmbientGlow({ strength = 1 }: { strength?: number }) {
  const c = useColors();
  const name = useStore().settings.theme;
  if (name === 'light') return null;
  return (
    <Svg
      pointerEvents="none"
      width={SIZE}
      height={SIZE}
      style={{ position: 'absolute', top: -SIZE / 4, alignSelf: 'center', left: '50%', marginLeft: -SIZE / 2 }}
    >
      <Defs>
        <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={c.accent} stopOpacity={0.1 * strength} />
          <Stop offset="1" stopColor={c.accent} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={SIZE} height={SIZE} fill="url(#glow)" />
    </Svg>
  );
}
