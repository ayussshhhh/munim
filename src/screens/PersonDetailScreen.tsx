import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useConfirm } from '../components/ConfirmDialog';
import { Amount, Button, Caption, Chip, EmptyState, Field, IconButton, ListRow, Overlay, Score, SectionLabel, Segmented } from '../components/ui';
import { Popup } from '../components/Popup';
import { activeAccounts } from '../components/Pickers';
import { createFriendPayment, deleteRepayment, updateFriendContact } from '../data/repository';
import { parseAmount, toMinor, CURRENCY_INFO } from '../domain/money';
import { toIsoDate } from '../domain/ledger';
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
  const [lendOpen, setLendOpen] = useState(false);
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
            <Button label="Lend or borrow" variant="secondary" wide icon="repeat" onPress={() => setLendOpen(true)} />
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
            <SectionLabel>Loans and payments</SectionLabel>
            {paidPayments.map((p, i) => (
              <ListRow
                key={p.id}
                first={i === 0}
                title={p.note || (p.direction === 'lent' ? 'Lent' : p.direction === 'borrowed' ? 'Borrowed' : 'Paid back')}
                caption={`${longDate(p.occurredOn)} · ${p.direction === 'lent' ? 'You lent' : p.direction === 'borrowed' ? 'You borrowed' : 'You paid back'}`}
                end={<Amount minor={p.amountMinor} currency={settings.currency} />}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>
      {lendOpen ? <LendPopup friendId={friend.id} friendName={friend.name} onClose={() => setLendOpen(false)} /> : null}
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

// Lend money to a friend, or record money you borrowed from them or that they paid back. It moves one of your
// accounts and the friend's balance in opposite directions, and is never counted as spending.
function LendPopup({ friendId, friendName, onClose }: { friendId: string; friendName: string; onClose: () => void }) {
  const { snap, settings, refresh } = useStore();
  const currency = settings.currency;
  const [dir, setDir] = useState<'lent' | 'borrowed'>('lent');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState<string | undefined>(
    (activeAccounts(snap.accounts).find((a) => a.isPrimary) ?? activeAccounts(snap.accounts)[0])?.id,
  );
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError(null);
    const value = parseAmount(amount);
    if (value === null || value <= 0) return setError('Enter an amount above zero.');
    if (!accountId) return setError('Add an account first.');
    setBusy(true);
    try {
      await createFriendPayment({
        friendId,
        accountId,
        amountMinor: toMinor(value, currency),
        occurredOn: toIsoDate(new Date()),
        note: note.trim() || (dir === 'lent' ? `Lent to ${friendName}` : `Borrowed from ${friendName}`),
        direction: dir,
      });
      await refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popup title="Lend or borrow" onClose={onClose} footer={<Button label={busy ? 'Saving…' : 'Save'} wide disabled={busy} onPress={save} />}>
      <View style={{ gap: space.s2 }}>
        <Segmented<'lent' | 'borrowed'>
          value={dir}
          onChange={setDir}
          options={[
            { value: 'lent', label: 'I lent' },
            { value: 'borrowed', label: 'I borrowed' },
          ]}
        />
        <Caption>
          {dir === 'lent'
            ? `Money leaves your account and ${friendName} owes you more.`
            : `Money enters your account and you owe ${friendName} more. Use this when they pay back a loan too.`}
        </Caption>
        <Field label={`Amount (${CURRENCY_INFO[currency].symbol})`} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <Caption>Account</Caption>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s1 }}>
          {activeAccounts(snap.accounts).map((a) => (
            <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
          ))}
        </View>
        <Field label="Note (optional)" value={note} onChangeText={setNote} />
        {error ? <Caption tone="neg">{error}</Caption> : null}
      </View>
    </Popup>
  );
}
