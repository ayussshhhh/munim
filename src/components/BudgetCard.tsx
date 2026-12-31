import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { PressFeedback } from './Press';
import { Amount, Caption } from './ui';
import type { BudgetProgress } from '../domain/budgets';
import { longDate } from '../domain/dates';
import { formatMoney } from '../domain/money';
import type { CurrencyCode } from '../domain/types';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

// One budget's current period. Flat surface, lime only in the fill. Over the limit, the fill and caption turn red.
export function BudgetCard({
  name,
  progress,
  currency,
  compact = false,
  hideTitle = false,
  onPress,
}: {
  name: string;
  progress: BudgetProgress;
  currency: CurrencyCode;
  compact?: boolean;
  hideTitle?: boolean; // the page already shows the name
  onPress?: () => void;
}) {
  const c = useColors();
  const over = progress.overspent;
  const tone = over ? c.negative : c.accent;
  const days = progress.daysLeft;
  const showDaily = !over && days > 0;

  return (
    <PressFeedback
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={[styles.card, compact ? styles.cardCompact : null, { backgroundColor: c.surface }]}
    >
      {hideTitle ? null : (
        <Text style={[type.row, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
      )}
      {compact ? null : <Caption>{`${longDate(progress.start)} to ${longDate(progress.end)}`}</Caption>}
      <View style={[styles.bar, { backgroundColor: c.chip }]}>
        <View style={[styles.fill, { width: `${progress.spentFraction * 100}%`, backgroundColor: tone }]} />
        <View style={[styles.tick, { left: `${progress.todayFraction * 100}%`, backgroundColor: c.text2 }]} />
      </View>
      <View style={styles.remaining}>
        <Amount minor={Math.abs(progress.remainingMinor)} currency={currency} tone={over ? 'neg' : 'default'} />
        <Caption tone={over ? 'neg' : undefined}>{over ? 'overspent of' : 'remaining of'}</Caption>
        <Amount minor={progress.limitMinor} currency={currency} />
      </View>
      {showDaily ? (
        <Caption>{`You can spend ${formatMoney(progress.dailyAllowanceMinor, currency)}/day for ${days} more ${days === 1 ? 'day' : 'days'}`}</Caption>
      ) : null}
    </PressFeedback>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: space.screen,
    padding: space.s2,
    borderRadius: radius.xl,
    gap: space.s1,
  },
  cardCompact: {
    padding: space.s2,
  },
  remaining: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: space.s1 },
  // 8px bar. The today tick is taller than the bar so it reads against the fill.
  bar: {
    height: space.s1,
    borderRadius: radius.pill,
    marginVertical: space.s1,
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.pill,
  },
  tick: {
    position: 'absolute',
    top: -3,
    height: 12,
    width: 2,
    marginLeft: -1,
    borderRadius: 1,
  },
});
