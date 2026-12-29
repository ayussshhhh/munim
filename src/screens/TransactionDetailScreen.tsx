import React, { useMemo } from 'react';
import { ScrollView, View } from 'react-native';
import { useConfirm } from '../components/ConfirmDialog';
import { Text } from '../components/Text';
import { Amount, Button, Caption, ListRow, Overlay, SectionLabel } from '../components/ui';
import { deleteRepayment, deleteTransaction } from '../data/repository';
import { longDate } from '../domain/dates';
import { formatMoney } from '../domain/money';
import { outstandingForSplit } from '../domain/ledger';
import { byId } from '../domain/lookup';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';

export function TransactionDetailScreen({
  id,
  onClose,
  onRepay,
  onEdit,
}: {
  id: string;
  onClose: () => void;
  onRepay: (splitId: string) => void;
  onEdit: () => void;
}) {
  const c = useColors();
  const { snap, refresh } = useStore();
  const { ask, dialog } = useConfirm();
  const tx = snap.transactions.find((t) => t.id === id);
  const categories = useMemo(() => byId(snap.categories), [snap]);
  const accounts = useMemo(() => byId(snap.accounts), [snap]);
  const friends = useMemo(() => byId(snap.friends), [snap]);

  if (!tx) {
    // Deleted from elsewhere; leave the page.
    return (
      <Overlay title="Payment" onClose={onClose}>
        <View style={{ padding: space.screen }}>
          <Caption>This payment no longer exists.</Caption>
        </View>
      </Overlay>
    );
  }

  const split = snap.splits.find((s) => s.transactionId === tx.id);
  const friend = split ? friends.get(split.friendId) : undefined;
  const repayments = split ? snap.repayments.filter((r) => r.splitId === split.id) : [];
  const outstanding = split ? outstandingForSplit(split, snap.repayments) : 0;
  const sign = tx.type === 'income' ? 1 : tx.type === 'expense' ? -1 : 0;
  const category = tx.categoryId ? categories.get(tx.categoryId) : undefined;
  const account = accounts.get(tx.accountId);
  const toAccount = tx.toAccountId ? accounts.get(tx.toAccountId) : undefined;

  const confirmDelete = () => {
    ask({
      title: 'Delete payment?',
      body: split ? 'Its split and any repayments will also be removed.' : 'This cannot be undone.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteTransaction(tx.id);
        await refresh();
        onClose();
      },
    });
  };

  const undoRepayment = (rid: string) => {
    ask({
      title: 'Undo repayment?',
      body: 'The amount goes back to what is owed.',
      confirmLabel: 'Undo',
      destructive: true,
      onConfirm: async () => {
        await deleteRepayment(rid);
        await refresh();
      },
    });
  };

  return (
    <Overlay
      title={tx.title || category?.name || 'Payment'}
      onClose={onClose}
      footer={
        <View style={{ gap: space.s1 }}>
          {tx.type !== 'transfer' ? <Button label="Edit payment" wide onPress={onEdit} /> : null}
          <Button label="Delete payment" variant="secondary" wide onPress={confirmDelete} />
        </View>
      }
    >
      <ScrollView contentContainerStyle={{ paddingBottom: space.s4 }}>
        {dialog}
        <View style={{ paddingHorizontal: space.screen, paddingTop: space.s2 }}>
          <Amount minor={sign * tx.amountMinor} currency={tx.currency} size="figure" signed tone={sign > 0 ? 'pos' : 'default'} />
          <Caption>{`${longDate(tx.occurredOn)} · ${tx.occurredTime}`}</Caption>
        </View>

        <View style={{ marginTop: space.s3 }}>
          <ListRow first title="Type" end={<Text style={[type.row, { color: c.text }]}>{labelFor(tx.type)}</Text>} />
          {category ? <ListRow title="Category" end={<Text style={[type.row, { color: c.text }]}>{category.name}</Text>} /> : null}
          <ListRow
            title={tx.type === 'transfer' ? 'From' : 'Account'}
            end={<Text style={[type.row, { color: c.text }]}>{account?.name ?? '—'}</Text>}
          />
          {toAccount ? <ListRow title="To" end={<Text style={[type.row, { color: c.text }]}>{toAccount.name}</Text>} /> : null}
          {tx.note ? <ListRow title="Note" caption={tx.note} /> : null}
        </View>

        {split ? (
          <View style={{ marginTop: space.s4 }}>
            <SectionLabel>Split with {friend?.name ?? 'a friend'}</SectionLabel>
            <ListRow first title="Your share" end={<Amount minor={split.yourShareMinor} currency={tx.currency} />} />
            <ListRow
              title={`${friend?.name ?? 'Friend'}'s share`}
              caption="Receivable"
              end={<Amount minor={split.friendShareMinor} currency={tx.currency} />}
            />
            <ListRow
              title="Still owed to you"
              end={<Amount minor={outstanding} currency={tx.currency} tone={outstanding > 0 ? 'pos' : 'default'} />}
            />
            {repayments.map((r) => (
              <ListRow
                key={r.id}
                title={`Repaid ${formatMoney(r.amountMinor, tx.currency)}`}
                caption={`${longDate(r.occurredOn)} · ${r.method.toUpperCase()}${r.reference ? ' · ' + r.reference : ''}`}
                onPress={() => undoRepayment(r.id)}
                end={<Text style={[type.caption, { color: c.text2 }]}>Undo</Text>}
              />
            ))}
            {outstanding > 0 ? (
              <View style={{ paddingHorizontal: space.screen, paddingTop: space.s2 }}>
                <Button label="Record repayment" variant="secondary" wide onPress={() => onRepay(split.id)} />
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </Overlay>
  );
}

function labelFor(t: string): string {
  return t === 'income' ? 'Income' : t === 'expense' ? 'Expense' : 'Transfer';
}
