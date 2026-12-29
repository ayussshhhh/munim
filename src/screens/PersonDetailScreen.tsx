import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useConfirm } from '../components/ConfirmDialog';
import { Amount, Button, Caption, EmptyState, Field, IconButton, ListRow, Overlay, Score, SectionLabel } from '../components/ui';
import { deleteRepayment, updateFriendContact } from '../data/repository';
import { MessageComposer, type MessageKind } from './MessageComposer';
import { friendBalances, outstandingForSplit } from '../domain/ledger';
import { longDate } from '../domain/dates';
import { useStore } from '../state/store';
import { space } from '../theme/tokens';

export function PersonDetailScreen({
  id,
  onClose,
  onRepay,
  onPayBack,
  onOpenTx,
}: {
  id: string;
  onClose: () => void;
  onRepay: (splitId: string) => void;
  onPayBack: (friendId: string) => void;
  onOpenTx: (txId: string) => void;
}) {
  const { snap, settings, refresh } = useStore();
  const { ask, dialog } = useConfirm();
  const friend = snap.friends.find((f) => f.id === id);
  const [phone, setPhone] = useState(friend?.phone ?? '');
  const [upi, setUpi] = useState(friend?.upiId ?? '');
  const [compose, setCompose] = useState<MessageKind | null>(null);
  const balances = useMemo(
    () => friendBalances(snap.friends, snap.splits, snap.repayments, snap.transactions, snap.friendPayments),
    [snap],
  );

  if (!friend) {
    return (
      <Overlay title="Person" onClose={onClose}>
        <View style={{ padding: space.screen }}>
          <Caption>This person no longer exists.</Caption>
        </View>
      </Overlay>
    );
  }

  const bal = balances.get(friend.id) ?? 0;
  const contactChanged = phone.trim() !== friend.phone || upi.trim() !== friend.upiId;
  const letter = bal > 0 ? 'O' : bal < 0 ? 'I' : 'E';
  const splits = snap.splits.filter((s) => s.friendId === friend.id);
  const splitIds = new Set(splits.map((s) => s.id));
  const repayments = snap.repayments.filter((r) => splitIds.has(r.splitId));
  const paidPayments = snap.friendPayments.filter((p) => p.friendId === friend.id);
  const paidForYou = snap.transactions.filter((t) => t.paidByFriendId === friend.id);
  const txById = new Map(snap.transactions.map((t) => [t.id, t]));

  const undo = (rid: string) => {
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

  const saveContact = async () => {
    await updateFriendContact(friend.id, { phone, upiId: upi });
    await refresh();
  };

  const openSplits = splits.filter((s) => outstandingForSplit(s, snap.repayments) > 0).length;

  return (
    <Overlay title={friend.name} onClose={onClose}>
      <ScrollView contentContainerStyle={{ paddingBottom: space.s4 }}>
        {dialog}
        {bal > 0 ? (
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: space.screen, paddingTop: space.s1 }}>
            <IconButton icon="message-circle" label="WhatsApp reminder" onPress={() => setCompose('remind')} />
          </View>
        ) : null}
        <View style={{ paddingHorizontal: space.screen, paddingTop: space.s1, gap: space.s1 }}>
          <Score letter={letter} />
          <Amount
            minor={Math.abs(bal)}
            currency={settings.currency}
            size="figure"
            tone={bal > 0 ? 'pos' : 'default'}
          />
          <Caption>{bal > 0 ? 'Owes you' : bal < 0 ? 'You owe' : 'Even'}</Caption>

          <View style={{ gap: space.s1, marginTop: space.s2 }}>
            {bal > 0 ? (
              <Button label="Request money" wide icon="arrow-down-left" onPress={() => setCompose('request')} />
            ) : null}
            {bal < 0 ? <Button label="Pay back" wide icon="arrow-up-right" onPress={() => onPayBack(friend.id)} /> : null}
          </View>
        </View>

        <View style={{ paddingHorizontal: space.screen, marginTop: space.s4, gap: space.s1 }}>
          <Field
            label="Phone for WhatsApp (with country code)"
            placeholder="e.g. 919876543210"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />
          <Field
            label="UPI ID (for paying and requesting)"
            placeholder="name@bank"
            autoCapitalize="none"
            value={upi}
            onChangeText={setUpi}
          />
          {contactChanged ? <Button label="Save details" variant="secondary" wide onPress={saveContact} /> : null}
        </View>

        {paidForYou.length > 0 ? (
          <View style={{ marginTop: space.s4 }}>
            <SectionLabel>Paid for you</SectionLabel>
            {paidForYou.map((t, i) => (
              <ListRow
                key={t.id}
                first={i === 0}
                onPress={() => onOpenTx(t.id)}
                title={t.title || 'Paid for you'}
                caption={longDate(t.occurredOn)}
                end={<Amount minor={t.amountMinor} currency={settings.currency} />}
              />
            ))}
          </View>
        ) : null}

        <View style={{ marginTop: space.s4 }}>
          <SectionLabel>Splits</SectionLabel>
          {splits.length === 0 ? (
            <EmptyState title="No splits yet" body={`Nothing split with ${friend.name} so far.`} />
          ) : null}
          {splits.map((s, i) => {
            const tx = txById.get(s.transactionId);
            const left = outstandingForSplit(s, snap.repayments);
            return (
              <View key={s.id}>
                <ListRow
                  first={i === 0}
                  onPress={() => tx && onOpenTx(tx.id)}
                  title={tx?.title || 'Shared payment'}
                  caption={tx ? longDate(tx.occurredOn) : ''}
                  end={<Amount minor={left} currency={settings.currency} tone={left > 0 ? 'pos' : 'default'} />}
                />
                {left > 0 ? (
                  <View style={{ paddingHorizontal: space.screen, paddingBottom: space.s2 }}>
                    <Button label="Record repayment" variant="secondary" wide onPress={() => onRepay(s.id)} />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        {repayments.length > 0 ? (
          <View style={{ marginTop: space.s4 }}>
            <SectionLabel>Repayments</SectionLabel>
            {repayments.map((r, i) => (
              <ListRow
                key={r.id}
                first={i === 0}
                title={r.method.toUpperCase() + (r.reference ? ` · ${r.reference}` : '')}
                caption={longDate(r.occurredOn)}
                onPress={() => undo(r.id)}
                end={<Amount minor={r.amountMinor} currency={settings.currency} />}
              />
            ))}
          </View>
        ) : null}

        {paidPayments.length > 0 ? (
          <View style={{ marginTop: space.s4 }}>
            <SectionLabel>You paid back</SectionLabel>
            {paidPayments.map((p, i) => (
              <ListRow
                key={p.id}
                first={i === 0}
                title={p.note || 'Paid back'}
                caption={longDate(p.occurredOn)}
                end={<Amount minor={p.amountMinor} currency={settings.currency} />}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>
      {compose ? (
        <MessageComposer
          kind={compose}
          name={friend.name}
          phone={friend.phone}
          amountMinor={Math.abs(bal)}
          currency={settings.currency}
          openCount={openSplits}
          upiId={friend.upiId}
          onClose={() => setCompose(null)}
        />
      ) : null}
    </Overlay>
  );
}
