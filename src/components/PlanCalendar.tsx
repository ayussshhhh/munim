import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Amount, IconButton, ListRow, SectionLabel } from './ui';
import { longDate, todayIso } from '../domain/dates';
import { billProgress } from '../domain/billPayments';
import { calendarMarks, monthStatusTotals, type DayMarks } from '../domain/planned';
import { DueSummarySheet } from './DueSummarySheet';
import { Icon } from './Icon';
import Svg, { Circle } from 'react-native-svg';
import type { Category, PlannedItem } from '../domain/types';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const pad = (n: number) => String(n).padStart(2, '0');

// Month grid, Monday first. A day with items shows its first item's category icon and status dots (upcoming neutral, overdue negative, paid accent). Projected repeats are faint.
export function PlanCalendar({ onEdit }: { onEdit: (id: string) => void }) {
  const c = useColors();
  const { snap } = useStore();
  const today = todayIso();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryTab, setSummaryTab] = useState<'upcoming' | 'overdue' | 'paid'>('upcoming');
  const [y, m] = month.split('-').map(Number);
  const marks = useMemo(() => calendarMarks(snap.planned, month, today), [snap.planned, month, today]);

  const totals = useMemo(() => monthStatusTotals(snap.planned, month, today), [snap.planned, month, today]);
  const openSummary = (t: 'upcoming' | 'overdue' | 'paid') => {
    setSummaryTab(t);
    setSummaryOpen(true);
  };

  const shift = (by: number) => {
    const d = new Date(y, m - 1 + by, 1);
    setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // blank cells before the 1st, Monday start
  const count = new Date(y, m, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const day = marks[selected];
  const rows: { p: PlannedItem; label: string }[] = day
    ? [
        ...day.overdue.map((p) => ({ p, label: 'Overdue' })),
        ...day.upcoming.map((p) => ({ p, label: selected === today ? 'Due today' : 'Upcoming' })),
        ...day.posted.map((p) => ({ p, label: 'Posted' })),
        ...day.ghost.map((p) => ({ p, label: 'Projected' })),
      ]
    : [];

  return (
    <View>
      <MonthHeader
        title={`${MONTHS[m - 1]} ${y}`}
        cleared={totals.cleared}
        total={totals.total}
        showToday={month !== today.slice(0, 7)}
        onPrev={() => shift(-1)}
        onNext={() => shift(1)}
        onToday={() => {
          setMonth(today.slice(0, 7));
          setSelected(today);
        }}
      />
      <View style={styles.totals}>
        <TotalChip dot={c.text2} label="Upcoming" n={totals.upcoming} onPress={() => openSummary('upcoming')} />
        <TotalChip dot={c.negative} label="Overdue" n={totals.overdue} onPress={() => openSummary('overdue')} />
        <TotalChip dot={c.accent} label="Paid" n={totals.paid} onPress={() => openSummary('paid')} />
      </View>
      {totals.partlyPaid > 0 ? (
        <Text style={[type.caption, { color: c.text2, paddingHorizontal: space.screen, marginBottom: space.s1 }]}>Partly paid: {totals.partlyPaid}</Text>
      ) : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <WeekdayRow />
        {weeks.map((week, wi) => (
          <View key={wi} style={styles.week}>
            {week.map((d, i) => {
              if (d === null) return <View key={`b${wi}-${i}`} style={styles.tile} />;
              const iso = `${month}-${pad(d)}`;
              return (
                <DayTile
                  key={iso}
                  iso={iso}
                  day={d}
                  mark={marks[iso]}
                  categories={snap.categories}
                  selected={iso === selected}
                  isToday={iso === today}
                  onPress={() => setSelected(iso)}
                />
              );
            })}
          </View>
        ))}
      </View>
      <DayList selected={selected} rows={rows} onEdit={onEdit} />
      <DueSummarySheet visible={summaryOpen} onClose={() => setSummaryOpen(false)} month={month} today={today} initialTab={summaryTab} onEdit={(id) => {
          setSummaryOpen(false);
          onEdit(id);
        }}
      />
    </View>
  );
}

function MonthHeader({
  title,
  showToday,
  cleared,
  total,
  onPrev,
  onNext,
  onToday,
}: {
  title: string;
  showToday: boolean;
  cleared: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}) {
  const c = useColors();
  return (
    <View style={styles.head}>
      <Text style={[type.row, { color: c.text, fontWeight: '700', flex: 1 }]} numberOfLines={1}>
        {title}
      </Text>
      <ClearedRing cleared={cleared} total={total} />
      {showToday ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Go to today" onPress={onToday} hitSlop={space.s1}>
          <Text style={[type.label, { color: c.accent, fontWeight: '500' }]}>Today</Text>
        </Pressable>
      ) : null}
      <IconButton icon="chevron-left" label="Previous month" onPress={onPrev} />
      <IconButton icon="chevron-right" label="Next month" onPress={onNext} />
    </View>
  );
}

function WeekdayRow() {
  const c = useColors();
  return (
    <View style={styles.week}>
      {WEEKDAYS.map((w, i) => (
        <View key={i} style={styles.weekday}>
          <Text style={[type.caption, { color: c.text2 }]}>{w}</Text>
        </View>
      ))}
    </View>
  );
}

function DayTile({
  iso,
  mark,
  categories,
  selected,
  isToday,
  onPress,
}: {
  iso: string;
  mark: DayMarks | undefined;
  categories: Category[];
  selected: boolean;
  isToday: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const day = Number(iso.slice(8, 10));
  const real = mark ? [...mark.overdue, ...mark.upcoming, ...mark.posted] : [];
  const all = mark ? [...real, ...mark.ghost] : [];
  const first = all[0];
  const iconName = first ? (categories.find((k) => k.id === first.categoryId)?.icon ?? (first.type === 'income' ? 'arrow-down-left' : 'arrow-up-right')) : null;
  const faint = !!mark && real.length === 0;
  const fg = selected ? c.accentOn : isToday ? c.accent : c.text;
  const dots: string[] = [];
  if (mark?.overdue.length) dots.push(c.negative);
  if (mark?.upcoming.length) dots.push(c.text2);
  if (mark?.posted.length) dots.push(c.accent);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${longDate(iso)}${all.length ? `, ${all.length} item${all.length === 1 ? '' : 's'}` : ''}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.tile,
        selected && { backgroundColor: c.accent },
        !selected && isToday && { borderWidth: 1, borderColor: c.accent },
      ]}
    >
      {iconName ? (
        <View style={[styles.iconTile, { backgroundColor: selected ? 'transparent' : c.chip, opacity: faint ? 0.6 : 1 }]}>
          <Icon name={iconName as never} size={14} color={fg} />
          {all.length > 1 ? (
            <View style={[styles.badge, { backgroundColor: c.accent }]}>
              <Text style={[type.caption, { color: c.accentOn }]}>+{all.length - 1}</Text>
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={[type.label, { color: fg }]}>{day}</Text>
      )}
      <View style={styles.dots}>
        {dots.map((d, i) => (
          <View key={i} style={[styles.dot, { backgroundColor: selected ? c.accentOn : d }]} />
        ))}
      </View>
    </Pressable>
  );
}

// Open bills show what is still to pay; closed ones keep their full amount.
function shownMinor(p: PlannedItem): number {
  return p.status === 'planned' ? billProgress(p).remainingMinor : p.amountMinor;
}

function TotalChip({ dot, label, n, onPress }: { dot: string; label: string; n: number; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${n}`} onPress={onPress} style={[styles.totalChip, { backgroundColor: c.surface }]}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={[type.label, { color: c.text, fontWeight: '700' }]}>{n}</Text>
      <Text style={[type.caption, { color: c.text2 }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function ClearedRing({ cleared, total }: { cleared: number; total: number }) {
  const c = useColors();
  const R = 9;
  const len = 2 * Math.PI * R;
  const frac = total > 0 ? cleared / total : 0;
  return (
    <View style={styles.ring} accessible accessibilityLabel={`Cleared ${cleared} of ${total}`}>
      <Svg width={24} height={24} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={R} stroke={c.chip} strokeWidth={3} fill="none" />
        <Circle
          cx={12}
          cy={12}
          r={R}
          stroke={c.accent}
          strokeWidth={3}
          fill="none"
          strokeDasharray={`${len * frac} ${len}`}
          strokeLinecap="round"
          transform="rotate(-90 12 12)"
        />
      </Svg>
      <Text style={[type.caption, { color: c.text2 }]}>
        Cleared {cleared} / {total}
      </Text>
    </View>
  );
}

function DayList({
  selected,
  rows,
  onEdit,
}: {
  selected: string;
  rows: { p: PlannedItem; label: string }[];
  onEdit: (id: string) => void;
}) {
  const c = useColors();
  const { snap } = useStore();
  return (
    <View>
      <SectionLabel style={{ marginTop: space.s4 }}>{longDate(selected)}</SectionLabel>
      {rows.length === 0 ? (
        <View style={{ paddingHorizontal: space.screen }}>
          <Text style={[type.caption, { color: c.text2 }]}>Nothing on this day.</Text>
        </View>
      ) : (
        rows.map(({ p, label }, i) => {
          const sign = p.type === 'income' ? 1 : p.type === 'expense' ? -1 : 0;
          return (
            <ListRow
              key={`${p.id}-${label}`}
              first={i === 0}
              title={p.title || snap.categories.find((k) => k.id === p.categoryId)?.name || 'Upcoming item'}
              caption={label}
              captionTone={label === 'Overdue' ? 'warning' : undefined}
              onPress={label === 'Projected' ? undefined : () => onEdit(p.id)}
              end={
                <Amount
                  minor={sign === 0 ? shownMinor(p) : sign * shownMinor(p)}
                  currency={p.currency}
                  signed={sign !== 0}
                  tone={sign > 0 ? 'pos' : 'default'}
                />
              }
            />
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s1, paddingHorizontal: space.screen, marginBottom: space.s1 },
  card: { marginHorizontal: space.screen, borderRadius: radius.xl, padding: space.s2, gap: space.s1 },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  weekday: { width: 40, height: 24, alignItems: 'center', justifyContent: 'center' },
  tile: { width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  dot: { width: space.half, height: space.half, borderRadius: space.half },
  dots: { flexDirection: 'row', gap: space.half, height: space.half },
  iconTile: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -space.s1, right: -space.s1, borderRadius: space.s1, paddingHorizontal: space.half, minWidth: 16, alignItems: 'center' },
  totals: { flexDirection: 'row', gap: space.s1, paddingHorizontal: space.screen, marginBottom: space.s1 },
  totalChip: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s1, borderRadius: radius.sm, paddingHorizontal: space.s1, paddingVertical: space.s1 },
  ring: { flexDirection: 'row', alignItems: 'center', gap: space.s1, marginRight: space.s1 },
});
