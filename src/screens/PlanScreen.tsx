import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Text } from '../components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ListRow } from '../components/ui';
import { navClearance, useScrollNav } from '../components/FloatingNav';
import { PlannedListBody, type Mode as PlannedMode } from './UpcomingScreen';
import { PlanCalendar } from '../components/PlanCalendar';
import { BillOccurrenceSheet } from '../components/BillOccurrenceSheet';
import { useColors } from '../theme/useColors';
import { useStore } from '../state/store';
import { space, type } from '../theme/tokens';

// One tab for upcoming and recurring items: the calendar, a link to budgets, the list, then the add action.
export function PlanScreen({
  onOpenBudgets,
  onPlannedMode,
  onOpenAddPayment,
  onScrollDirection,
}: {
  onOpenBudgets: () => void;
  onPlannedMode: (m: PlannedMode) => void;
  onOpenAddPayment?: (plannedId: string, remainingMinor: number) => void;
  onScrollDirection?: (dir: 'down' | 'up') => void;
}) {
  const c = useColors();
  const { scrollProps } = useScrollNav(onScrollDirection);
  const { settings } = useStore();
  const insets = useSafeAreaInsets();
  const [showAll, setShowAll] = useState(false);
  const [occId, setOccId] = useState<string | null>(null);

  return (
    <ScrollView {...scrollProps} contentContainerStyle={{ paddingTop: insets.top + space.s2, paddingBottom: navClearance(insets.bottom, settings.aiEnabled) }}>
      <View style={styles.header}>
        <Text style={[type.screenTitle, { color: c.text }]}>Plan</Text>
      </View>

      <PlanCalendar onEdit={(id) => setOccId(id)} />

      <View style={{ marginTop: space.s4 }}>
        <ListRow
          first
          title="Budgets"
          onPress={onOpenBudgets}
          end={<Feather name="chevron-right" size={18} color={c.text2} />}
        />
      </View>

      <View style={{ marginTop: space.s2 }}>
        <ListRow
          first
          title="See all upcoming"
          onPress={() => setShowAll((v) => !v)}
          end={<Feather name={showAll ? 'chevron-up' : 'chevron-down'} size={18} color={c.text2} />}
        />
        {showAll ? <PlannedListBody onEdit={(id) => onPlannedMode({ kind: 'edit', id })} /> : null}
      </View>
      <View style={styles.action}>
        <Button label="Add upcoming" wide icon="plus" onPress={() => onPlannedMode({ kind: 'edit' })} />
      </View>
      <BillOccurrenceSheet
        plannedId={occId}
        onClose={() => setOccId(null)}
        onRecordPayment={
          onOpenAddPayment
            ? (id, remaining) => {
                setOccId(null);
                onOpenAddPayment(id, remaining);
              }
            : undefined
        }
        onEdit={(id) => {
          setOccId(null);
          onPlannedMode({ kind: 'edit', id });
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: space.screen,
    height: 48,
    justifyContent: 'center',
    marginBottom: space.s2,
  },
  action: {
    paddingHorizontal: space.screen,
    paddingTop: space.s3,
  },
});
