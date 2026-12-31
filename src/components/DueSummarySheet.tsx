import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Sheet, SheetHeader } from './Sheet';
import { Text } from './Text';
import { Amount, ListRow, Segmented } from './ui';
import { longDate } from '../domain/dates';
import { billProgress } from '../domain/billPayments';
import { calendarMarks } from '../domain/planned';
import type { PlannedItem } from '../domain/types';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';

// Open bills show what is still to pay; closed ones keep their full amount.
function shownMinor(p: PlannedItem): number {
  return p.status === 'planned' ? billProgress(p).remainingMinor : p.amountMinor;
}

type Tab = 'upcoming' | 'overdue' | 'paid';

// The month's items by status. Uses calendarMarks, so the lists match the grid and the totals. Skipped items are not shown.
export function DueSummarySheet({
  visible,
  onClose,
  month,
  today,
  initialTab = 'upcoming',
  onEdit,
}: {
  visible: boolean;
  onClose: () => void;
  month: string;
  today: string;
  initialTab?: Tab;
  onEdit: (id: string) => void;
}) {
  const c = useColors();
  const { snap } = useStore();
  const [tab, setTab] = useState<Tab>(initialTab);
  useEffect(() => {
    if (visible) setTab(initialTab);
  }, [visible, initialTab]);
  const lists = useMemo(() => {
    const out: Record<Tab, { p: PlannedItem; on: string }[]> = { upcoming: [], overdue: [], paid: [] };
    const marks = calendarMarks(snap.planned, month, today);
    for (const iso of Object.keys(marks).sort()) {
      for (const p of marks[iso].upcoming) out.upcoming.push({ p, on: iso });
      for (const p of marks[iso].overdue) out.overdue.push({ p, on: iso });
      for (const p of marks[iso].posted) out.paid.push({ p, on: iso });
    }
    return out;
  }, [snap.planned, month, today]);
  const rows = lists[tab];

  return (
    <Sheet visible={visible} onClose={onClose} height="half">
      <SheetHeader title="This month" onClose={onClose} />
      <View style={{ paddingHorizontal: space.screen, marginBottom: space.s1 }}>
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'upcoming', label: `Upcoming ${lists.upcoming.length}` },
          { value: 'overdue', label: `Overdue ${lists.overdue.length}` },
          { value: 'paid', label: `Paid ${lists.paid.length}` },
        ]}
      />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: space.s6 }}>
        {rows.length === 0 ? (
          <Text style={[type.caption, { color: c.text2, padding: space.screen }]}>Nothing here.</Text>
        ) : (
          rows.map(({ p, on }, i) => {
            const sign = p.type === 'income' ? 1 : p.type === 'expense' ? -1 : 0;
            return (
              <ListRow
                key={`${p.id}-${on}`}
                first={i === 0}
                title={p.title || snap.categories.find((k) => k.id === p.categoryId)?.name || 'Upcoming item'}
                caption={longDate(on)}
                onPress={() => onEdit(p.id)}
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
      </ScrollView>
    </Sheet>
  );
}
