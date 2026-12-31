import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Caption, Chip, Field, Overlay, SectionLabel } from '../components/ui';
import { createRepayment } from '../data/repository';
import { todayIso } from '../domain/dates';
import { outstandingForSplit } from '../domain/ledger';
import { formatMoney, fromMinor, parseAmount, toMinor } from '../domain/money';
import type { RepaymentMethod } from '../domain/types';
import { useStore } from '../state/store';
import { space } from '../theme/tokens';

const METHODS: { value: RepaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
  { value: 'upi', label: 'UPI' },
];

// Records money a friend paid back. It lands in the wallet you choose, in the split's currency.
export function RepaymentScreen({ splitId, onClose }: { splitId: string; onClose: () => void }) {
  const { snap, refresh } = useStore();
  const split = snap.splits.find((s) => s.id === splitId);
  const friend = split ? snap.friends.find((f) => f.id === split.friendId) : undefined;
  const outstanding = useMemo(
    () => (split ? outstandingForSplit(split, snap.repayments) : 0),
    [split, snap],
  );
  const expense = split ? snap.transactions.find((t) => t.id === split.transactionId) : undefined;
  const currency = expense?.currency ?? 'INR';

  const [amount, setAmount] = useState(() => String(fromMinor(outstanding, currency)));
  const eligible = snap.accounts.filter((a) => !a.archived && (!expense || a.currency === expense.currency));
  const [accountId, setAccountId] = useState<string | undefined>(
    (eligible.find((a) => a.id === expense?.accountId) ?? eligible.find((a) => a.isPrimary) ?? eligible[0])?.id,
  );
  const [method, setMethod] = useState<RepaymentMethod>('cash');
  const [reference, setReference] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!split) {
    return (
      <Overlay title="Repayment" onClose={onClose}>
        <View style={{ padding: space.screen }}>
          <Caption>This split no longer exists.</Caption>
        </View>
      </Overlay>
    );
  }

  const save = async () => {
    setError(null);
    const value = parseAmount(amount);
    if (value === null || value <= 0) return setError('Enter an amount greater than zero.');
    const minor = toMinor(value, currency);
    if (minor > outstanding) {
      return setError(`Only ${formatMoney(outstanding, currency)} is still owed.`);
    }
    if (!accountId) return setError('Add an account first.');
    if (saving) return;
    setSaving(true);
    try {
      await createRepayment({
        splitId,
        accountId,
        amountMinor: minor,
        method,
        reference,
        occurredOn: todayIso(),
      });
      await refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record the repayment.');
      setSaving(false);
    }
  };

  return (
    <Overlay
      title={`Repayment from ${friend?.name ?? 'friend'}`}
      onClose={onClose}
      footer={<Button label="Save repayment" wide disabled={saving} onPress={save} />}
    >
      <ScrollView contentContainerStyle={{ padding: space.screen, gap: space.s2, paddingBottom: space.s4 }} keyboardShouldPersistTaps="handled">
        <Caption>Still owed: {formatMoney(outstanding, currency)}</Caption>
        <Field
          label="Amount"
          keyboardType="decimal-pad"
          accessibilityLabel="Repayment amount"
          value={amount}
          onChangeText={setAmount}
        />
        <View style={{ gap: space.s1 }}>
          <SectionLabel style={{ paddingHorizontal: 0 }}>Received into</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s1 }}>
            {eligible.map((a) => (
              <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
            ))}
          </View>
        </View>
        <View style={{ gap: space.s1 }}>
          <SectionLabel style={{ paddingHorizontal: 0 }}>Method</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s1 }}>
            {METHODS.map((m) => (
              <Chip key={m.value} label={m.label} selected={method === m.value} onPress={() => setMethod(m.value)} />
            ))}
          </View>
        </View>
        <Field label="Reference (optional)" value={reference} onChangeText={setReference} />
        {error ? <Caption tone="neg">{error}</Caption> : null}
      </ScrollView>
    </Overlay>
  );
}
