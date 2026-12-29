import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Amount, Button, Caption, Chip, EmptyState, Field, IconBox, ListRow, Segmented, type IconName } from '../components/ui';
import { accountBalances } from '../domain/ledger';
import { dayLabel, todayIso } from '../domain/dates';
import { byId, viewOf } from '../domain/lookup';
import type { TransactionType } from '../domain/types';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';
import { navClearance } from '../components/FloatingNav';

type Panel = 'accounts' | 'payments';
type Filter = 'all' | TransactionType;

export function TransactionsScreen({ onOpenTx, onAdd }: { onOpenTx: (id: string) => void; onAdd: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { snap } = useStore();
  const [panel, setPanel] = useState<Panel>('payments');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const today = todayIso();

  const maps = useMemo(
    () => ({
      categories: byId(snap.categories),
      accounts: byId(snap.accounts),
      friends: byId(snap.friends),
      splitByTx: new Map(snap.splits.map((s) => [s.transactionId, s])),
    }),
    [snap],
  );
  const balances = useMemo(
    () => accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments),
    [snap],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snap.transactions.filter((tx) => {
      if (filter !== 'all' && tx.type !== filter) return false;
      if (!q) return true;
      const v = viewOf(tx, maps);
      return [tx.title, v.category?.name, v.account?.name, v.friend?.name]
        .some((s) => (s ?? '').toLowerCase().includes(q));
    });
  }, [snap, query, filter, maps]);

  // Group by day, newest first. Transactions arrive sorted newest first from the repository.
  const groups = useMemo(() => {
    const out: { date: string; items: typeof filtered }[] = [];
    for (const tx of filtered) {
      const last = out[out.length - 1];
      if (last && last.date === tx.occurredOn) last.items.push(tx);
      else out.push({ date: tx.occurredOn, items: [tx] });
    }
    return out;
  }, [filtered]);

  return (
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.s2, paddingBottom: navClearance(insets.bottom) }}>
      <View style={styles.header}>
        <Text style={[type.screenTitle, { color: c.text }]}>Transactions</Text>
      </View>
      <View style={{ paddingHorizontal: space.screen }}>
        <Segmented<Panel>
          options={[
            { value: 'accounts', label: 'Accounts' },
            { value: 'payments', label: 'Payments' },
          ]}
          value={panel}
          onChange={setPanel}
        />
      </View>

      {panel === 'accounts' ? (
        <View style={{ marginTop: space.s2 }}>
          {snap.accounts.length === 0 ? (
            <EmptyState title="No accounts yet" body="Add one from Home to get started." />
          ) : null}
          {snap.accounts.map((a, i) => (
            <ListRow
              key={a.id}
              first={i === 0}
              title={a.name}
              caption={`${a.currency}${a.isPrimary ? ' · Primary' : ''}`}
              end={<Amount minor={balances.get(a.id) ?? 0} currency={a.currency} />}
            />
          ))}
        </View>
      ) : (
        <View>
          <View style={{ paddingHorizontal: space.screen, marginTop: space.s2 }}>
            <Field
              placeholder="Search payments"
              accessibilityLabel="Search payments"
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
              returnKeyType="search"
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.screen, gap: space.s1, marginTop: space.s2 }}
          >
            {(
              [
                ['all', 'All'],
                ['income', 'Income'],
                ['expense', 'Expense'],
                ['transfer', 'Transfers'],
              ] as [Filter, string][]
            ).map(([f, label]) => (
              <Chip key={f} label={label} selected={filter === f} onPress={() => setFilter(f)} />
            ))}
          </ScrollView>

          <View style={[styles.countRow]}>
            <Caption>{filtered.length} {filtered.length === 1 ? 'payment' : 'payments'}</Caption>
          </View>

          {filtered.length === 0 ? (
            <View style={styles.empty}>
              <Text style={[type.title, { color: c.text, textAlign: 'center' }]}>
                {snap.transactions.length === 0 ? 'No payments yet' : 'No payments match'}
              </Text>
              <Text style={[type.body, { color: c.text2, textAlign: 'center', marginVertical: space.s2 }]}>
                {snap.transactions.length === 0
                  ? 'Record your first income or expense to see it here.'
                  : 'Try another word, or clear the filter.'}
              </Text>
              <Button label="Add payment" onPress={onAdd} />
            </View>
          ) : (
            groups.map((g) => (
              <View key={g.date}>
                <Text style={[type.caption, styles.dayHead, { color: c.text2 }]}>{dayLabel(g.date, today)}</Text>
                {g.items.map((tx, i) => {
                  const v = viewOf(tx, maps);
                  const sign = tx.type === 'income' ? 1 : tx.type === 'expense' ? -1 : 0;
                  const caption = [v.category?.name, v.account?.name].filter(Boolean).join(' · ');
                  return (
                    <ListRow
                      key={tx.id}
                      first={i === 0}
                      onPress={() => onOpenTx(tx.id)}
                      leading={<IconBox icon={(v.category?.icon as IconName) || 'circle'} />}
                      title={tx.title || v.category?.name || (tx.type === 'transfer' ? 'Transfer' : 'Payment')}
                      caption={v.friend ? `Split with ${v.friend.name}` : caption}
                      end={
                        <Amount
                          minor={sign * tx.amountMinor}
                          currency={tx.currency}
                          signed
                          tone={sign > 0 ? 'pos' : 'default'}
                        />
                      }
                    />
                  );
                })}
              </View>
            ))
          )}
        </View>
      )}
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
  countRow: {
    paddingHorizontal: space.screen,
    marginTop: space.s3,
  },
  dayHead: {
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
    paddingBottom: space.s1,
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: space.screen,
    paddingVertical: space.s6,
  },
});
