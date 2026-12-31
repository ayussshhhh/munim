import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { BlurView } from 'expo-blur';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { accountBalances, netWorth, netWorthSeries } from '../domain/ledger';
import { addDaysIso, longDate } from '../domain/dates';
import { netWorthAt, toIsoDate } from '../domain/ledger';
import { formatMoney } from '../domain/money';
import type { CurrencyCode } from '../domain/types';
import type { Snapshot } from '../data/repository';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';
import { EXIT_TIMING } from '../theme/motion';
import { Amount, Caption, Dropdown, ListRow, SectionLabel, SPRING } from './ui';

// Hours ranges plot one point per hour. Day ranges plot one point per day.
export const RANGES: { label: string; name: string; hours?: number; days?: number; word: string }[] = [
  { label: '24H', name: 'Last 24 hours', hours: 24, word: 'today' },
  { label: '3D', name: 'Last 3 days', days: 3, word: 'over 3 days' },
  { label: '7D', name: 'Last 7 days', days: 7, word: 'this week' },
  { label: '30D', name: 'Last 30 days', days: 30, word: 'this month' },
  { label: '60D', name: 'Last 60 days', days: 60, word: 'over 60 days' },
  { label: '90D', name: 'Last 90 days', days: 90, word: 'over 90 days' },
  { label: '1Y', name: 'Last year', days: 365, word: 'over the year' },
];

const CHART_H = 160;
const MAX_POINTS = 120;
const EXIT = EXIT_TIMING;

export interface Series {
  points: { date: string; value: number }[];
  first: number;
  last: number;
  changePct: number | null;
}

// Net worth over a range, plus the change across it. `extra` is a constant added to every point,
// used for the investments amount when it is included.
export function useSeries(snap: Snapshot, range: (typeof RANGES)[number], today: string, extra = 0): Series {
  return useMemo(() => {
    let points: { date: string; value: number }[];
    if (range.hours) {
      // One point per hour, ending at the current hour. The date keeps its time for the readout.
      const now = new Date();
      points = [];
      for (let i = range.hours - 1; i >= 1; i--) {
        const d = new Date(now.getTime() - i * 3600_000);
        d.setMinutes(0, 0, 0);
        const key = `${toIsoDate(d)}T${String(d.getHours()).padStart(2, '0')}:00`;
        points.push({ date: key, value: netWorthAt(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments, key) + extra });
      }
      // The last point is the actual current time, so this hour's movements are included.
      const nowKey = `${toIsoDate(now)}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      points.push({ date: nowKey, value: netWorthAt(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments, nowKey) + extra });
    } else {
      const days = range.days ?? 30;
      points = netWorthSeries(
        snap.accounts,
        snap.transactions,
        snap.repayments,
        addDaysIso(today, -(days - 1)),
        days,
        today,
        snap.friendPayments,
      ).map((p) => ({ date: p.date, value: p.value + extra }));
    }
    const first = points[0]?.value ?? 0;
    const last = points[points.length - 1]?.value ?? 0;
    const changePct = first === 0 ? null : ((last - first) / Math.abs(first)) * 100;
    return { points, first, last, changePct };
  }, [snap, range, today, extra]);
}

// Line graph with drag-to-read. The drag only claims horizontal gestures, so vertical ones still reach the panel.
function LineChart({ points, currency }: { points: Series['points']; currency: CurrencyCode }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState<number | null>(null);
  const widthRef = useRef(0);
  const countRef = useRef(0);
  widthRef.current = width;
  countRef.current = points.length;

  // Downsample long ranges so the path stays light.
  const sampled = useMemo(() => {
    const step = Math.max(1, Math.ceil(points.length / MAX_POINTS));
    const out: { i: number; date: string; value: number }[] = [];
    for (let i = 0; i < points.length; i += step) out.push({ i, ...points[i] });
    const last = points.length - 1;
    if (last >= 0 && out[out.length - 1].i !== last) out.push({ i: last, ...points[last] });
    return out;
  }, [points]);

  const values = sampled.map((p) => p.value);
  const lo = values.length ? Math.min(...values) : 0;
  const hi = values.length ? Math.max(...values) : 0;
  const span = hi - lo || 1;
  const xOf = (k: number) => (sampled.length <= 1 ? 0 : (k / (sampled.length - 1)) * width);
  const yOf = (v: number) => CHART_H - 8 - ((v - lo) / span) * (CHART_H - 16);

  const line = sampled.map((p, k) => `${k === 0 ? 'M' : 'L'}${xOf(k).toFixed(1)} ${yOf(p.value).toFixed(1)}`).join(' ');
  const area = sampled.length ? `${line} L${width} ${CHART_H} L0 ${CHART_H} Z` : '';

  const pick = (x: number) => {
    const n = countRef.current;
    if (!widthRef.current || n === 0) return;
    const rel = Math.min(1, Math.max(0, x / widthRef.current));
    setIndex(Math.round(rel * (n - 1)));
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderGrant: (e) => pick(e.nativeEvent.locationX),
        onPanResponderMove: (e) => pick(e.nativeEvent.locationX),
        onPanResponderRelease: () => setIndex(null),
        onPanResponderTerminate: () => setIndex(null),
      }),
    // pick only reads refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Map the chosen raw point to its place in the sampled line.
  const activeK = index === null ? -1 : sampled.reduce((best, p, k) => (p.i <= index ? k : best), -1);
  const active = activeK >= 0 ? sampled[activeK] : null;
  const last = points[points.length - 1];

  return (
    <View>
      <Caption>
        {active
          ? `${active.date === last?.date ? 'Today' : longDate(active.date)} · ${formatMoney(active.value, currency)}`
          : 'Drag across the graph to read a day'}
      </Caption>
      <View
        {...responder.panHandlers}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: CHART_H, marginTop: space.s2 }}
      >
        {width > 0 ? (
          <Svg width={width} height={CHART_H}>
            <Path d={area} fill={c.accent} fillOpacity={0.12} />
            <Path d={line} stroke={c.accent} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {active ? (
              <>
                <Line x1={xOf(activeK)} x2={xOf(activeK)} y1={0} y2={CHART_H} stroke={c.text3} strokeWidth={1} />
                <Circle cx={xOf(activeK)} cy={yOf(active.value)} r={4} fill={c.accent} stroke={c.canvas} strokeWidth={2} />
              </>
            ) : null}
          </Svg>
        ) : null}
      </View>
    </View>
  );
}

// Full net worth panel that drops from the top. It blurs the screen behind it as it opens.
// `blurTarget` must be a sibling of the screens' BlurTargetView, not nested in it.
export function NetWorthSheet({
  onClose,
  snap,
  currency,
  rangeIdx,
  onRangeChange,
  today,
  investmentsMinor,
  blurTarget,
}: {
  onClose: () => void;
  snap: Snapshot;
  currency: CurrencyCode;
  rangeIdx: number;
  onRangeChange: (i: number) => void;
  today: string;
  investmentsMinor: number; // 0 when investments are not included
  blurTarget: React.RefObject<View | null>;
}) {
  const c = useColors();
  const { settings } = useStore();
  const insets = useSafeAreaInsets();
  // The panel is exactly one screen tall, so when closed it sits fully above the screen.
  const height = Dimensions.get('window').height;
  const progress = useSharedValue(0); // 0 closed, 1 open
  const range = RANGES[rangeIdx];
  const series = useSeries(snap, range, today, investmentsMinor);
  const balances = useMemo(
    () => accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments),
    [snap],
  );
  // The headline is the last point of the series, so the two always agree.
  const total = (series.points.length ? series.last : netWorth(balances, snap.accounts) + investmentsMinor);

  useEffect(() => {
    progress.value = withSpring(1, { ...SPRING, overshootClamping: true });
  }, [progress]);

  const finishClose = () => onClose();
  const close = () => {
    progress.value = withTiming(0, EXIT, (finished) => {
      if (finished) runOnJS(finishClose)();
    });
  };

  // Pull up on the panel to close it. It follows the finger, then either closes or springs back.
  const pull = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy < -8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
        onPanResponderMove: (_, g) => {
          progress.value = Math.max(0, Math.min(1, 1 + g.dy / height));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy < -height * 0.2) close();
          else progress.value = withSpring(1, { ...SPRING, overshootClamping: true });
        },
        onPanResponderTerminate: () => {
          progress.value = withSpring(1, { ...SPRING, overshootClamping: true });
        },
      }),
    // close reads only stable values (the shared value and the parent's onClose).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [height, progress],
  );

  // Everything keys off one progress value, so the panel, scrim and blur move together.
  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (progress.value - 1) * height }] }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  const pct = series.changePct;
  const blurTint = settings.theme === 'light' ? 'light' : 'dark';

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, fadeStyle]} pointerEvents="none">
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={45}
          tint={blurTint}
          style={StyleSheet.absoluteFill}
        />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
      </Animated.View>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} />
      <Animated.View
        {...pull.panHandlers}
        style={[
          styles.panel,
          // bottom runs off the screen so the panel never shows the content underneath as it moves.
          {
            backgroundColor: c.surfaceRaised,
            paddingTop: insets.top + space.s2,
            height,
          },
          panelStyle,
        ]}
      >
        <SectionLabel style={{ paddingHorizontal: space.screen, marginBottom: 0 }}>Net worth</SectionLabel>

        <View style={{ paddingHorizontal: space.screen, marginTop: space.s1 }}>
          <Amount minor={total} currency={currency} size="display" />
          <Text style={[type.title, { color: c.text, marginTop: space.s1 }]}>
            {pct === null
              ? 'Nothing to compare yet for this range.'
              : pct === 0
              ? `Your net worth hasn't changed ${range.word}.`
              : `Your net worth is ${pct > 0 ? 'up' : 'down'} ${Math.abs(pct).toFixed(1)}% ${range.word}.`}
          </Text>
          <View style={styles.rangePick}>
            <Dropdown<number>
              label="Range"
              value={rangeIdx}
              options={RANGES.map((r, i) => ({ value: i, label: `${r.label} · ${r.name}` }))}
              onChange={onRangeChange}
            />
          </View>
        </View>

        <View style={{ paddingHorizontal: space.screen, marginTop: space.s2 }}>
          <LineChart points={series.points} currency={currency} />
        </View>

        <View style={{ marginTop: space.s3 }}>
          <SectionLabel>Accounts</SectionLabel>
          {snap.accounts.map((a, i) => (
            <ListRow
              key={a.id}
              first={i === 0}
              title={a.name}
              caption={a.currency}
              end={<Amount minor={balances.get(a.id) ?? 0} currency={a.currency} />}
            />
          ))}
          {investmentsMinor > 0 ? (
            <ListRow
              first={snap.accounts.length === 0}
              title="Investments"
              caption="Sample portfolio"
              end={<Amount minor={investmentsMinor} currency={currency} />}
            />
          ) : null}
        </View>

        <View style={[styles.pullHint, { bottom: insets.bottom + space.s2 }]}>
          <View style={[styles.grab, { backgroundColor: c.text2 }]} />
          <Caption>Pull up to close</Caption>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    borderBottomLeftRadius: radius.sheet,
    borderBottomRightRadius: radius.sheet,
    paddingBottom: space.s2,
    overflow: 'hidden',
  },
  rangePick: {
    marginTop: space.s2,
    width: 220,
  },
  // Pinned to the bottom of the panel, so it reads as the end of the overlay.
  pullHint: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: space.s1,
  },
  grab: {
    width: 40,
    height: 4,
    borderRadius: radius.sm,
    opacity: 0.6,
  },
});
