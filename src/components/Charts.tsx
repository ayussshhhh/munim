import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Text as SvgText } from 'react-native-svg';
import { Text } from './Text';
import { Caption, type IconName } from './ui';
import { Icon } from './Icon';
import { useColors } from '../theme/useColors';
import { space, touch, type } from '../theme/tokens';
import { layoutPieLabels } from '../domain/pieLabels';
import { compactMoney, niceTicks } from '../domain/chartScale';
import { formatMoney } from '../domain/money';
import type { CurrencyCode } from '../domain/types';
import { useStore } from '../state/store';

export interface Slice {
  label: string;
  value: number;
  color: string;
  icon?: IconName; // shown in a round badge beside the slice's label; omitted when absent
}

const LABEL_ICON = 24;
const GAP_PX = 2;
const POP = 4;

// Donut of shares with outside labels and leader lines. Slices start at 12 o'clock and run clockwise.
// Tapping a slice or its legend row reports its label. The selected slice pops out, the rest fade.
// formatValue turns a slice value into text for the centre; the default shows the plain number.
export function PieChart({
  slices,
  size = 200,
  selected = null,
  onSlicePress,
  formatValue,
}: {
  slices: Slice[];
  size?: number; // chart height
  selected?: string | null;
  onSlicePress?: (label: string) => void;
  formatValue?: (value: number) => string;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const W = width || 320;
  const H = size;
  const cx = W / 2;
  const cy = H / 2;
  const r = Math.max(40, Math.min(72, W / 2 - 84));
  const ri = r * 0.6;
  const fmt = formatValue ?? ((v: number) => String(Math.round(v / 100)));
  const live = slices.filter((s) => s.value > 0);
  const total = live.reduce((s, x) => s + x.value, 0);
  const fracs = live.map((s) => (total ? s.value / total : 0));
  const pos = layoutPieLabels(
    fracs.map((frac) => ({ frac })),
    cx,
    cy,
    r,
    H,
  );
  let angle = -Math.PI / 2;
  const paths = live.map((s, i) => {
    const frac = fracs[i];
    const full = frac >= 0.9999;
    const start = angle;
    angle += frac * Math.PI * 2;
    const mid = pos[i].mid;
    let d = '';
    if (!full) {
      const insetO = Math.min(GAP_PX / 2 / r, (angle - start) / 2 - 0.001);
      const insetI = Math.min(GAP_PX / 2 / ri, (angle - start) / 2 - 0.001);
      const a0 = start + insetO;
      const a1 = angle - insetO;
      const b0 = start + insetI;
      const b1 = angle - insetI;
      const large = angle - start > Math.PI ? 1 : 0;
      d =
        `M ${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A ${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)} ` +
        `L ${cx + ri * Math.cos(b1)} ${cy + ri * Math.sin(b1)} A ${ri} ${ri} 0 ${large} 0 ${cx + ri * Math.cos(b0)} ${cy + ri * Math.sin(b0)} Z`;
    }
    return { ...s, d, full, mid, frac, pos: pos[i] };
  });
  const sel = selected === null ? undefined : paths.find((p) => p.label === selected);
  return (
    <View style={{ alignItems: 'center', gap: space.s2 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ width: W, height: H }}>
        <Svg width={W} height={H}>
          {paths.map((p) => {
            const isSel = selected === p.label;
            const opacity = selected === null || isSel ? 1 : 0.35;
            const tx = isSel ? POP * Math.cos(p.mid) : 0;
            const ty = isSel ? POP * Math.sin(p.mid) : 0;
            return (
              <G key={p.label} translate={`${tx}, ${ty}`}>
                {p.full ? (
                  <Circle
                    cx={cx}
                    cy={cy}
                    r={(r + ri) / 2}
                    stroke={p.color}
                    strokeWidth={r - ri}
                    fill="none"
                    strokeOpacity={opacity}
                    onPress={() => onSlicePress?.(p.label)}
                  />
                ) : (
                  <Path d={p.d} fill={p.color} fillOpacity={opacity} onPress={() => onSlicePress?.(p.label)} />
                )}
              </G>
            );
          })}
          {paths.map((p) => {
            const { elbow, anchorX, labelY } = p.pos;
            const ex = cx + r * Math.cos(p.mid);
            const ey = cy + r * Math.sin(p.mid);
            return (
              <Polyline
                key={`l-${p.label}`}
                points={`${ex},${ey} ${elbow.x},${elbow.y} ${anchorX},${labelY}`}
                stroke={c.text2}
                strokeWidth={1}
                fill="none"
                opacity={selected === null || selected === p.label ? 1 : 0.35}
              />
            );
          })}
        </Svg>
        <View pointerEvents="none" style={[styles.centre, { left: cx - ri + 4, top: cy - ri, width: ri * 2 - 8, height: ri * 2 }]}>
          {sel ? (
            <>
              <Text style={[type.micro, { color: c.text2, textAlign: 'center' }]} numberOfLines={1}>
                {sel.label}
              </Text>
              <Text style={[type.row, { color: c.text, textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit>
                {fmt(sel.value)}
              </Text>
              <Text style={[type.micro, { color: c.text2, textAlign: 'center' }]}>{`${Math.round(sel.frac * 100)}%`}</Text>
            </>
          ) : (
            <Text style={[type.row, { color: c.text, textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit>
              {fmt(total)}
            </Text>
          )}
        </View>
        {paths.map((p) => {
          const isSel = selected === p.label;
          const { side, anchorX, labelY } = p.pos;
          const top = Math.min(H - LABEL_ICON, Math.max(0, labelY - LABEL_ICON / 2));
          const pct = `${Math.round(p.frac * 100)}%`;
          const edge = side === 'right' ? { left: anchorX + 2 } : { right: W - anchorX + 2 };
          return (
            <View
              key={`t-${p.label}`}
              pointerEvents="none"
              style={[
                styles.label,
                edge,
                { top, height: LABEL_ICON, flexDirection: side === 'right' ? 'row' : 'row-reverse', opacity: selected === null || isSel ? 1 : 0.5 },
              ]}
            >
              {p.icon ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.badge,
                    {
                      width: LABEL_ICON,
                      height: LABEL_ICON,
                      borderRadius: LABEL_ICON / 2,
                      backgroundColor: c.surfaceRaised,
                      borderColor: p.color,
                      borderWidth: isSel ? 3 : 2,
                    },
                  ]}
                >
                  <Icon name={p.icon} size={12} color={c.text} />
                </View>
              ) : null}
              <Text style={[type.micro, { color: c.text }]}>{pct}</Text>
            </View>
          );
        })}
      </View>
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

const GUT = 44; // width of the y label column
const READOUT_H = 24;

// Currency for axis labels and readouts: the prop, else the app setting.
function useCurrency(prop?: CurrencyCode): CurrencyCode {
  const { settings } = useStore();
  return prop ?? settings.currency;
}

interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

function Readout({ title, rows, hint }: { title?: string; rows: { color: string; text: string }[]; hint: string }) {
  const c = useColors();
  return (
    <View style={{ height: READOUT_H, justifyContent: 'center' }} accessibilityLiveRegion="polite">
      {title === undefined ? (
        <Text style={[type.micro, { color: c.text3 }]}>{hint}</Text>
      ) : (
        <View style={[styles.pill, { backgroundColor: c.chip }]}>
          <Text style={[type.micro, { color: c.text }]}>{title}</Text>
          {rows.map((r, i) => (
            <View key={i} style={styles.pillItem}>
              <View style={[styles.dot, { backgroundColor: r.color }]} />
              <Text style={[type.micro, { color: c.text }]}>{r.text}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// Lines through the same x positions for several series. Gridlines carry y labels; touch and drag to read a point.
// area fills under the first series. reference draws a dashed line with a label.
export function LineChart({
  labels,
  series,
  height = 180,
  area = false,
  reference,
  currency,
}: {
  labels: string[];
  series: ChartSeries[];
  height?: number;
  area?: boolean;
  reference?: { value: number; label: string };
  currency?: CurrencyCode;
}) {
  const c = useColors();
  const cur = useCurrency(currency);
  const [W, setW] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const H = height;
  const pad = space.s1;
  const n = labels.length;
  const all = [...series.flatMap((s) => s.values), ...(reference ? [reference.value] : [])];
  const ticks = niceTicks(Math.min(0, ...all), Math.max(1, ...all), 4);
  const min = ticks[0];
  const max = ticks[ticks.length - 1];
  const span = max - min || 1;
  const left = GUT + pad;
  const right = Math.max(left + 1, W - pad);
  const x = (i: number) => (n <= 1 ? (left + right) / 2 : left + (i * (right - left)) / (n - 1));
  const y = (v: number) => pad + (H - pad * 2) * (1 - (v - min) / span);

  const geo = useRef({ left, right, n });
  geo.current = { left, right, n };
  const pick = (px: number) => {
    const g = geo.current;
    if (g.n === 0) return;
    const rel = Math.min(1, Math.max(0, (px - g.left) / (g.right - g.left)));
    setActive(g.n === 1 ? 0 : Math.round(rel * (g.n - 1)));
  };
  // Same approach as the net worth sheet: claim horizontal drags, release on lift.
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderGrant: (e) => pick(e.nativeEvent.locationX),
        onPanResponderMove: (e) => pick(e.nativeEvent.locationX),
        onPanResponderRelease: () => setActive(null),
        onPanResponderTerminate: () => setActive(null),
      }),
    // pick only reads refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // At most five x labels, spread evenly and always including the first and last.
  const shownIdx: number[] = [];
  if (n > 0) {
    const k = Math.min(5, n);
    for (let j = 0; j < k; j++) shownIdx.push(k === 1 ? 0 : Math.round((j * (n - 1)) / (k - 1)));
  }
  const LBL_W = 64;

  const a = active !== null && active < n ? active : null;
  const base = series[0];
  const areaD =
    area && base && n > 0
      ? `${base.values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(v)}`).join(' ')} L ${x(n - 1)} ${y(Math.max(min, 0))} L ${x(0)} ${y(Math.max(min, 0))} Z`
      : '';

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Readout
        title={a !== null ? labels[a] : undefined}
        rows={a !== null ? series.map((s) => ({ color: s.color, text: `${s.name} ${formatMoney(s.values[a] ?? 0, cur)}` })) : []}
        hint="Drag across the chart to read it"
      />
      <View {...responder.panHandlers} style={{ height: H }}>
        {W > 0 ? (
          <Svg width={W} height={H}>
            {ticks.map((t) => (
              <React.Fragment key={t}>
                <Line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke={c.border} strokeWidth={1} />
                <SvgText x={GUT} y={y(t) + 4} fontSize={10} fill={c.text2} textAnchor="end">
                  {compactMoney(t, cur)}
                </SvgText>
              </React.Fragment>
            ))}
            {reference ? (
              <>
                <Line x1={left} x2={right} y1={y(reference.value)} y2={y(reference.value)} stroke={c.text2} strokeWidth={1} strokeDasharray="4 4" />
                <SvgText x={right} y={y(reference.value) - 4} fontSize={10} fill={c.text2} textAnchor="end">
                  {reference.label}
                </SvgText>
              </>
            ) : null}
            {areaD ? <Path d={areaD} fill={base.color} fillOpacity={0.15} /> : null}
            {series.map((s) => {
              const d = s.values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(v)}`).join(' ');
              return (
                <React.Fragment key={s.name}>
                  <Path d={d} stroke={s.color} strokeWidth={2.5} fill="none" />
                  {n <= 12 ? s.values.map((v, i) => <Circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill={s.color} />) : null}
                </React.Fragment>
              );
            })}
            {a !== null ? (
              <>
                <Line x1={x(a)} x2={x(a)} y1={pad} y2={H - pad} stroke={c.text2} strokeWidth={1} />
                {series.map((s) => (
                  <Circle key={s.name} cx={x(a)} cy={y(s.values[a] ?? 0)} r={5} fill={s.color} stroke={c.canvas} strokeWidth={2} />
                ))}
              </>
            ) : null}
          </Svg>
        ) : null}
      </View>
      <View style={{ height: 16, marginTop: space.half }}>
        {W > 0
          ? shownIdx.map((i) => (
              <Text
                key={i}
                numberOfLines={1}
                style={[type.micro, { color: c.text2, position: 'absolute', width: LBL_W, textAlign: 'center', left: Math.min(W - LBL_W, Math.max(0, x(i) - LBL_W / 2)) }]}
              >
                {labels[i]}
              </Text>
            ))
          : null}
      </View>
    </View>
  );
}

// Vertical bars for each label. Several series sit side by side, and negative values go below the zero line.
// Tap a bar to read it: that bar stays at full colour and the rest dim. highlightIndex picks a bar before any tap.
export function ColumnChart({
  labels,
  series,
  height = 160,
  highlightIndex,
  currency,
}: {
  labels: string[];
  series: ChartSeries[];
  height?: number;
  highlightIndex?: number | null;
  currency?: CurrencyCode;
}) {
  const c = useColors();
  const cur = useCurrency(currency);
  const [W, setW] = useState(0);
  const [tapped, setTapped] = useState<number | null>(null);
  const n = labels.length;
  const all = series.flatMap((s) => s.values);
  const hasNeg = all.some((v) => v < 0);
  const ticks = niceTicks(0, Math.max(1, ...all.map((v) => Math.abs(v))), 2);
  const top = ticks[ticks.length - 1];
  const zeroY = hasNeg ? height / 2 : height;
  const unit = (zeroY - 8) / top;
  const plotW = Math.max(0, W - GUT);
  const slot = n ? plotW / n : 0;
  const m = Math.max(1, series.length);
  const barW = Math.max(4, Math.min(24, (slot * 0.7 - (m - 1) * 4) / m));
  const groupW = barW * m + (m - 1) * 4;
  const act = tapped !== null ? tapped : highlightIndex ?? null;
  const a = act !== null && act >= 0 && act < n ? act : null;
  const step = Math.ceil(n / 6) || 1;

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Readout
        title={a !== null ? labels[a] : undefined}
        rows={a !== null ? series.map((s) => ({ color: s.color, text: `${s.name} ${formatMoney(s.values[a] ?? 0, cur)}` })) : []}
        hint="Tap a bar to read it"
      />
      <View style={{ height }}>
        {W > 0 ? (
          <>
            <Svg width={W} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
              {ticks.flatMap((t) => {
                const ys = t === 0 ? [zeroY] : hasNeg ? [zeroY - t * unit, zeroY + t * unit] : [zeroY - t * unit];
                return ys.map((yy, k) => (
                  <React.Fragment key={`${t}-${k}`}>
                    <Line x1={GUT} x2={W} y1={yy} y2={yy} stroke={c.border} strokeWidth={1} />
                    <SvgText x={GUT - space.half} y={yy + 4} fontSize={10} fill={c.text2} textAnchor="end">
                      {compactMoney(k === 1 ? -t : t, cur)}
                    </SvgText>
                  </React.Fragment>
                ));
              })}
            </Svg>
            {labels.map((l, i) => {
              const dim = a !== null && a !== i;
              const x0 = GUT + i * slot + (slot - groupW) / 2;
              return (
                <React.Fragment key={`${l}-${i}`}>
                  {series.map((s, k) => {
                    const v = s.values[i] ?? 0;
                    const h = Math.max(Math.abs(v) * unit, 2);
                    const r = Math.min(barW / 2, 6);
                    return (
                      <View
                        key={s.name}
                        pointerEvents="none"
                        style={[
                          { position: 'absolute', left: x0 + k * (barW + 4), width: barW, height: h, backgroundColor: s.color, opacity: dim ? 0.4 : 1 },
                          v >= 0
                            ? { bottom: height - zeroY, borderTopLeftRadius: r, borderTopRightRadius: r }
                            : { top: zeroY, borderBottomLeftRadius: r, borderBottomRightRadius: r },
                        ]}
                      />
                    );
                  })}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${l}: ${series.map((s) => `${s.name} ${formatMoney(s.values[i] ?? 0, cur)}`).join(', ')}`}
                    accessibilityState={{ selected: a === i }}
                    onPress={() => setTapped((t) => (t === i ? null : i))}
                    style={{ position: 'absolute', left: GUT + i * slot, width: slot, top: 0, height, minWidth: 0 }}
                  />
                </React.Fragment>
              );
            })}
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', marginLeft: GUT, marginTop: space.s1 }}>
        {labels.map((l, i) => (
          <Text key={`${l}-${i}`} numberOfLines={1} style={[type.micro, { color: c.text2, textAlign: 'center', flex: 1 }]}>
            {i % step === 0 ? l : ''}
          </Text>
        ))}
      </View>
    </View>
  );
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HEAT_STEPS = 5;

// Calendar heatmap for one run of days (normally a month). Columns are weeks starting Monday, rows are weekdays.
// A darker cell means more spent that day. Tap a cell to read it; onDayPress also gets the day key (YYYY-MM-DD).
export function Heatmap({
  days,
  color,
  onDayPress,
  currency,
}: {
  days: { date: string; minor: number }[];
  color?: string;
  onDayPress?: (date: string) => void;
  currency?: CurrencyCode;
}) {
  const c = useColors();
  const cur = useCurrency(currency);
  const [sel, setSel] = useState<string | null>(null);
  if (days.length === 0) return null;
  const tint = color ?? c.negative;
  const lead = (new Date(`${days[0].date}T00:00:00`).getDay() + 6) % 7; // Monday = 0
  const cells: ({ date: string; minor: number } | null)[] = [...Array(lead).fill(null), ...days];
  const weeks = Math.ceil(cells.length / 7);
  const max = Math.max(1, ...days.map((d) => d.minor));
  const gap = space.half;
  const labelW = space.s2;
  const size = space.s4;
  const slop = Math.max(0, Math.ceil((touch - size) / 2));
  const stepOf = (minor: number) => (minor > 0 ? Math.max(1, Math.ceil((minor / max) * HEAT_STEPS)) : 0);
  const dayText = (d: string) => {
    const dt = new Date(`${d}T00:00:00`);
    return `${WEEKDAY_ABBR[dt.getDay()]} ${dt.getDate()} ${MONTH_ABBR[dt.getMonth()]}`;
  };
  const total = days.reduce((a, d) => a + d.minor, 0);
  const picked = sel ? days.find((d) => d.date === sel) : undefined;
  return (
    <View>
      <View style={{ height: READOUT_H, justifyContent: 'center' }} accessibilityLiveRegion="polite">
        <Text style={[type.micro, { color: picked ? c.text : c.text3 }]}>
          {picked ? `${dayText(picked.date)} · ${formatMoney(picked.minor, cur)}` : `Total · ${formatMoney(total, cur)}`}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap }}>
        <View style={{ width: labelW, gap }}>
          {Array.from({ length: 7 }, (_, r) => (
            <View key={r} style={{ height: size, justifyContent: 'center' }}>
              <Text style={[type.micro, { color: c.text2 }]}>{'MTWTFSS'[r]}</Text>
            </View>
          ))}
        </View>
        {Array.from({ length: weeks }, (_, w) => (
          <View key={w} style={{ gap }}>
            {Array.from({ length: 7 }, (_, r) => {
              const cell = cells[w * 7 + r];
              if (!cell) return <View key={r} style={{ width: size, height: size }} />;
              const step = stepOf(cell.minor);
              return (
                <Pressable
                  key={r}
                  accessibilityRole="button"
                  accessibilityLabel={`${dayText(cell.date)}: ${formatMoney(cell.minor, cur)}`}
                  accessibilityState={{ selected: sel === cell.date }}
                  hitSlop={slop}
                  onPress={() => {
                    setSel(cell.date);
                    onDayPress?.(cell.date);
                  }}
                  style={{
                    width: size,
                    height: size,
                    borderRadius: space.half,
                    backgroundColor: step > 0 ? tint : c.chip,
                    opacity: step > 0 ? 0.2 + (step / HEAT_STEPS) * 0.8 : 1,
                    borderWidth: sel === cell.date ? 2 : 0,
                    borderColor: c.text,
                  }}
                />
              );
            })}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.half, marginTop: space.s1 }}>
        <Text style={[type.micro, { color: c.text2 }]}>Less</Text>
        {Array.from({ length: HEAT_STEPS }, (_, i) => (
          <View
            key={i}
            style={{ width: space.s1, height: space.s1, borderRadius: space.half / 2, backgroundColor: tint, opacity: 0.2 + ((i + 1) / HEAT_STEPS) * 0.8 }}
          />
        ))}
        <Text style={[type.micro, { color: c.text2 }]}>More</Text>
      </View>
      <Text style={[type.caption, { color: c.text2, marginTop: space.half }]}>Darker days cost more. Tap a day to see its spending.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    position: 'absolute',
    alignItems: 'center',
    gap: space.half,
  },
  centre: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
    paddingHorizontal: space.s1,
    height: READOUT_H,
    borderRadius: 999,
  },
  pillItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.half,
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
