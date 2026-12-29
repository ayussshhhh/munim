import React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Text } from './Text';
import { Caption } from './ui';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';

export interface Slice {
  label: string;
  value: number;
  color: string;
}

// Pie of shares. Slices start at 12 o'clock and run clockwise.
// Tapping a slice or its legend row reports its label. The selected slice stays full colour, the rest fade.
export function PieChart({
  slices,
  size = 200,
  selected = null,
  onSlicePress,
}: {
  slices: Slice[];
  size?: number;
  selected?: string | null;
  onSlicePress?: (label: string) => void;
}) {
  const c = useColors();
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const cx = size / 2;
  const r = size / 2 - space.s1;
  let angle = -Math.PI / 2;
  const paths = slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const frac = total ? s.value / total : 0;
      if (frac >= 0.9999) return { ...s, d: '', full: true };
      const start = angle;
      angle += frac * Math.PI * 2;
      const x1 = cx + r * Math.cos(start);
      const y1 = cx + r * Math.sin(start);
      const x2 = cx + r * Math.cos(angle);
      const y2 = cx + r * Math.sin(angle);
      const large = frac > 0.5 ? 1 : 0;
      return { ...s, d: `M ${cx} ${cx} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`, full: false };
    });
  return (
    <View style={{ alignItems: 'center', gap: space.s2 }}>
      <Svg width={size} height={size}>
        {paths.map((p) => {
          const opacity = selected === null || selected === p.label ? 1 : 0.35;
          return p.full ? (
            <Circle key={p.label} cx={cx} cy={cx} r={r} fill={p.color} fillOpacity={opacity} onPress={() => onSlicePress?.(p.label)} />
          ) : (
            <Path key={p.label} d={p.d} fill={p.color} fillOpacity={opacity} onPress={() => onSlicePress?.(p.label)} />
          );
        })}
      </Svg>
      <View style={styles.legend}>
        {slices.map((s) => {
          const pct = total ? Math.round((s.value / total) * 100) : 0;
          return (
            <Pressable
              key={s.label}
              accessibilityRole={onSlicePress ? 'button' : undefined}
              onPress={() => onSlicePress?.(s.label)}
              style={styles.legendRow}>
              <View style={[styles.dot, { backgroundColor: s.color }]} />
              <Text style={[type.caption, { color: c.text, flex: 1 }]} numberOfLines={1}>
                {s.label}
              </Text>
              <Caption>{`${pct}%`}</Caption>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// Lines through the same x positions for several series. Zero is drawn as a baseline.
export function LineChart({ labels, series, height = 180 }: { labels: string[]; series: { name: string; color: string; values: number[] }[]; height?: number }) {
  const c = useColors();
  const { width: screen } = useWindowDimensions();
  const W = screen - space.screen * 2;
  const H = height;
  const pad = space.s2;
  const all = series.flatMap((s) => s.values);
  const max = Math.max(1, ...all);
  const min = Math.min(0, ...all);
  const span = max - min || 1;
  const x = (i: number) => (labels.length <= 1 ? W / 2 : pad + (i * (W - pad * 2)) / (labels.length - 1));
  const y = (v: number) => pad + (H - pad * 2) * (1 - (v - min) / span);
  const zeroY = y(0);
  return (
    <View>
      <Svg width={W} height={H}>
        <Line x1={0} x2={W} y1={zeroY} y2={zeroY} stroke={c.border} strokeWidth={1} />
        {series.map((s) => {
          const d = s.values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(v)}`).join(' ');
          return (
            <React.Fragment key={s.name}>
              <Path d={d} stroke={s.color} strokeWidth={2.5} fill="none" />
              {s.values.map((v, i) => (
                <Circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill={s.color} />
              ))}
            </React.Fragment>
          );
        })}
      </Svg>
      <View style={styles.axis}>
        {labels.map((l) => (
          <Text key={l} style={[type.micro, { color: c.text2 }]}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

// Vertical bars for each label. Several series sit side by side, and negative values go below the zero line.
export function ColumnChart({ labels, series, height = 160 }: { labels: string[]; series: { name: string; color: string; values: number[] }[]; height?: number }) {
  const c = useColors();
  const all = series.flatMap((s) => s.values);
  const max = Math.max(1, ...all.map((v) => Math.abs(v)));
  const half = height / 2;
  return (
    <View>
      <View style={[styles.columns, { height }]}>
        {labels.map((l, i) => (
          <View key={l} style={styles.colWrap}>
            <View style={styles.colPair}>
              {series.map((s) => {
                const v = s.values[i] ?? 0;
                const h = (Math.abs(v) / max) * (half - space.s1);
                return (
                  <View
                    key={s.name}
                    style={[
                      styles.col,
                      v >= 0 ? { position: 'absolute', bottom: half, height: Math.max(h, 2) } : { position: 'absolute', top: half, height: Math.max(h, 2) },
                      { backgroundColor: s.color },
                    ]}
                  />
                );
              })}
            </View>
          </View>
        ))}
      </View>
      <View style={[styles.axis, { marginTop: space.s1 }]}>
        {labels.map((l) => (
          <Text key={l} style={[type.micro, { color: c.text2, textAlign: 'center', flex: 1 }]}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: {
    alignSelf: 'stretch',
    gap: space.half,
    paddingHorizontal: space.s2,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
  },
  dot: {
    width: space.s1,
    height: space.s1,
    borderRadius: space.half,
  },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space.s1,
  },
  columns: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  colWrap: {
    flex: 1,
    alignItems: 'center',
    position: 'relative',
  },
  colPair: {
    flex: 1,
    width: '100%',
    position: 'relative',
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.half,
  },
  col: {
    width: space.s1,
    borderRadius: space.half,
  },
});
