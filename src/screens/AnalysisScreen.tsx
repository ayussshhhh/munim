import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Text } from '../components/Text';
import { Amount, Caption, Dropdown, EmptyState, IconBox, Overlay, SectionLabel, type IconName } from '../components/ui';
import { LineChart, PieChart, type Slice } from '../components/Charts';
import { monthEndIso, monthStartBefore, todayIso } from '../domain/dates';
import { periodTotals } from '../domain/ledger';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

const MONTHS = 6;
const TOP_IN_FLOW = 5; // categories listed under the income vs spending chart
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Data = 'flow' | 'category' | 'account';
// Income vs spending can show a line or a pie (toggled top right). Categories and accounts are always a pie.
type Chart = 'line' | 'pie';

const DATA_OPTIONS: { value: Data; label: string }[] = [
  { value: 'flow', label: 'Income vs spending' },
  { value: 'category', label: 'Spending by category' },
  { value: 'account', label: 'Spending by account' },
];

interface Row {
  id: string;
  label: string;
  icon: IconName;
  minor: number;
  count: number;
  prevMinor: number;
}

function monthLabel(iso: string): string {
  return MONTH_NAMES[Number(iso.slice(5, 7)) - 1];
}

// Month name, with the year when it is not the current year.
function monthTitle(iso: string, today: string): string {
  return iso.slice(0, 4) === today.slice(0, 4) ? monthLabel(iso) : `${monthLabel(iso)} ${iso.slice(0, 4)}`;
}

function dayOf(iso: string): number {
  return Number(iso.slice(8, 10));
}

// Percent change from `prev` to `cur`, rounded. Null when there is nothing to compare against.
function changePct(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

// Monthly analysis. A headline for the chosen month, a chart, a ranked breakdown and the recent months.
export function AnalysisScreen({ onClose }: { onClose: () => void }) {
  const c = useColors();
  const { snap, settings } = useStore();
  const today = todayIso();
  const [data, setData] = useState<Data>('flow');
  const [chart, setChart] = useState<Chart>('line');
  const [selected, setSelected] = useState(0); // 0 = this month, 1 = last month, ...
  const [slice, setSlice] = useState<string | null>(null);

  const palette = useMemo(() => [c.accent, c.warning, c.negative, c.text2, c.text3], [c]);

  const changeData = (v: Data) => {
    setData(v);
    setSlice(null);
  };
  const changeMonth = (i: number) => {
    setSelected(i);
    setSlice(null);
  };

  // Oldest first, so the newest month sits on the right.
  const months = useMemo(
    () =>
      Array.from({ length: MONTHS }, (_, i) => {
        const from = monthStartBefore(today, MONTHS - 1 - i);
        const end = monthEndIso(from);
        // The current month only counts payments up to today.
        const to = end > today ? today : end;
        return { from, to, ...periodTotals(snap.transactions, from, to) };
      }),
    [snap.transactions, today],
  );
  const shown = months[MONTHS - 1 - selected];
  const isCurrent = selected === 0;
  const labels = months.map((m) => monthLabel(m.from));
  const monthOptions = months
    .map((m, i) => ({
      value: String(MONTHS - 1 - i),
      label: i === MONTHS - 1 ? `This month · ${monthLabel(m.from)}` : monthTitle(m.from, today),
    }))
    .reverse();

  // The month before the shown one. For the current month only the same days are compared,
  // so a half-finished month is not measured against a full one.
  const prev = useMemo(() => {
    const from = monthStartBefore(shown.from, 1);
    const end = monthEndIso(from);
    const to = isCurrent ? `${from.slice(0, 8)}${String(Math.min(dayOf(today), dayOf(end))).padStart(2, '0')}` : end;
    return { from, to, ...periodTotals(snap.transactions, from, to) };
  }, [shown.from, isCurrent, today, snap.transactions]);

  // Spending for the shown month (and the comparison window), by category and by account.
  // Friend-paid expenses never touched a wallet, so they are left out of the account view.
  const spendBy = useMemo(() => {
    const catIndex = new Map(snap.categories.map((k) => [k.id, k]));
    const accIndex = new Map(snap.accounts.map((a) => [a.id, a]));
    const cat = new Map<string, Row>();
    const acc = new Map<string, Row>();
    let count = 0;
    const bump = (map: Map<string, Row>, id: string, make: () => Omit<Row, 'minor' | 'count' | 'prevMinor'>, minor: number, inShown: boolean) => {
      const row = map.get(id) ?? { ...make(), minor: 0, count: 0, prevMinor: 0 };
      if (inShown) {
        row.minor += minor;
        row.count += 1;
      } else row.prevMinor += minor;
      map.set(id, row);
    };
    for (const t of snap.transactions) {
      if (t.type !== 'expense') continue;
      const inShown = t.occurredOn >= shown.from && t.occurredOn <= shown.to;
      const inPrev = t.occurredOn >= prev.from && t.occurredOn <= prev.to;
      if (!inShown && !inPrev) continue;
      if (inShown) count += 1;
      const catId = t.categoryId ?? '';
      bump(
        cat,
        catId,
        () => {
          const k = catIndex.get(catId);
          return { id: catId, label: k?.name ?? 'Uncategorised', icon: ((k?.icon as IconName) || 'tag') as IconName };
        },
        t.personalMinor,
        inShown,
      );
      if (!t.paidByFriendId) {
        bump(acc, t.accountId, () => ({ id: t.accountId, label: accIndex.get(t.accountId)?.name ?? 'Account', icon: 'credit-card' }), t.personalMinor, inShown);
      }
    }
    // Rows with nothing this month are dropped; their old spending still shows in the headline comparison.
    const rank = (m: Map<string, Row>) => [...m.values()].filter((r) => r.minor > 0).sort((a, b) => b.minor - a.minor);
    return { category: rank(cat), account: rank(acc), count };
  }, [snap, shown, prev]);

  const rows = data === 'account' ? spendBy.account : spendBy.category;
  const rowsTotal = rows.reduce((s, r) => s + r.minor, 0);
  const listed = data === 'flow' ? rows.slice(0, TOP_IN_FLOW) : rows;
  // Categories and accounts are always shown as a pie, and their rows highlight its slices.
  const usePie = data !== 'flow';

  // Pie: top five, the rest grouped as Other, so the slices stay readable.
  const pieSlices: Slice[] = useMemo(() => {
    const top = rows.slice(0, 5).map((r, i) => ({ label: r.label, value: r.minor, color: palette[i % palette.length] }));
    const rest = rows.slice(5).reduce((s, r) => s + r.minor, 0);
    return rest > 0 ? [...top, { label: 'Other', value: rest, color: c.chip }] : top;
  }, [rows, palette, c.chip]);

  const net = shown.incomeMinor - shown.spendingMinor;
  const days = isCurrent ? dayOf(today) : dayOf(shown.to);
  const dailyAvg = Math.round(shown.spendingMinor / Math.max(1, days));
  const diff = shown.spendingMinor - prev.spendingMinor;
  const pct = changePct(shown.spendingMinor, prev.spendingMinor);
  const prevName = monthTitle(prev.from, today);
  const monthMax = Math.max(1, ...months.map((m) => m.spendingMinor));
  const anyData = months.some((m) => m.incomeMinor > 0 || m.spendingMinor > 0);

  const pickers = (
    <>
      <View style={styles.pickers}>
        <Dropdown<Data> label="Data" value={data} options={DATA_OPTIONS} onChange={changeData} />
        <Dropdown<string> label="Month" value={String(selected)} options={monthOptions} onChange={(v) => changeMonth(Number(v))} />
      </View>
    </>
  );

  if (!anyData) {
    return (
      <Overlay title="Monthly analysis" onClose={onClose}>
        <ScrollView contentContainerStyle={{ paddingBottom: space.s6, paddingTop: space.s2 }}>
          <EmptyState title="Nothing to analyse yet" body="Add an expense or some income and your monthly breakdown will show up here." />
        </ScrollView>
      </Overlay>
    );
  }

  // Comparison line under the headline figure.
  let comparison: React.ReactNode;
  if (prev.spendingMinor === 0 && shown.spendingMinor === 0) {
    comparison = <Caption>No spending in this month or {prevName}.</Caption>;
  } else if (prev.spendingMinor === 0) {
    comparison = <Caption>Nothing spent in {prevName} to compare with.</Caption>;
  } else if (diff === 0) {
    comparison = <Caption>Same as {isCurrent ? `this point in ${prevName}` : prevName}.</Caption>;
  } else {
    const up = diff > 0;
    comparison = (
      <View style={styles.compare}>
        <View style={[styles.pill, { backgroundColor: up ? c.chip : c.accentTint }]}>
          <Feather name={up ? 'arrow-up-right' : 'arrow-down-right'} size={14} color={up ? c.negative : c.accent} />
          <Text style={[type.caption, { color: up ? c.negative : c.accent }]}>{Math.abs(pct ?? 0)}%</Text>
        </View>
        <Amount minor={Math.abs(diff)} currency={settings.currency} />
        <Caption>
          {up ? 'more' : 'less'} than {isCurrent ? `this point in ${prevName}` : prevName}
        </Caption>
      </View>
    );
  }

  // Line and pie switch, at the top right of the page. Only the income view has a line chart to switch from.
  const chartToggle =
    data === 'flow' ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={chart === 'line' ? 'Show pie chart' : 'Show line chart'}
        onPress={() => setChart(chart === 'line' ? 'pie' : 'line')}
        hitSlop={space.s1}
        style={[styles.toggle, { backgroundColor: c.surface }]}
      >
        <Feather name={chart === 'line' ? 'pie-chart' : 'trending-up'} size={18} color={c.text} />
      </Pressable>
    ) : null;

  return (
    <Overlay title="Monthly analysis" onClose={onClose} headerRight={chartToggle}>
      <ScrollView contentContainerStyle={styles.content}>
        {pickers}

        {/* Headline: what you spent in the chosen month, and how it compares. */}
        <View style={[styles.hero, { backgroundColor: c.surface }]}>
          <Caption>
            {isCurrent ? 'Spent this month' : `Spent in ${monthTitle(shown.from, today)}`}
            {spendBy.count > 0 ? ` · ${spendBy.count} ${spendBy.count === 1 ? 'expense' : 'expenses'}` : ''}
          </Caption>
          <Amount minor={shown.spendingMinor} currency={settings.currency} size="display" />
          {comparison}
          <View style={[styles.stats, { borderTopColor: c.divider }]}>
            <View style={styles.stat}>
              <Caption>Income</Caption>
              <Amount minor={shown.incomeMinor} currency={settings.currency} tone="pos" numberOfLines={1} />
            </View>
            <View style={styles.stat}>
              <Caption>Net</Caption>
              <Amount minor={net} currency={settings.currency} signed tone={net >= 0 ? 'pos' : 'neg'} numberOfLines={1} />
            </View>
            <View style={styles.stat}>
              <Caption>Per day</Caption>
              <Amount minor={dailyAvg} currency={settings.currency} numberOfLines={1} />
            </View>
          </View>
        </View>

        {/* Chart. Income vs spending shows a line or a pie, switched by the button top right. Categories and accounts show a pie. */}
        <View>
        <SectionLabel>{DATA_OPTIONS.find((o) => o.value === data)?.label ?? ''}</SectionLabel>
        <View style={styles.chartBox}>
          {data === 'flow' ? (
            <>
              {chart === 'line' ? (
                <LineChart
                  labels={labels}
                  series={[
                    { name: 'Income', color: c.accent, values: months.map((m) => m.incomeMinor) },
                    { name: 'Spending', color: c.negative, values: months.map((m) => m.spendingMinor) },
                  ]}
                />
              ) : null}
              {data === 'flow' && chart === 'pie' ? (
                shown.incomeMinor + shown.spendingMinor === 0 ? (
                  <EmptyState title="Nothing yet" body="No income or spending in this month." />
                ) : (
                  <PieChart
                    slices={[
                      { label: 'Income', value: shown.incomeMinor, color: c.accent },
                      { label: 'Spending', value: shown.spendingMinor, color: c.negative },
                    ]}
                  />
                )
              ) : null}
            </>
          ) : pieSlices.length > 0 ? (
            <PieChart slices={pieSlices} selected={slice} onSlicePress={(l) => setSlice((s) => (s === l ? null : l))} />
          ) : null}
        </View>
        </View>

        {/* Ranked breakdown with each row's share of the month's spending. */}
        <View>
        <View style={styles.sectionHead}>
          <SectionLabel style={{ paddingHorizontal: 0 }}>
            {data === 'flow' ? 'Top categories' : 'Breakdown'}
          </SectionLabel>
          {data === 'flow' && rows.length > TOP_IN_FLOW ? (
            <Pressable accessibilityRole="button" onPress={() => changeData('category')} hitSlop={space.s1}>
              <Text style={[type.caption, { color: c.accent }]}>See all {rows.length}</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.list}>
          {listed.length === 0 ? (
            <EmptyState
              title="No spending yet"
              body={`Nothing spent in ${isCurrent ? 'this month' : monthTitle(shown.from, today)}.`}
            />
          ) : null}
          {listed.map((r, i) => {
            const share = rowsTotal > 0 ? r.minor / rowsTotal : 0;
            const sliceLabel = i < 5 ? r.label : 'Other';
            const barColor = usePie ? (i < 5 ? palette[i % palette.length] : c.text3) : c.negative;
            const faded = usePie && slice !== null && slice !== sliceLabel;
            const rowPct = changePct(r.minor, r.prevMinor);
            return (
              <Pressable
                key={r.id || 'none'}
                disabled={!usePie}
                accessibilityRole={usePie ? 'button' : undefined}
                onPress={() => setSlice((s) => (s === sliceLabel ? null : sliceLabel))}
                style={[styles.rankRow, { opacity: faded ? 0.4 : 1 }]}
              >
                <IconBox icon={r.icon} />
                <View style={{ flex: 1, gap: space.half }}>
                  <View style={styles.rankHead}>
                    <Text style={[type.row, { color: c.text, flex: 1 }]} numberOfLines={1}>
                      {r.label}
                    </Text>
                    <View style={styles.noShrink}>
                      <Amount minor={r.minor} currency={settings.currency} numberOfLines={1} />
                    </View>
                  </View>
                  <View style={[styles.track, { backgroundColor: c.chip }]}>
                    <View style={{ width: `${Math.max(share * 100, 1)}%`, height: '100%', backgroundColor: barColor, borderRadius: radius.sm }} />
                  </View>
                  <View style={styles.rankHead}>
                    <Text style={[type.micro, { color: c.text2, flex: 1 }]} numberOfLines={1}>
                      {Math.round(share * 100)}% of spending · {r.count} {r.count === 1 ? 'expense' : 'expenses'}
                    </Text>
                    <Text style={[type.micro, { flexShrink: 0, color: rowPct === null ? c.text3 : rowPct > 0 ? c.negative : c.accent }]}>
                      {rowPct === null ? `New vs ${prevName}` : rowPct === 0 ? `Same as ${prevName}` : `${rowPct > 0 ? '+' : '−'}${Math.abs(rowPct)}% vs ${prevName}`}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
        </View>

        {/* Recent months at a glance. Tapping one picks it, same as the Month dropdown. */}
        <View>
        <SectionLabel>Last {MONTHS} months</SectionLabel>
        <View style={[styles.monthsCard, { backgroundColor: c.surface }]}>
          {[...months].reverse().map((m, i) => {
            const active = i === selected;
            const mNet = m.incomeMinor - m.spendingMinor;
            return (
              <Pressable
                key={m.from}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => changeMonth(i)}
                style={[styles.monthRow, active ? { backgroundColor: c.accentTint } : null, i > 0 ? { borderTopColor: c.divider, borderTopWidth: StyleSheet.hairlineWidth } : null]}
              >
                <View style={[styles.marker, { backgroundColor: active ? c.accent : 'transparent' }]} />
                <View style={{ flex: 1, gap: space.half }}>
                  <View style={styles.rankHead}>
                    <Text style={[type.row, { color: c.text, flex: 1 }]} numberOfLines={1}>{i === 0 ? 'This month' : monthTitle(m.from, today)}</Text>
                    <View style={styles.noShrink}>
                      <Amount minor={m.spendingMinor} currency={settings.currency} numberOfLines={1} />
                    </View>
                  </View>
                  <View style={[styles.track, { backgroundColor: c.chip, height: space.half }]}>
                    <View style={{ width: `${(m.spendingMinor / monthMax) * 100}%`, height: '100%', backgroundColor: c.negative, borderRadius: radius.sm }} />
                  </View>
                  <View style={styles.rankHead}>
                    <Text style={[type.micro, { color: c.text2, flex: 1 }]}>Net</Text>
                    <View style={styles.noShrink}>
                      <Amount minor={mNet} currency={settings.currency} signed tone={mNet >= 0 ? 'pos' : 'neg'} numberOfLines={1} />
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
        </View>
      </ScrollView>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: space.s2,
    paddingBottom: space.s6,
    gap: space.s3,
  },
  pickers: {
    gap: space.s1,
    paddingHorizontal: space.screen,
  },
  noShrink: {
    flexShrink: 0,
  },
  hero: {
    marginHorizontal: space.screen,
    padding: space.s2,
    borderRadius: radius.lg,
    gap: space.s1,
  },
  compare: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.s1,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.half,
    paddingHorizontal: space.s1,
    paddingVertical: space.half,
    borderRadius: radius.pill,
  },
  stats: {
    flexDirection: 'row',
    gap: space.s2,
    marginTop: space.s1,
    paddingTop: space.s2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  stat: {
    flex: 1,
    minWidth: 0,
    gap: space.half,
  },
  chartBox: {
    paddingHorizontal: space.screen,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.screen,
  },
  list: {
    paddingHorizontal: space.screen,
  },
  toggle: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    paddingVertical: space.s1,
  },
  rankHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.s1,
  },
  track: {
    height: space.s1,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  monthsCard: {
    marginHorizontal: space.screen,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    paddingVertical: space.s2,
    paddingHorizontal: space.s2,
  },
  marker: {
    position: 'absolute',
    left: space.s1,
    top: 0,
    bottom: 0,
    width: space.half,
    borderRadius: radius.sm,
  },
});
