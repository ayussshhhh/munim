import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useConfirm } from '../components/ConfirmDialog';
import { Button, Caption, Chip, Field, Overlay } from '../components/ui';
import { createAccount, deleteAccount, setAccountFlags, updateAccount } from '../data/repository';
import { accountBalances } from '../domain/ledger';
import { deleteAccountImpact } from '../domain/impact';
import { formatMoney, fromMinor, parseAmount, toMinor } from '../domain/money';
import { useStore } from '../state/store';
import { space } from '../theme/tokens';

// Adds a wallet, or edits or deletes one when editId is given. Opening balance is optional and starts at zero.
// Every change to existing data asks for confirmation first and shows what it does to net worth.
export function AddAccountScreen({ onClose, editId }: { onClose: () => void; editId?: string }) {
  const { snap, settings, refresh } = useStore();
  const existing = editId ? snap.accounts.find((a) => a.id === editId) : undefined;
  const currency = settings.currency;
  // In edit mode the field shows the balance right now, which includes every payment on this account.
  const balanceNow = existing
    ? accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments).get(existing.id) ?? existing.openingMinor
    : 0;
  const [name, setName] = useState(existing?.name ?? '');
  const [opening, setOpening] = useState(existing ? String(fromMinor(balanceNow, currency)) : '');
  const [archived, setArchived] = useState(existing?.archived ?? false);
  const [excluded, setExcluded] = useState(existing?.excludeFromTotal ?? false);
  const [error, setError] = useState<string | null>(null);
  const { ask, dialog } = useConfirm();

  // Opening balance as minor units. Blank is zero. Returns null when the text is not a number.
  const parseOpening = (): number | null => {
    const text = opening.trim();
    const negative = text.startsWith('-');
    const value = text === '' ? 0 : parseAmount(text.replace('-', ''));
    if (value === null) return null;
    return toMinor(negative ? -value : value, currency);
  };

  const doCreate = async (minor: number) => {
    await createAccount({
      name,
      currency,
      openingMinor: minor,
      isPrimary: snap.accounts.length === 0,
    });
    await refresh();
    onClose();
  };

  const doUpdate = async (minor: number) => {
    if (!existing) return;
    await updateAccount(existing.id, { name, openingMinor: minor });
    if (archived !== existing.archived || excluded !== existing.excludeFromTotal) {
      await setAccountFlags(existing.id, { archived, excludeFromTotal: excluded });
    }
    await refresh();
    onClose();
  };

  const save = () => {
    setError(null);
    if (!name.trim()) return setError('Give the account a name.');
    const minor = parseOpening();
    if (minor === null) return setError('Enter the opening balance as a number.');
    if (!existing) return void doCreate(minor);

    // Keep every payment as it is: the opening balance absorbs the difference between target and today's balance.
    const delta = minor - balanceNow;
    const newOpening = existing.openingMinor + delta;
    ask({
      title: 'Save changes to this account?',
      body:
        delta === 0
          ? 'Only the name changes. Net worth does not move.'
          : `The current balance changes by ${formatMoney(delta, currency)}, so net worth moves by the same amount.`,
      confirmLabel: 'Save',
      onConfirm: () => void doUpdate(newOpening),
    });
  };

  const remove = () => {
    if (!existing) return;
    const impact = deleteAccountImpact(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments, existing.id);
    const lines = [
      impact.payments > 0
        ? `${impact.payments} payment${impact.payments === 1 ? '' : 's'} that use this account will be removed, along with their splits and repayments.`
        : 'No payments use this account.',
      `Net worth changes by ${formatMoney(impact.netWorthDelta, currency)}.`,
      'You can undo this from Settings › Data › Edit details.',
    ];
    ask({
      title: `Delete "${existing.name}"?`,
      body: lines.join('\n\n'),
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteAccount(existing.id);
        await refresh();
        onClose();
      },
    });
  };

  return (
    <Overlay
      title={existing ? 'Edit account' : 'New account'}
      onClose={onClose}
      footer={
        <>
          <Button label={existing ? 'Save changes' : 'Save account'} wide onPress={save} />
          {existing ? (
            <Button label="Delete account" variant="ghost" wide onPress={remove} />
          ) : null}
        </>
      }
    >
      <ScrollView contentContainerStyle={{ padding: space.screen, gap: space.s2 }} keyboardShouldPersistTaps="handled">
        {dialog}
        <Field
          label="Name"
          placeholder="e.g. Savings"
          accessibilityLabel="Account name"
          value={name}
          onChangeText={setName}
        />
        <Field
          label={existing ? 'Current balance' : 'Opening balance (optional)'}
          placeholder="0"
          keyboardType="numbers-and-punctuation"
          accessibilityLabel={existing ? 'Current balance' : 'Opening balance'}
          value={opening}
          onChangeText={setOpening}
        />
        <Caption>
          {existing
            ? 'Changing this moves net worth by the same amount and asks you to confirm first.'
            : 'Leave it blank to start at zero. Use a minus sign for a card you already owe on.'}
        </Caption>
        {existing ? (
          <View style={{ gap: space.s1 }}>
            <View style={{ flexDirection: 'row', gap: space.s1, flexWrap: 'wrap' }}>
              <Chip label="Leave out of net worth" selected={excluded} onPress={() => setExcluded((v) => !v)} />
              {existing.isPrimary ? null : <Chip label="Archived" selected={archived} onPress={() => setArchived((v) => !v)} />}
            </View>
            <Caption>
              {existing.isPrimary
                ? 'The primary account cannot be archived.'
                : 'Archived accounts are hidden from pickers. Their balance and payments are kept.'}
            </Caption>
          </View>
        ) : null}
        {error ? <Caption tone="neg">{error}</Caption> : null}
      </ScrollView>
    </Overlay>
  );
}
