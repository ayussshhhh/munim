import React, { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useToast } from '../components/Toast';
import { Button, Caption, Chip, Field } from '../components/ui';
import { Popup } from '../components/Popup';
import { createFriendPayment } from '../data/repository';
import { CURRENCY_INFO, fromMinor, parseAmount, toMinor } from '../domain/money';
import { friendBalances, toIsoDate } from '../domain/ledger';
import { useStore } from '../state/store';
import { space } from '../theme/tokens';

// Money you pay back to a friend. Comes out of one of your accounts and reduces what you owe them.
// It is not spending: your expenses were already counted when the friend paid for you.
export function PayBackScreen({ friendId, onClose }: { friendId: string; onClose: () => void }) {
  const { snap, settings, refresh } = useStore();
  const toast = useToast();
  const currency = settings.currency;
  const friend = snap.friends.find((f) => f.id === friendId);
  const owed = useMemo(
    () => -(friendBalances(snap.friends, snap.splits, snap.repayments, snap.transactions, snap.friendPayments).get(friendId) ?? 0),
    [snap, friendId],
  );
  const [amount, setAmount] = useState(owed > 0 ? String(fromMinor(owed, currency)) : '');
  const [accountId, setAccountId] = useState<string | undefined>(
    (snap.accounts.find((a) => a.isPrimary) ?? snap.accounts[0])?.id,
  );
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Opens the UPI payment chooser with the amount filled in. The user picks their app and confirms there.
  // Then they come back and record the payment with Save.
  const payUpi = () => {
    setError(null);
    const value = parseAmount(amount);
    if (value === null || value <= 0) return setError('Enter an amount above zero.');
    if (!friend?.upiId) return setError('Add their UPI ID on their page first.');
    const url =
      `upi://pay?pa=${encodeURIComponent(friend.upiId)}&pn=${encodeURIComponent(friend.name)}` +
      `&am=${value.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note || `Paid back ${friend.name}`)}`;
    Linking.openURL(url).catch(() =>
      toast.show('No UPI app found. Install Google Pay, PhonePe or Paytm, then try again.', 'error'),
    );
  };

  const save = async () => {
    setError(null);
    const value = parseAmount(amount);
    if (value === null || value <= 0) return setError('Enter an amount above zero.');
    if (!accountId) return setError('Add an account first.');
    try {
      await createFriendPayment({
        friendId,
        accountId,
        amountMinor: toMinor(value, currency),
        occurredOn: toIsoDate(new Date()),
        note: note || `Paid back ${friend?.name ?? ''}`.trim(),
      });
      await refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    }
  };

  return (
    <Popup
      title="Pay back"
      onClose={onClose}
      footer={
        <View style={{ gap: space.s1 }}>
          {currency === 'INR' ? (
            <Button label="Pay with UPI app" variant="secondary" wide onPress={payUpi} />
          ) : null}
          <Button label="Record payment" wide onPress={save} />
        </View>
      }
    >
      <View style={{ gap: space.s2 }}>
        <Caption>{`You owe ${friend?.name ?? 'them'} ${owed > 0 ? 'this much' : 'nothing right now'}. You can pay a different amount.`}</Caption>
        <Field
          label={`Amount (${CURRENCY_INFO[currency].symbol})`}
          keyboardType="decimal-pad"
          value={amount}
          onChangeText={setAmount}
        />
        <Caption>From account</Caption>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s1 }}>
          {snap.accounts.map((a) => (
            <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
          ))}
        </View>
        <Field label="Note (optional)" value={note} onChangeText={setNote} />
        <Caption>
          {currency === 'INR'
            ? friend?.upiId
              ? 'Pay with UPI app opens your payment apps with this amount. Then record it here once it is done.'
              : 'Add their UPI ID on their page to pay with a UPI app.'
            : 'Paying through UPI apps is available for INR only.'}
        </Caption>
        {error ? <Caption tone="neg">{error}</Caption> : null}
      </View>
    </Popup>
  );
}
