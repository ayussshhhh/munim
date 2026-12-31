import React, { useMemo, useRef, useState } from 'react';
import { useConfirm } from '../components/ConfirmDialog';
import { PressFeedback } from '../components/Press';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Button, Caption, Chip, Field, IconBox, Overlay, Segmented, type IconName } from '../components/ui';
import { AddPersonPopup, CategoryPopup, PickerPopup } from '../components/Pickers';
import { SplitPeoplePopup } from '../components/SplitPeoplePopup';
import { FxRateBlock, useFxRate } from '../components/FxRate';
import { createFriendPayment, createPlanned, createTag, createTransaction, deleteTransaction, updateTransaction } from '../data/repository';
import type { NewTransaction } from '../data/repository';
import { longDate, todayIso } from '../domain/dates';
import { toIsoDate } from '../domain/ledger';
import type { CurrencyCode } from '../domain/types';
import { MAX_SPLIT_FRIENDS, splitFromSpec, type SplitSpec } from '../domain/splits';
import { suggestFromTitle } from '../domain/titleMemory';
import { CURRENCY_CODES, CURRENCY_INFO, decimalsOf, formatMoney, fromMinor, parseAmount, toMinor } from '../domain/money';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { mono, radius, space, type } from '../theme/tokens';

type Kind = 'expense' | 'income';
type SplitMode = 'equal' | 'unequal';
type Top = Kind | 'lent' | 'borrowed'; // the top switch: a payment, or a loan to or from a friend
type Picker = 'payer' | 'split' | 'people' | 'category' | 'addPerson' | null;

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

// Values that open a new payment already filled in, e.g. from the speak screen. Read once, when the form mounts.
export interface EntryPrefill {
  kind: Kind;
  amountMinor: number;
  title: string;
  dateOn: string; // YYYY-MM-DD
  categoryId: string | null;
  friendId: string | null; // split with this friend, equal split
  notice?: string; // shown as a caption at the top of the form
}

// Single page, with the amount pad. The number pad only opens when the amount is tapped, and text fields close it.
// Pop-ups handle the choices: who paid, who to split with, and the category. People can be added from them.
export function AddTransactionScreen({
  onClose,
  editId,
  prefill,
  startSplit,
  billPayment,
}: {
  onClose: () => void;
  editId?: string;
  prefill?: EntryPrefill;
  startSplit?: boolean; // new entry that opens with the friend picker and an unequal split
  billPayment?: { plannedId: string; remainingMinor: number }; // new payment that pays part or all of this bill
}) {
  const c = useColors();
  const { snap, settings, refresh } = useStore();
  const currency = settings.currency;

  const primary = snap.accounts.find((a) => a.isPrimary) ?? snap.accounts[0];
  // When editing, the form starts from the saved payment.
  const existing = editId ? snap.transactions.find((t) => t.id === editId) : undefined;
  // One Split per friend, so a split with several friends gives several here.
  const existingShares = existing ? snap.splits.filter((sp) => sp.transactionId === existing.id) : [];
  const existingSplit = existingShares[0];
  const bill = billPayment ? snap.planned.find((p) => p.id === billPayment.plannedId) : undefined;
  const [when, setWhen] = useState(() => {
    if (existing) return new Date(`${existing.occurredOn}T${existing.occurredTime}:00`);
    const now = new Date();
    if (prefill) {
      const [y, m, d] = prefill.dateOn.split('-').map(Number);
      now.setFullYear(y, m - 1, d);
    }
    return now;
  });
  const { ask, dialog } = useConfirm();
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const [popup, setPopup] = useState<Picker>(startSplit && !editId ? 'people' : null);
  const [padOpen, setPadOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(existing?.type === 'income' ? 'income' : bill?.type === 'income' ? 'income' : prefill?.kind ?? 'expense');
  // Lend and borrow only exist for new entries. A loan is money between an account and a friend, never spending.
  const [loan, setLoan] = useState<'lent' | 'borrowed' | null>(null);
  const [raw, setRaw] = useState(() => {
    if (existing?.origCurrency && existing.origAmountMinor != null) {
      return String(fromMinor(existing.origAmountMinor, existing.origCurrency as CurrencyCode));
    }
    if (existing) return String(fromMinor(existing.amountMinor, currency));
    if (bill && billPayment) return String(fromMinor(billPayment.remainingMinor, bill.currency));
    return prefill ? String(fromMinor(prefill.amountMinor, currency)) : '';
  });
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? prefill?.categoryId ?? null);
  const [title, setTitle] = useState(existing?.title ?? prefill?.title ?? bill?.title ?? '');
  const [accountId, setAccountId] = useState<string | undefined>(existing?.accountId ?? (bill && snap.accounts.some((a) => a.id === bill.accountId) ? bill.accountId : primary?.id));
  // The currency of the amount typed. It follows the account unless chosen, and a different one is a foreign payment.
  const accountCur: CurrencyCode = snap.accounts.find((a) => a.id === accountId)?.currency ?? currency;
  const [chosenCur, setChosenCur] = useState<CurrencyCode | null>((existing?.origCurrency as CurrencyCode | null | undefined) ?? bill?.currency ?? null);
  const entryCur: CurrencyCode = chosenCur ?? accountCur;
  const foreign = entryCur !== accountCur;
  const fxState = useFxRate(
    entryCur,
    accountCur,
    existing?.origCurrency === entryCur && existing.fxRate && existing.fxRateOn
      ? { rate: existing.fxRate, rateOn: existing.fxRateOn, source: existing.fxSource ?? 'reference' }
      : undefined,
  );
  // friendId is the one person of a loan. friendIds are the friends an expense is split with.
  const [friendId, setFriendId] = useState<string | null>(null);
  const [friendIds, setFriendIds] = useState<string[]>(() =>
    existingShares.length > 0 ? existingShares.map((sp) => sp.friendId) : prefill?.friendId ? [prefill.friendId] : [],
  );
  // Who paid. null means you did. A friend who paid for you means your expense without a wallet payment.
  const [payerId, setPayerId] = useState<string | null>(existing?.paidByFriendId ?? null);
  const [mode, setMode] = useState<SplitMode>(existingSplit && existingSplit.mode !== 'equal' ? 'unequal' : startSplit && !editId ? 'unequal' : 'equal');
  // What each friend owes when the split is not equal, keyed by friend id.
  const [friendParts, setFriendParts] = useState<Record<string, string>>(() =>
    existingSplit && existingSplit.mode !== 'equal'
      ? Object.fromEntries(existingShares.map((sp) => [sp.friendId, String(fromMinor(sp.friendShareMinor, currency))]))
      : {},
  );
  const [tagIds, setTagIds] = useState<string[]>(() =>
    existing ? snap.transactionTags.filter((l) => l.transactionId === existing.id).map((l) => l.tagId) : [],
  );
  const [newTag, setNewTag] = useState<string | null>(null); // null when the new-tag field is closed
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Fields the user chose themselves. Title memory never overwrites these.
  const touched = useRef({ category: false, account: false, friend: false });

  // New payments only: typing a known title fills the category, account and split friend that are still untouched.
  const onTitleChange = (text: string) => {
    setTitle(text);
    if (editId || loan) return;
    const hit = suggestFromTitle(text, snap.transactions, snap.splits);
    if (!hit) return;
    const t = touched.current;
    if (!t.category && categoryId === null && hit.categoryId) {
      const k = snap.categories.find((x) => x.id === hit.categoryId);
      if (k && k.kind === kind) setCategoryId(k.id);
    }
    if (!t.account && hit.accountId && snap.accounts.some((a) => a.id === hit.accountId)) setAccountId(hit.accountId);
    if (!t.friend && friendIds.length === 0 && kind === 'expense') {
      const known = hit.friendIds.filter((id) => snap.friends.some((f) => f.id === id)).slice(0, MAX_SPLIT_FRIENDS);
      if (known.length > 0) setFriendIds(known);
    }
  };

  // Nothing has been typed yet, so leaving needs no confirmation.
  const dirty = !existing && (raw !== '' || title !== '' || categoryId !== null || friendId !== null || friendIds.length > 0 || payerId !== null);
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
      if (decimalsOf(entryCur) === 0 || raw.includes('.')) return;
      return setRaw((r) => (r === '' ? '0.' : r + '.'));
    }
    const dot = raw.indexOf('.');
    if (dot >= 0 && raw.length - dot > decimalsOf(entryCur)) return;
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

  // The split the form describes, or undefined when there is none or an amount is missing.
  const buildSplit = (): SplitSpec | undefined => {
    if (friendIds.length === 0) return undefined;
    if (mode === 'equal') return { mode: 'equal', friends: friendIds.map((id) => ({ friendId: id, weight: 0 })) };
    const friends: { friendId: string; weight: number }[] = [];
    for (const id of friendIds) {
      const v = parseAmount(friendParts[id] ?? '');
      if (v === null || v <= 0) return undefined;
      friends.push({ friendId: id, weight: toMinor(v, currency) });
    }
    return { mode: 'unequal', friends };
  };

  // Your share and each friend's share as they would be saved, for the line under the split choices.
  let preview: string | null = null;
  if (hasAmount && amount !== null && friendIds.length > 0 && payerId === null && kind === 'expense') {
    const spec = buildSplit();
    if (spec) {
      try {
        const r = splitFromSpec(spec, toMinor(amount, entryCur));
        preview = `You ${formatMoney(r.yourShareMinor, currency)}${r.shares.map((sh) => ` · ${nameOf(sh.friendId)} ${formatMoney(sh.shareMinor, currency)}`).join('')}`;
      } catch (e) {
        preview = e instanceof Error ? e.message : null;
      }
    }
  }

  const doSave = async () => {
    setError(null);
    if (!hasAmount || amount === null) return setError('Enter an amount to save.');
    if (!accountId) return setError('Add an account first.');
    const amountMinor = toMinor(amount, entryCur);
    if (loan) {
      if (foreign) return setError('A loan has to be in the account currency.');
      if (!friendId) return setError('Pick the person.');
      if (toIsoDate(when) > todayIso()) return setError('A loan cannot be dated in the future.');
      setSaving(true);
      try {
        const name = nameOf(friendId) ?? '';
        await createFriendPayment({
          friendId,
          accountId,
          amountMinor,
          occurredOn: toIsoDate(when),
          note: title.trim() || (loan === 'lent' ? `Lent to ${name}` : `Borrowed from ${name}`),
          direction: loan,
        });
        await refresh();
        onClose();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save.');
      } finally {
        setSaving(false);
      }
      return;
    }
    if (kind === 'expense' && !payerId && friendIds.length > MAX_SPLIT_FRIENDS) {
      return setError(`A split can include up to ${MAX_SPLIT_FRIENDS} friends.`);
    }
    const split = kind === 'expense' && !payerId ? buildSplit() : undefined;
    if (kind === 'expense' && !payerId && friendIds.length > 0 && !split) {
      return setError('Enter what each friend owes.');
    }
    if (foreign) {
      if (friendIds.length > 0 && kind === 'expense' && !payerId) return setError("Splits in another currency aren't supported yet.");
      if (!fxState.fx) return setError('Enter the exchange rate first.');
    }
    let applied: number | undefined;
    if (billPayment && bill && !editId) {
      if (entryCur !== bill.currency) return setError(`Pay this bill in ${bill.currency}.`);
      applied = Math.min(amountMinor, billPayment.remainingMinor);
    }
    const input: NewTransaction = {
      type: kind,
      amountMinor: foreign ? 0 : amountMinor,
      currency: accountCur,
      fx:
        foreign && fxState.fx
          ? { origAmountMinor: amountMinor, origCurrency: entryCur, rate: fxState.fx.rate, rateOn: fxState.fx.rateOn, source: fxState.fx.source }
          : undefined,
      bill: applied !== undefined && billPayment ? { plannedId: billPayment.plannedId, appliedMinor: applied } : undefined,
      accountId,
      categoryId,
      title,
      occurredOn: toIsoDate(when),
      occurredTime: hhmm(when),
      split,
      paidByFriendId: kind === 'expense' ? payerId : null,
      tagIds,
    };
    setSaving(true);
    try {
      if (editId) await updateTransaction(editId, input);
      else if (input.occurredOn > todayIso()) {
        // A future date is saved as a planned item, which stays out of the ledger until it is posted.
        await createPlanned({
          type: kind,
          amountMinor,
          currency: entryCur,
          accountId,
          categoryId,
          title,
          dueOn: input.occurredOn,
          split,
          paidByFriendId: kind === 'expense' ? payerId : null,
          remind: null,
          remindDays: null,
        });
      } else await createTransaction(input);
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
    // Moving a payment into the future is blocked. A payment already dated in the future can still be edited.
    if (editId && toIsoDate(when) > todayIso() && toIsoDate(when) > (existing?.occurredOn ?? '')) {
      return setError('Future dates go in Upcoming.');
    }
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
      discardTitle="Discard this payment?"
      footer={
        <View style={{ gap: space.s1 }}>
          <Button label={saving ? 'Saving…' : 'Save'} wide disabled={saving || !hasAmount || (foreign && kind === 'expense' && payerId === null && friendIds.length > 0)} onPress={save} />
          {editId ? <Button label="Delete payment" variant="ghost" wide onPress={remove} /> : null}
        </View>
      }
    >
      <View style={{ flex: 1 }}>
        {dialog}
        <ScrollView contentContainerStyle={{ paddingBottom: space.s2 }} keyboardShouldPersistTaps="handled">
          <View style={{ paddingHorizontal: space.screen, marginTop: space.s2 }}>
            <Segmented<Top>
              options={
                editId
                  ? [
                      { value: 'expense', label: 'Expense' },
                      { value: 'income', label: 'Income' },
                    ]
                  : [
                      { value: 'expense', label: 'Expense' },
                      { value: 'income', label: 'Income' },
                      { value: 'lent', label: 'Lend' },
                      { value: 'borrowed', label: 'Borrow' },
                    ]
              }
              value={loan ?? kind}
              onChange={(k) => {
                setCategoryId(null);
                setFriendId(null);
                setPayerId(null);
                if (k === 'lent' || k === 'borrowed') return setLoan(k);
                setLoan(null);
                setKind(k);
              }}
            />
          </View>

          <Pressable accessibilityRole="button" accessibilityLabel="Amount" onPress={openPad}>
            <Text style={[styles.amount, { color: padOpen ? c.accent : c.text }]} numberOfLines={1} adjustsFontSizeToFit>
              <Text style={[styles.amountCur, { color: c.text2 }]}>{CURRENCY_INFO[entryCur].symbol}</Text>
              {raw === '' ? '0' : raw}
            </Text>
          </Pressable>
          {!padOpen ? <Caption>Tap the amount to enter it.</Caption> : null}
          {prefill?.notice ? (
            <View style={{ paddingHorizontal: space.screen }}>
              <Caption>{prefill.notice}</Caption>
            </View>
          ) : null}
          {error ? (
            <Text style={[type.caption, { color: c.negative, textAlign: 'right', paddingHorizontal: space.screen }]}>{error}</Text>
          ) : null}
          {loan ? null : (
            <View style={{ paddingHorizontal: space.screen, gap: space.s1, marginTop: space.s1 }}>
              <View style={styles.row}>
                {CURRENCY_CODES.map((cc) => (
                  <Chip
                    key={cc}
                    label={cc}
                    selected={entryCur === cc}
                    onPress={() => {
                      setChosenCur(cc === accountCur ? null : cc);
                      if (decimalsOf(cc) === 0) setRaw((r) => r.split('.')[0]);
                    }}
                  />
                ))}
              </View>
              <FxRateBlock state={fxState} from={entryCur} to={accountCur} amountMinor={hasAmount && amount !== null ? toMinor(amount, entryCur) : null} />
              {foreign && kind === 'expense' && payerId === null && friendIds.length > 0 ? (
                <Caption tone="neg">Splits in another currency aren't supported yet.</Caption>
              ) : null}
            </View>
          )}

          <View style={styles.fields}>
            <Field
              placeholder="Name this payment"
              accessibilityLabel="Title"
              value={title}
              onChangeText={onTitleChange}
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
                maximumDate={editId && picker === 'date' ? new Date() : undefined}
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={onPicked}
              />
            ) : null}

            {loan ? (
              <ChoiceRow
                label={loan === 'lent' ? 'Lent to' : 'Borrowed from'}
                value={nameOf(friendId) ?? 'Pick a person'}
                icon="user"
                onPress={() => {
                  closePad();
                  setPopup('split');
                }}
              />
            ) : null}

            {loan ? null : (
            <ChoiceRow
              label="Category"
              value={categoryName?.name ?? 'No category'}
              icon={(categoryName?.icon as IconName) ?? 'tag'}
              onPress={() => {
                closePad();
                setPopup('category');
              }}
            />
            )}

            {!loan && kind === 'expense' && snap.friends.length > 0 ? (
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

            <View style={[{ gap: space.s1 }, loan ? { display: 'none' } : null]}>
              <Caption>Tags</Caption>
              <View style={styles.row}>
                {snap.tags.map((t) => (
                  <Chip
                    key={t.id}
                    label={t.name}
                    selected={tagIds.includes(t.id)}
                    onPress={() => setTagIds((cur) => (cur.includes(t.id) ? cur.filter((x) => x !== t.id) : [...cur, t.id]))}
                  />
                ))}
                <Chip label="+ New tag" selected={false} onPress={() => setNewTag('')} />
              </View>
              {newTag !== null ? (
                <Field
                  placeholder="Tag name"
                  accessibilityLabel="New tag name"
                  value={newTag}
                  onChangeText={setNewTag}
                  returnKeyType="done"
                  onSubmitEditing={async () => {
                    const name = newTag.trim();
                    if (!name) return setNewTag(null);
                    try {
                      const existingTag = snap.tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
                      const tag = existingTag ?? (await createTag(name));
                      await refresh();
                      setTagIds((cur) => (cur.includes(tag.id) ? cur : [...cur, tag.id]));
                      setNewTag(null);
                    } catch (e) {
                      setError(e instanceof Error ? e.message : 'Could not add the tag.');
                    }
                  }}
                />
              ) : null}
            </View>

            {payerId === null ? (
              <View style={{ gap: space.s1 }}>
                <Caption>Account</Caption>
                <View style={styles.row}>
                  {snap.accounts.filter((a) => !a.archived || a.id === accountId).map((a) => (
                    <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => {
                      touched.current.account = true;
                      setAccountId(a.id);
                    }} />
                  ))}
                </View>
              </View>
            ) : (
              <Caption>{`${nameOf(payerId)} paid. Nothing leaves your wallet, and this counts as your expense.`}</Caption>
            )}

            {!loan && kind === 'expense' && snap.friends.length > 0 && payerId === null ? (
              <View style={{ gap: space.s1 }}>
                <ChoiceRow
                  label="Split with"
                  value={
                    friendIds.length === 0
                      ? 'No one'
                      : friendIds.length <= 2
                        ? friendIds.map((id) => nameOf(id)).join(', ')
                        : `${nameOf(friendIds[0])} and ${friendIds.length - 1} more`
                  }
                  icon="users"
                  onPress={() => {
                    closePad();
                    setPopup('people');
                  }}
                />
                {snap.groups.length > 0 ? (
                  <View style={styles.row}>
                    {snap.groups.map((g) => (
                      <Chip
                        key={g.id}
                        label={g.name}
                        selected={g.friendIds.length > 0 && g.friendIds.every((id) => friendIds.includes(id)) && g.friendIds.length === friendIds.length}
                        onPress={() => {
                          touched.current.friend = true;
                          setFriendIds(g.friendIds.filter((id) => snap.friends.some((f) => f.id === id)).slice(0, MAX_SPLIT_FRIENDS));
                        }}
                      />
                    ))}
                  </View>
                ) : null}
                {friendIds.length > 0 ? (
                  <View style={{ gap: space.s1, marginTop: space.s1 }}>
                    <Segmented<SplitMode>
                      options={[
                        { value: 'equal', label: 'Split equally' },
                        { value: 'unequal', label: friendIds.length > 1 ? 'Their parts' : 'Their part' },
                      ]}
                      value={mode}
                      onChange={setMode}
                    />
                    {mode === 'unequal'
                      ? friendIds.map((id) => (
                          <Field
                            key={id}
                            placeholder={`Amount ${nameOf(id)} owes`}
                            accessibilityLabel={`Amount ${nameOf(id)} owes`}
                            keyboardType="decimal-pad"
                            value={friendParts[id] ?? ''}
                            onChangeText={(t) => setFriendParts((cur) => ({ ...cur, [id]: t }))}
                            onFocus={closePad}
                          />
                        ))
                      : null}
                    {preview ? <Caption>{preview}</Caption> : null}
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
          onSelect={(id) => {
            touched.current.category = true;
            setCategoryId(id || null);
          }}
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
          title={loan === 'lent' ? 'Lent to' : 'Borrowed from'}
          options={[{ id: '', label: 'No one', icon: 'slash' }, ...friendOptions]}
          selectedId={friendId ?? ''}
          onSelect={(id) => {
            touched.current.friend = true;
            setFriendId(id || null);
          }}
          onClose={() => setPopup(null)}
          footer={<Button label="Add person" variant="secondary" wide icon="plus" onPress={() => setPopup('addPerson')} />}
        />
      ) : null}
      {popup === 'people' ? (
        <SplitPeoplePopup
          selectedIds={friendIds}
          onChange={(ids) => {
            touched.current.friend = true;
            setFriendIds(ids);
          }}
          onClose={() => setPopup(null)}
          onAddPerson={() => setPopup('addPerson')}
        />
      ) : null}
      {popup === 'addPerson' ? (
        <AddPersonPopup
          onCreated={(id) => {
            setPopup(null);
            touched.current.friend = true;
            if (loan) setFriendId(id);
            else setFriendIds((cur) => (cur.includes(id) || cur.length >= MAX_SPLIT_FRIENDS ? cur : [...cur, id]));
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
    fontVariant: ['tabular-nums'],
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
