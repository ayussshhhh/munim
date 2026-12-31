import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ColumnChart, LineChart } from '../components/Charts';
import { Text } from '../components/Text';
import { Amount, Button, Caption, IconButton, ListRow, Overlay, SectionLabel } from '../components/ui';
import { longDate, monthEndIso, monthStartBefore, todayIso } from '../domain/dates';
import { accountBalances } from '../domain/ledger';
import { fromMinor } from '../domain/money';
import type { Transaction } from '../domain/types';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHOWN = 6; // months in the charts
const PAGE = 30; // transactions per page

// One account: its balance over the last months, money in and out per month, and every transaction that touches it.
// Balances come from accountBalances, so they always agree with the Home account cards.
export function AccountDetailScreen({
  id,
  onClose,
  onEdit,
  onOpenTx,
}: {
  id: string;
  onClose: () => void;
  onEdit: (id: string) => void;
  onOpenTx: (id: string) => void;
}) {
  const c = useColors();
  const { snap } = useStore();
  const account = snap.accounts.find((a) => a.id === id);
  const [limit, setLimit] = useState(PAGE);
  const today = todayIso();

  const data = useMemo(() => {
    if (!account) return null;
    const balance = accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments).get(id) ?? account.openingMinor;
    const labels: string[] = [];
    const balances: number[] = [];
    const ins: number[] = [];
    const outs: number[] = [];
    for (let i = SHOWN - 1; i >= 0; i--) {
      const start = monthStartBefore(today, i);
      const end = monthEndIso(start);
      labels.push(MONTH_NAMES[Number(start.slice(5, 7)) - 1]);
      // Balance at the end of the month: the same ledger rule, applied to what had happened by then.
      const upTo = i === 0 ? today : end;
      const b = accountBalances(
        snap.accounts,
        snap.transactions.filter((t) => t.occurredOn <= upTo),
        snap.repayments.filter((r) => r.occurredOn <= upTo),
        snap.friendPayments.filter((p) => p.occurredOn <= upTo),
      ).get(id);
      balances.push(fromMinor(b ?? account.openingMinor, account.currency));
      let inn = 0;
      let out = 0;
      const inMonth = (d: string) => d >= start && d <= end;
      for (const t of snap.transactions) {
        if (!inMonth(t.occurredOn)) continue;
        if (t.type === 'income' && t.accountId === id) inn += t.amountMinor;
        else if (t.type === 'expense' && t.accountId === id && !t.paidByFriendId) out += t.amountMinor;
        else if (t.type === 'transfer') {
          if (t.accountId === id) out += t.amountMinor;
          if (t.toAccountId === id) inn += t.amountMinor;
        }
      }
      for (const r of snap.repayments) if (r.accountId === id && inMonth(r.occurredOn)) inn += r.amountMinor;
      for (const p of snap.friendPayments) if (p.accountId === id && inMonth(p.occurredOn)) out += p.amountMinor;
      ins.push(fromMinor(inn, account.currency));
      outs.push(fromMinor(-out, account.currency));
    }
    const txs = snap.transactions
      .filter((t) => t.accountId === id || t.toAccountId === id)
      .sort((a, b) => (a.occurredOn === b.occurredOn ? (a.occurredTime < b.occurredTime ? 1 : -1) : a.occurredOn < b.occurredOn ? 1 : -1));
    return { balance, labels, balances, ins, outs, txs };
  }, [account, snap, id, today]);

  if (!account || !data) {
    return (
      <Overlay title="Account" onClose={onClose}>
        <Caption>This account no longer exists.</Caption>
      </Overlay>
    );
  }

  // Signed effect of a transaction on this account.
  const effect = (t: Transaction): number => {
    if (t.type === 'income') return t.amountMinor;
    if (t.type === 'expense') return t.paidByFriendId ? 0 : -t.amountMinor;
    return t.accountId === id ? -t.amountMinor : t.amountMinor;
  };

  return (
    <Overlay title={account.name} onClose={onClose} headerRight={<IconButton icon="edit-2" label="Edit account" onPress={() => onEdit(id)} />}>
      <ScrollView contentContainerStyle={{ paddingBottom: space.s6 }}>
        <View style={styles.pad}>
          <Caption>
            Balance{account.archived ? ' (archived)' : ''}
            {account.excludeFromTotal ? ', not in net worth' : ''}
          </Caption>
          <Amount minor={data.balance} currency={account.currency} size="figure" />
        </View>

        <SectionLabel style={{ marginTop: space.s4 }}>Balance over time</SectionLabel>
        <View style={styles.pad}>
          <LineChart currency={account.currency} labels={data.labels} series={[{ name: 'Balance', color: c.accent, values: data.balances }]} />
        </View>

        <SectionLabel style={{ marginTop: space.s4 }}>Money in and out</SectionLabel>
        <View style={styles.pad}>
          <ColumnChart
            currency={account.currency}
            labels={data.labels}
            series={[
              { name: 'In', color: c.accent, values: data.ins },
              { name: 'Out', color: c.negative, values: data.outs },
            ]}
          />
        </View>

        <SectionLabel style={{ marginTop: space.s4 }}>Transactions</SectionLabel>
        {data.txs.length === 0 ? (
          <View style={styles.pad}>
            <Text style={[type.caption, { color: c.text2 }]}>No transactions on this account yet.</Text>
          </View>
        ) : (
          data.txs.slice(0, limit).map((t, i) => {
            const e = effect(t);
            return (
              <ListRow
                key={t.id}
                first={i === 0}
                title={t.title || snap.categories.find((k) => k.id === t.categoryId)?.name || (t.type === 'transfer' ? 'Transfer' : 'Payment')}
                caption={longDate(t.occurredOn)}
                onPress={() => onOpenTx(t.id)}
                end={<Amount minor={e} currency={t.currency} signed={e !== 0} tone={e > 0 ? 'pos' : 'default'} />}
              />
            );
          })
        )}
        {data.txs.length > limit ? (
          <View style={styles.pad}>
            <Button label="Show more" variant="secondary" wide onPress={() => setLimit((n) => n + PAGE)} />
          </View>
        ) : null}
      </ScrollView>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.screen, marginBottom: space.s1 },
});
