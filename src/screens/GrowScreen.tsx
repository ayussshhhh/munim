import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Amount, Button, Caption, Chip, Dropdown, Field, ListRow, Overlay, SectionLabel, Segmented } from '../components/ui';
import { LineChart, PieChart, type Slice } from '../components/Charts';
import { navClearance } from '../components/FloatingNav';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';

import { radius, space, type } from '../theme/tokens';
import {
  SAMPLE_HOLDINGS,
  sampleDayChange,
  sampleTotal,
  shareBy,
  type AssetType,
  type SampleHolding,
} from '../data/sampleInvestments';

type Tab = 'analysis' | 'holdings';
type Data = 'heatmap' | 'sector' | 'cap' | 'asset';
type Sort = 'value' | 'change' | 'name';

const DATA_OPTIONS: { value: Data; label: string }[] = [
  { value: 'heatmap', label: 'Heatmap (today)' },
  { value: 'sector', label: 'Sector' },
  { value: 'cap', label: 'Market cap' },
  { value: 'asset', label: 'Asset type' },
];
const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: 'value', label: 'Value, high to low' },
  { value: 'change', label: "Today's change" },
  { value: 'name', label: 'Name, A to Z' },
];
const ASSET_TYPES: AssetType[] = ['Equity', 'Mutual fund', 'ETF'];
const HEAT_H = 280;

// Splits a box into rectangles whose areas follow the weights. Used for the treemap heatmap.
function treemap<T extends { key: string; weight: number }>(
  items: T[],
  x: number,
  y: number,
  w: number,
  h: number,
): { item: T; x: number; y: number; w: number; h: number }[] {
  if (items.length === 0) return [];
  if (items.length === 1) return [{ item: items[0], x, y, w, h }];
  const total = items.reduce((s, i) => s + i.weight, 0);
  // Take the largest items first until they make up about half the weight.
  let acc = 0;
  let cut = 0;
  while (cut < items.length - 1 && acc < total / 2) {
    acc += items[cut].weight;
    cut++;
  }
  const frac = total ? acc / total : 0.5;
  const first = items.slice(0, cut);
  const rest = items.slice(cut);
  if (w >= h) {
    const fw = w * frac;
    return [...treemap(first, x, y, fw, h), ...treemap(rest, x + fw, y, w - fw, h)];
  }
  const fh = h * frac;
  return [...treemap(first, x, y, w, fh), ...treemap(rest, x, y + fh, w, h - fh)];
}

// Grow: an analysis view with a heatmap and pie breakdowns, and a holdings list. Sample data until real investments are added.
export function GrowScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { settings } = useStore();
  const [tab, setTab] = useState<Tab>('analysis');
  const [showSample, setShowSample] = useState(false);
  const [data, setData] = useState<Data>('heatmap');
  const [picked, setPicked] = useState<string | null>(null); // the pie share whose holdings are listed
  const [historyOpen, setHistoryOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [assetFilter, setAssetFilter] = useState<AssetType | null>(null);
  const [sectorFilter, setSectorFilter] = useState<string>('All');
  const [sort, setSort] = useState<Sort>('value');

  const holdings = SAMPLE_HOLDINGS;
  const total = sampleTotal(holdings);
  const dayPct = sampleDayChange(holdings);
  const palette = [c.accent, c.warning, c.negative, c.text2, c.text3, c.accentTint];

  const keyOf = (h: SampleHolding): string => (data === 'sector' ? h.sector : data === 'cap' ? h.cap : h.assetType);

  const breakdown = useMemo(() => {
    if (data === 'sector') return shareBy(holdings, (h) => h.sector);
    if (data === 'cap') return shareBy(holdings, (h) => h.cap);
    return shareBy(holdings, (h) => h.assetType);
  }, [data, holdings]);

  const pieSlices: Slice[] = breakdown.map((b, i) => ({ label: b.key, value: b.minor, color: palette[i % palette.length] }));
  const pickedHoldings = picked ? holdings.filter((h) => keyOf(h) === picked) : [];

  const heatRects = useMemo(() => {
    const items = holdings.map((h) => ({ key: h.ticker, weight: h.valueMinor, h }));
    return treemap(items, 0, 0, 1000, 1000); // laid out in a unit box, scaled at render time
  }, [holdings]);

  // Sample value history for the last 30 days. It is generated, not real, and is labelled as sample.
  const history = useMemo(() => {
    const values: number[] = [];
    for (let i = 0; i < 30; i++) values.push(total * (1 + 0.04 * Math.sin(i / 4) + 0.0015 * i) / 1.06);
    return values;
  }, [total]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = holdings.filter(
      (h) =>
        (!assetFilter || h.assetType === assetFilter) &&
        (sectorFilter === 'All' || h.sector === sectorFilter) &&
        (!q || h.name.toLowerCase().includes(q) || h.ticker.toLowerCase().includes(q)),
    );
    const sorted = [...rows];
    if (sort === 'value') sorted.sort((a, b) => b.valueMinor - a.valueMinor);
    if (sort === 'change') sorted.sort((a, b) => b.dayChangePct - a.dayChangePct);
    if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
  }, [holdings, query, assetFilter, sectorFilter, sort]);

  const sectorOptions = [{ value: 'All', label: 'All sectors' }, ...[...new Set(holdings.map((h) => h.sector))].map((s) => ({ value: s, label: s }))];

  const pct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`;

  // Changing the view clears the picked share, since it belongs to the old breakdown.
  const changeData = (v: Data) => {
    setData(v);
    setPicked(null);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.s2, paddingBottom: navClearance(insets.bottom) }}>
        <View style={styles.header}>
          <Text style={[type.screenTitle, { color: c.text }]}>Grow</Text>
        </View>

        <View style={{ paddingHorizontal: space.screen }}>
          <Segmented<Tab>
            options={[
              { value: 'analysis', label: 'Analysis' },
              { value: 'holdings', label: 'Holdings' },
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>

        {showSample ? (
          <View style={styles.sampleBar}>
            <Caption>Sample data. Not your money.</Caption>
            <Button label="Hide" variant="ghost" onPress={() => setShowSample(false)} />
          </View>
        ) : null}

        {tab === 'analysis' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Portfolio value over 30 days"
            onPress={() => setHistoryOpen(true)}
            style={[styles.card, { backgroundColor: c.surface }]}
          >
            <SectionLabel style={{ paddingHorizontal: 0, marginBottom: space.half }}>Portfolio</SectionLabel>
            <Amount minor={total} currency={settings.currency} size="figure" />
            <Text style={[type.caption, { color: dayPct >= 0 ? c.accent : c.negative, marginTop: space.s1 }]}>
              {`${pct(dayPct)} today · tap for 30 days`}
            </Text>
          </Pressable>
        ) : null}

        {tab === 'analysis' ? (
          <View>
            <View style={styles.pickers}>
              <View style={{ flex: 1 }}>
                <Dropdown<Data> label="View" value={data} options={DATA_OPTIONS} onChange={changeData} />
              </View>
            </View>

            {data === 'heatmap' ? (
              <View style={{ paddingHorizontal: space.screen, marginTop: space.s2 }}>
                <View style={[styles.heat, { height: HEAT_H, backgroundColor: c.surface }]}>
                  {heatRects.map((r) => {
                    const h = r.item.h;
                    const positive = h.dayChangePct >= 0;
                    const strength = Math.min(0.9, 0.2 + Math.abs(h.dayChangePct) / 5);
                    const left = (r.x / 1000) * 100;
                    const top = (r.y / 1000) * 100;
                    const width = (r.w / 1000) * 100;
                    const height = (r.h / 1000) * 100;
                    return (
                      <View
                        key={h.ticker}
                        accessibilityLabel={`${h.name} ${pct(h.dayChangePct)} today`}
                        style={[
                          styles.tile,
                          { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` },
                        ]}
                      >
                        <View style={[StyleSheet.absoluteFill, { backgroundColor: positive ? c.accent : c.negative, opacity: strength, borderRadius: radius.sm }]} />
                        <View style={styles.tileText}>
                          <Text style={[type.caption, { color: c.text, fontWeight: '600' }]} numberOfLines={1}>
                            {h.ticker}
                          </Text>
                          {width > 18 && height > 14 ? (
                            <Text style={[type.micro, { color: c.text }]} numberOfLines={1}>
                              {pct(h.dayChangePct)}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </View>
                <Caption>Box size shows value. Colour shows today's change, green up and red down.</Caption>
              </View>
            ) : (
              <View style={{ paddingHorizontal: space.screen, marginTop: space.s2, gap: space.s2 }}>
                <PieChart slices={pieSlices} selected={picked} onSlicePress={(label) => setPicked(picked === label ? null : label)} />
                {picked ? (
                  <View>
                    <SectionLabel style={{ paddingHorizontal: 0 }}>{`Holdings in ${picked}`}</SectionLabel>
                    {pickedHoldings.map((h, i) => (
                      <ListRow
                        key={h.ticker}
                        first={i === 0}
                        title={h.name}
                        caption={`${h.ticker} · ${h.assetType} · ${h.sector}`}
                        end={
                          <View style={{ alignItems: 'flex-end' }}>
                            <Amount minor={h.valueMinor} currency={settings.currency} />
                            <Text style={[type.caption, { color: h.dayChangePct >= 0 ? c.accent : c.negative }]}>{pct(h.dayChangePct)}</Text>
                          </View>
                        }
                      />
                    ))}
                  </View>
                ) : (
                  <Caption>Tap a share of the pie to see the holdings behind it.</Caption>
                )}
              </View>
            )}
          </View>
        ) : (
          <View>
            <View style={{ paddingHorizontal: space.screen, marginTop: space.s2, gap: space.s2 }}>
              <Field placeholder="Search by name or ticker" accessibilityLabel="Search holdings" value={query} onChangeText={setQuery} />
              <View style={styles.chipRow}>
                <Chip label="All" selected={assetFilter === null} onPress={() => setAssetFilter(null)} />
                {ASSET_TYPES.map((t) => (
                  <Chip key={t} label={t} selected={assetFilter === t} onPress={() => setAssetFilter(t)} />
                ))}
              </View>
              <View style={styles.pickers}>
                <View style={{ flex: 1 }}>
                  <Dropdown<string> label="Sector" value={sectorFilter} options={sectorOptions} onChange={setSectorFilter} />
                </View>
                <View style={{ flex: 1 }}>
                  <Dropdown<Sort> label="Sort" value={sort} options={SORT_OPTIONS} onChange={setSort} />
                </View>
              </View>
            </View>
            <View style={{ marginTop: space.s2 }}>
              {visible.length === 0 ? (
                <View style={{ paddingHorizontal: space.screen, paddingTop: space.s2 }}>
                  <Caption>No holdings match these filters.</Caption>
                </View>
              ) : null}
              {visible.map((h: SampleHolding, i) => (
                <ListRow
                  key={h.ticker}
                  first={i === 0}
                  title={h.name}
                  caption={`${h.ticker} · ${h.assetType} · ${h.sector}`}
                  end={
                    <View style={{ alignItems: 'flex-end' }}>
                      <Amount minor={h.valueMinor} currency={settings.currency} />
                      <Text style={[type.caption, { color: h.dayChangePct >= 0 ? c.accent : c.negative }]}>{pct(h.dayChangePct)}</Text>
                    </View>
                  }
                />
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {historyOpen ? (
        <Overlay title="Portfolio value" onClose={() => setHistoryOpen(false)}>
          <ScrollView contentContainerStyle={{ paddingHorizontal: space.screen, paddingTop: space.s2, paddingBottom: space.s6, gap: space.s2 }}>
            <Amount minor={total} currency={settings.currency} size="figure" />
            <Caption>Sample data over the last 30 days.</Caption>
            <LineChart labels={['30 days ago', 'Today']} series={[{ name: 'Value', color: c.accent, values: history }]} height={240} />
          </ScrollView>
        </Overlay>
      ) : null}

      {!showSample ? (
        <View style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]} pointerEvents="box-none">
          <View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} pointerEvents="none" />
          <View style={[styles.prompt, { backgroundColor: c.surfaceRaised, bottom: navClearance(insets.bottom) }]}>
            <Text style={[type.title, { color: c.text }]}>See where your investments stand</Text>
            <Text style={[type.body, { color: c.text2, marginTop: space.s1 }]}>
              Add your investments to see the heatmap, breakdowns and holdings. Until then, preview with sample data.
            </Text>
            <View style={{ gap: space.s1, marginTop: space.s3 }}>
              <Button label="Show sample data" wide onPress={() => setShowSample(true)} />
              <Button label="Add investment (coming soon)" variant="secondary" wide disabled onPress={() => undefined} />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: space.screen,
    height: 48,
    justifyContent: 'center',
    marginBottom: space.s2,
  },
  sampleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.screen,
    marginTop: space.s2,
  },
  card: {
    marginHorizontal: space.screen,
    marginTop: space.s2,
    padding: space.s3,
    borderRadius: radius.xl,
  },
  pickers: {
    flexDirection: 'row',
    gap: space.s1,
    paddingHorizontal: space.screen,
    marginTop: space.s2,
  },
  heat: {
    width: '100%',
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  tile: {
    position: 'absolute',
    padding: space.half,
  },
  tileText: {
    flex: 1,
    padding: space.half,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s1,
  },
  prompt: {
    position: 'absolute',
    left: space.s2,
    right: space.s2,
    padding: space.s3,
    borderRadius: radius.xl,
  },
});
