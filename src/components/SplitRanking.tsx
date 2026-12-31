import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Amount, Caption, SectionLabel } from './ui';
import type { CurrencyCode, Friend } from '../domain/types';
import { useColors } from '../theme/useColors';
import { radius, space, touch, type } from '../theme/tokens';

const TOP = 5; // rows shown per group; the rest are counted

// Ranks people by what they owe you, and what you owe them. Bars share one scale so lengths compare.
export function SplitRanking({
  balances,
  friends,
  currency,
  owedToYou,
  youOwe,
}: {
  balances: Map<string, number>;
  friends: Friend[];
  currency: CurrencyCode;
  owedToYou: number;
  youOwe: number;
}) {
  const c = useColors();
  const nameOf = useMemo(() => new Map(friends.map((f) => [f.id, f.name])), [friends]);

  const { owed, theyAreOwed, owe, youOweList } = useMemo(() => {
    const entries = [...balances.entries()].filter(([, v]) => v !== 0);
    const byName = (a: [string, number], b: [string, number]) =>
      Math.abs(b[1]) - Math.abs(a[1]) || (nameOf.get(a[0]) ?? '').localeCompare(nameOf.get(b[0]) ?? '');
    const pos = entries.filter(([, v]) => v > 0).sort(byName);
    const neg = entries.filter(([, v]) => v < 0).sort(byName);
    return { owed: pos.slice(0, TOP), theyAreOwed: pos.length, owe: neg.slice(0, TOP), youOweList: neg.length };
  }, [balances, nameOf]);

  const maxAbs = Math.max(1, ...[...balances.values()].map((v) => Math.abs(v)));
  const nothing = theyAreOwed === 0 && youOweList === 0;

  const row = (id: string, v: number) => {
    const name = nameOf.get(id) ?? 'Friend';
    const pct = Math.max((Math.abs(v) / maxAbs) * 100, 2);
    const label = v > 0 ? `${name} owes you` : `You owe ${name}`;
    return (
      <View key={id} style={styles.row} accessibilityLabel={label}>
        <View style={styles.rowHead}>
          <Text style={[type.row, { color: c.text, flex: 1 }]} numberOfLines={1}>
            {name}
          </Text>
          <Amount minor={Math.abs(v)} currency={currency} tone={v > 0 ? 'pos' : 'neg'} />
        </View>
        <View style={[styles.track, { backgroundColor: c.chip }]}>
          <View style={{ width: `${pct}%`, height: '100%', borderRadius: radius.sm, backgroundColor: v > 0 ? c.accent : c.negative }} />
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.card, { backgroundColor: c.surface }]} accessibilityLabel={`Splits ranking, ${theyAreOwed + youOweList} people`}>
      <View style={styles.totals}>
        <View style={{ flex: 1 }}>
          <Caption>Owed to you</Caption>
          <Amount minor={owedToYou} currency={currency} size="title" tone="pos" />
        </View>
        <View style={{ flex: 1 }}>
          <Caption>You owe</Caption>
          <Amount minor={youOwe} currency={currency} size="title" tone={youOwe > 0 ? 'neg' : 'default'} />
        </View>
      </View>

      {nothing ? (
        <Caption>All settled up. Nobody owes anyone.</Caption>
      ) : (
        <>
          {owed.length > 0 ? (
            <View style={styles.group}>
              <SectionLabel style={styles.label}>Owed to you</SectionLabel>
              {owed.map(([id, v]) => row(id, v))}
              {theyAreOwed > TOP ? <Caption>{`+${theyAreOwed - TOP} more`}</Caption> : null}
            </View>
          ) : null}
          {youOweList > 0 ? (
            <View style={styles.group}>
              <SectionLabel style={styles.label}>You owe</SectionLabel>
              {owe.map(([id, v]) => row(id, v))}
              {youOweList > TOP ? <Caption>{`+${youOweList - TOP} more`}</Caption> : null}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: space.screen,
    padding: space.s2,
    borderRadius: radius.xl,
    gap: space.s2,
  },
  totals: {
    flexDirection: 'row',
    gap: space.s2,
  },
  group: {
    gap: space.s1,
  },
  label: {
    paddingHorizontal: 0,
    marginBottom: 0,
  },
  row: {
    minHeight: touch,
    justifyContent: 'center',
    gap: space.s1,
  },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
  },
  track: {
    height: space.s1,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
});
