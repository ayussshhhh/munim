import React, { useMemo, useState } from 'react';
import { useConfirm } from '../components/ConfirmDialog';
import { PressFeedback } from '../components/Press';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Button, Caption, Chip, Field, IconBox, Overlay, Segmented, type IconName } from '../components/ui';
import { AddPersonPopup, CategoryPopup, PickerPopup } from '../components/Pickers';
import { createTransaction, deleteTransaction, updateTransaction } from '../data/repository';
import type { NewTransaction } from '../data/repository';
import { longDate } from '../domain/dates';
import { toIsoDate } from '../domain/ledger';
import { CURRENCY_INFO, decimalsOf, fromMinor, parseAmount, toMinor } from '../domain/money';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { mono, radius, space, type } from '../theme/tokens';

type Kind = 'expense' | 'income';
type SplitMode = 'equal' | 'unequal';
type Picker = 'payer' | 'split' | 'category' | 'addPerson' | null;

// Standard three-column pad: four rows of three keys.
const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', '⌫'],
];
const PAD_GAP = space.s1;

function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Single page, with the amount pad. The number pad only opens when the amount is tapped, and text fields close it.
// Pop-ups handle the choices: who paid, who to split with, and the category. People can be added from them.
export function AddTransactionScreen({ onClose, editId }: { onClose: () => void; editId?: string }) {
  const c = useColors();
  const { snap, settings, refresh } = useStore();
  const currency = settings.currency;

  const primary = snap.accounts.find((a) => a.isPrimary) ?? snap.accounts[0];
  // When editing, the form starts from the saved payment.
  const existing = editId ? snap.transactions.find((t) => t.id === editId) : undefined;
  const existingSplit = existing ? snap.splits.find((sp) => sp.transactionId === existing.id) : undefined;
  const [when, setWhen] = useState(() =>
    existing ? new Date(`${existing.occurredOn}T${existing.occurredTime}:00`) : new Date(),
  );
  const { ask, dialog } = useConfirm();
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const [popup, setPopup] = useState<Picker>(null);
  const [padOpen, setPadOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(existing?.type === 'income' ? 'income' : 'expense');
  const [raw, setRaw] = useState(existing ? String(fromMinor(existing.amountMinor, currency)) : '');
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [accountId, setAccountId] = useState<string | undefined>(existing?.accountId ?? primary?.id);
  const [friendId, setFriendId] = useState<string | null>(existingSplit?.friendId ?? null);
  // Who paid. null means you did. A friend who paid for you means your expense without a wallet payment.
  const [payerId, setPayerId] = useState<string | null>(existing?.paidByFriendId ?? null);
  const [mode, setMode] = useState<SplitMode>(existingSplit?.mode === 'unequal' ? 'unequal' : 'equal');
  const [friendPart, setFriendPart] = useState(
    existingSplit?.mode === 'unequal' ? String(fromMinor(existingSplit.friendShareMinor, currency)) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Nothing has been typed yet, so leaving needs no confirmation.
  const dirty = !existing && (raw !== '' || title !== '' || categoryId !== null || friendId !== null || payerId !== null);
  const amount = parseAmount(raw);
  const hasAmount = amount !== null && amount > 0;
  const nameOf = (id: string | null) => (id ? snap.friends.find((f) => f.id === id)?.name ?? 'Person' : null);
  const categoryName = categoryId ? snap.categories.find((k) => k.id === categoryId) : undefined;

  const openPad = () => {
    Keyboard.dismiss();
    setPadOpen(true);
  };
  const closePad = () => setPadOpen(false);

  const onKey = (k: string) => {
    setError(null);
    if (k === '⌫') return setRaw((r) => r.slice(0, -1));
    if (k === '.') {
      if (decimalsOf(currency) === 0 || raw.includes('.')) return;
      return setRaw((r) => (r === '' ? '0.' : r + '.'));
    }
    const dot = raw.indexOf('.');
    if (dot >= 0 && raw.length - dot > decimalsOf(currency)) return;
    if (raw.replace('.', '').length >= 11) return;
    setRaw((r) => (r === '0' ? k : r + k));
  };

  const onPicked = (event: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS === 'android') setPicker(null);
    if (event.type === 'dismissed' || !picked) return;
    setWhen((prev) => {
      const d = new Date(prev);
      if (picker === 'date') d.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      else d.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
      return d;
    });
  };

  const doSave = async () => {
    setError(null);
    if (!hasAmount || amount === null) return setError('Enter an amount to save.');
    if (!accountId) return setError('Add an account first.');
    const amountMinor = toMinor(amount, currency);
    const split =
      kind === 'expense' && friendId && !payerId
        ? {
            friendId,
            mode,
            friendPartMinor: mode === 'unequal' ? toMinor(parseAmount(friendPart) ?? -1, currency) : undefined,
          }
        : undefined;
    const input: NewTransaction = {
      type: kind,
      amountMinor,
      currency,
      accountId,
      categoryId,
      title,
      occurredOn: toIsoDate(when),
      occurredTime: hhmm(when),
      split,
      paidByFriendId: kind === 'expense' ? payerId : null,
    };
    setSaving(true);
    try {
      if (editId) await updateTransaction(editId, input);
      else await createTransaction(input);
      await refresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  // Editing asks before saving, because it changes balances and what friends owe.
  const save = () => {
    if (!editId) return void doSave();
    ask({
      title: 'Save changes to this payment?',
      body: 'Balances, net worth and what friends owe update to match.',
      confirmLabel: 'Save',
      onConfirm: () => void doSave(),
    });
  };

  const remove = () => {
    if (!editId) return;
    ask({
      title: 'Delete payment?',
      body: 'Its split and any repayments will also be removed. You can undo this from Settings › Data › Edit details.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteTransaction(editId);
        await refresh();
        onClose();
      },
    });
  };

  const friendOptions = snap.friends.map((f) => ({ id: f.id, label: f.name, icon: 'user' as IconName }));

  return (
    <Overlay
      title={editId ? 'Edit payment' : 'Add payment'}
      onClose={onClose}
      confirmDiscard={dirty}
      footer={
        <View style={{ gap: space.s1 }}>
          <Button label={saving ? 'Saving…' : 'Save'} wide disabled={saving || !hasAmount} onPress={save} />
          {editId ? <Button label="Delete payment" variant="ghost" wide onPress={remove} /> : null}
        </View>
      }
    >
      <View style={{ flex: 1 }}>
        {dialog}
        <ScrollView contentContainerStyle={{ paddingBottom: space.s2 }} keyboardShouldPersistTaps="handled">
          <View style={{ paddingHorizontal: space.screen, marginTop: space.s2 }}>
            <Segmented<Kind>
              options={[
                { value: 'expense', label: 'Expense' },
                { value: 'income', label: 'Income' },
              ]}
              value={kind}
              onChange={(k) => {
                setKind(k);
                setCategoryId(null);
                setFriendId(null);
                setPayerId(null);
              }}
            />
          </View>

          <Pressable accessibilityRole="button" accessibilityLabel="Amount" onPress={openPad}>
            <Text style={[styles.amount, { color: padOpen ? c.accent : c.text }]} numberOfLines={1}>
              <Text style={[styles.amountCur, { color: c.text2 }]}>{CURRENCY_INFO[currency].symbol}</Text>
              {raw === '' ? '0' : raw}
            </Text>
          </Pressable>
          {!padOpen ? <Caption>Tap the amount to enter it.</Caption> : null}
          {error ? (
            <Text style={[type.caption, { color: c.negative, textAlign: 'right', paddingHorizontal: space.screen }]}>{error}</Text>
          ) : null}

          <View style={styles.fields}>
            <Field
              placeholder="Name this payment"
              accessibilityLabel="Title"
              value={title}
              onChangeText={setTitle}
              onFocus={closePad}
            />

            <View style={styles.row}>
              <Chip label={longDate(toIsoDate(when))} selected onPress={() => setPicker('date')} />
              <Chip label={hhmm(when)} selected onPress={() => setPicker('time')} />
            </View>
            {picker ? (
              <DateTimePicker
                value={when}
                mode={picker}
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={onPicked}
              />
            ) : null}

            <ChoiceRow
              label="Category"
              value={categoryName?.name ?? 'No category'}
              icon={(categoryName?.icon as IconName) ?? 'tag'}
              onPress={() => {
                closePad();
                setPopup('category');
              }}
            />

            {kind === 'expense' && snap.friends.length > 0 ? (
              <ChoiceRow
                label="Paid by"
                value={nameOf(payerId) ?? 'Me'}
                icon="user"
                onPress={() => {
                  closePad();
                  setPopup('payer');
                }}
              />
            ) : null}

            {payerId === null ? (
              <View style={{ gap: space.s1 }}>
                <Caption>Account</Caption>
                <View style={styles.row}>
                  {snap.accounts.map((a) => (
                    <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
                  ))}
                </View>
              </View>
            ) : (
              <Caption>{`${nameOf(payerId)} paid. Nothing leaves your wallet, and this counts as your expense.`}</Caption>
            )}

            {kind === 'expense' && snap.friends.length > 0 && payerId === null ? (
              <View style={{ gap: space.s1 }}>
                <ChoiceRow
                  label="Split with"
                  value={nameOf(friendId) ?? 'No one'}
                  icon="users"
                  onPress={() => {
                    closePad();
                    setPopup('split');
                  }}
                />
                {friendId ? (
                  <View style={{ gap: space.s1, marginTop: space.s1 }}>
                    <Segmented<SplitMode>
                      options={[
                        { value: 'equal', label: 'Split equally' },
                        { value: 'unequal', label: 'Their part' },
                      ]}
                      value={mode}
                      onChange={setMode}
                    />
                    {mode === 'unequal' ? (
                      <Field
                        placeholder="Amount they owe"
                        accessibilityLabel="Amount they owe"
                        keyboardType="decimal-pad"
                        value={friendPart}
                        onChangeText={setFriendPart}
                        onFocus={closePad}
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </ScrollView>

        {padOpen ? (
          <View style={styles.pad}>
            {ROWS.map((row) => (
              <View key={row.join('')} style={styles.padRow}>
                {row.map((k) => (
                  <PressFeedback
                    key={k}
                    accessibilityRole="button"
                    accessibilityLabel={k === '⌫' ? 'Delete' : k}
                    onPress={() => onKey(k)}
                    style={[styles.key, { backgroundColor: c.surface }]}
                  >
                    <Text style={[type.title, { color: c.text, fontWeight: '500' }]}>{k}</Text>
                  </PressFeedback>
                ))}
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {popup === 'category' ? (
        <CategoryPopup
          kind={kind}
          selectedId={categoryId}
          onSelect={(id) => setCategoryId(id || null)}
          onClose={() => setPopup(null)}
        />
      ) : null}
      {popup === 'payer' ? (
        <PickerPopup
          title="Who paid?"
          options={[{ id: '', label: 'Me', icon: 'user' }, ...friendOptions]}
          selectedId={payerId ?? ''}
          onSelect={(id) => setPayerId(id || null)}
          onClose={() => setPopup(null)}
          footer={<Button label="Add person" variant="secondary" wide icon="plus" onPress={() => setPopup('addPerson')} />}
        />
      ) : null}
      {popup === 'split' ? (
        <PickerPopup
          title="Split with"
          options={[{ id: '', label: 'No one', icon: 'slash' }, ...friendOptions]}
          selectedId={friendId ?? ''}
          onSelect={(id) => setFriendId(id || null)}
          onClose={() => setPopup(null)}
          footer={<Button label="Add person" variant="secondary" wide icon="plus" onPress={() => setPopup('addPerson')} />}
        />
      ) : null}
      {popup === 'addPerson' ? (
        <AddPersonPopup
          onCreated={(id) => {
            setPopup(null);
            setFriendId(id);
          }}
          onClose={() => setPopup(null)}
        />
      ) : null}
    </Overlay>
  );
}

// A labelled row showing the current choice. Tapping it opens a pop-up.
function ChoiceRow({ label, value, icon, onPress }: { label: string; value: string; icon: IconName; onPress: () => void }) {
  const c = useColors();
  return (
    <PressFeedback
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={[styles.choice, { backgroundColor: c.surface }]}
    >
      <IconBox icon={icon} />
      <View style={{ flex: 1 }}>
        <Caption>{label}</Caption>
        <Text style={[type.row, { color: c.text }]} numberOfLines={1}>
          {value}
        </Text>
      </View>
    </PressFeedback>
  );
}

const styles = StyleSheet.create({
  amount: {
    fontFamily: mono,
    ...type.display,
    textAlign: 'right',
    paddingHorizontal: space.screen,
    marginTop: space.s1,
  },
  amountCur: {
    fontSize: type.screenTitle.fontSize,
  },
  pad: {
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
    gap: PAD_GAP,
  },
  padRow: {
    flexDirection: 'row',
    gap: PAD_GAP,
  },
  key: {
    flex: 1,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fields: {
    paddingHorizontal: space.screen,
    marginTop: space.s2,
    gap: space.s2,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s1,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
    padding: space.s1,
    borderRadius: radius.lg,
  },
});
