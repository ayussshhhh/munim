import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useConfirm } from '../components/ConfirmDialog';
import { useToast, type ToastAction } from '../components/Toast';
import { AddPersonPopup, CategoryPopup } from '../components/Pickers';
import { DateField } from '../components/DateField';
import { SplitPeoplePopup } from '../components/SplitPeoplePopup';
import { Amount, Button, Caption, Chip, EmptyState, Field, ListRow, Overlay, Segmented, SectionLabel } from '../components/ui';
import {
  createPlanned,
  deletePlanned,
  pausePlanned,
  postPlanned,
  resumePlanned,
  skipPlanned,
  stopRepeat,
  updatePlanned,
} from '../data/repository';
import type { NewPlanned } from '../data/repository';
import { latestUndoId, undoIfLatest } from '../data/history';
import { ensureFreshRate } from '../data/fxRates';
import { billProgress } from '../domain/billPayments';
import { MAX_SPLIT_FRIENDS } from '../domain/splits';
import { longDate, todayIso } from '../domain/dates';
import { formatMoney, fromMinor, parseAmount, toMinor } from '../domain/money';
import { dueLabel, filterPlanned, isOverdue, plannedTotals, postDateFor, upcomingSplit, type PlannedFilter } from '../domain/planned';
import type { CategoryKind, PlannedItem, PlannedRepeat, SplitMode, TransactionType } from '../domain/types';
import { useStore } from '../state/store';
import { space } from '../theme/tokens';

// Every pending item is listed, however far out it is due. Home uses a 7-day horizon instead.
const LIST_HORIZON_DAYS = 36500;

export type Mode = { kind: 'list' } | { kind: 'edit'; id?: string };

const TYPE_OPTIONS: { value: TransactionType; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];

const REPEAT_OPTIONS: { value: PlannedRepeat; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function isIsoDate(s: string): boolean {
  if (!ISO.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function UpcomingScreen({ onClose, start }: { onClose: () => void; start?: Mode }) {
  const [mode, setMode] = useState<Mode>(start ?? { kind: 'list' });
  if (mode.kind === 'edit') return <PlannedEditor key={mode.id ?? 'new'} id={mode.id} onBack={() => setMode({ kind: 'list' })} />;
  return <PlannedList onClose={onClose} onAdd={() => setMode({ kind: 'edit' })} onEdit={(id) => setMode({ kind: 'edit', id })} />;
}

const FILTERS: { value: PlannedFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'out', label: 'Out' },
  { value: 'in', label: 'In' },
];

function PlannedList({ onClose, onAdd, onEdit }: { onClose: () => void; onAdd: () => void; onEdit: (id: string) => void }) {
  return (
    <Overlay title="Upcoming" onClose={onClose} footer={<Button label="Add upcoming" wide icon="plus" onPress={onAdd} />}>
      <ScrollView contentContainerStyle={{ paddingBottom: space.s2 }}>
        <PlannedListBody onEdit={onEdit} />
      </ScrollView>
    </Overlay>
  );
}

// The overdue and upcoming rows without the page chrome, so Plan can show them inline.
// Post and Skip run here. The confirm dialog renders inside this body. Must sit inside a scroll view when used on its own.
export function PlannedListBody({ onEdit }: { onEdit: (id: string) => void }) {
  const { snap, settings, refresh } = useStore();
  const toast = useToast();
  const { ask, dialog } = useConfirm();
  const busy = useRef(false);
  const [filter, setFilter] = useState<PlannedFilter>('all');
  const today = todayIso();
  // Totals always use every pending item. The list below follows the filter.
  const pending = snap.planned.filter((p) => p.status === 'planned');
  const totals = plannedTotals(pending, settings.currency);
  const { overdue, upcoming } = upcomingSplit(filterPlanned(pending, filter), today, LIST_HORIZON_DAYS);
  const oneOffs = upcoming.filter((p) => p.repeatEvery === 'none');
  const recurring = upcoming.filter((p) => p.repeatEvery !== 'none');
  const paused = filterPlanned(pending, filter).filter((p) => p.repeatPaused);
  const nothing = pending.length === 0;

  // Undo for the change just made. Refused by undoIfLatest when anything else changed since.
  const undoAction = (hid: number | null): ToastAction => ({
    label: 'Undo',
    onPress: async () => {
      try {
        const ok = hid !== null && (await undoIfLatest(hid));
        await refresh();
        if (!ok) toast.show("Can't undo: something else changed since.", 'error');
      } catch (e) {
        toast.show(e instanceof Error ? e.message : 'Something went wrong.', 'error');
      }
    },
  });

  // Runs one write with a double-tap guard, refreshes the data, and shows a toast with Undo.
  const act = async (done: string, write: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await write();
      const hid = await latestUndoId();
      await refresh();
      toast.show(done, 'neutral', undoAction(hid));
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Something went wrong.', 'error');
    } finally {
      busy.current = false;
    }
  };

  const post = (p: PlannedItem) =>
    act('Posted', async () => {
      const accountCur = snap.accounts.find((a) => a.id === p.accountId)?.currency;
      let fx;
      if (accountCur && accountCur !== p.currency) {
        const r = await ensureFreshRate(p.currency, accountCur);
        if (!r) throw new Error('Enter the exchange rate first');
        fx = { origAmountMinor: billProgress(p).remainingMinor, origCurrency: p.currency, rate: r.rate, rateOn: r.rateOn, source: r.source };
      }
      return postPlanned(p.id, postDateFor(p, settings.postOn, today), '00:00', fx);
    });
  const skip = (p: PlannedItem) => act('Skipped', () => skipPlanned(p.id));
  const pause = (p: PlannedItem) => act('Paused', () => pausePlanned(p.id));
  const resume = (p: PlannedItem) => act('Resumed', () => resumePlanned(p.id));
  const stop = (p: PlannedItem) => act('Stopped repeating', () => stopRepeat(p.id));

  const renderItem = (p: PlannedItem, first: boolean) => {
    const sign = p.type === 'income' ? 1 : p.type === 'expense' ? -1 : 0;
    const categoryName = snap.categories.find((k) => k.id === p.categoryId)?.name;
    const repeating = p.repeatEvery !== 'none';
    return (
      <View key={p.id}>
        <ListRow
          first={first}
          title={p.title || categoryName || 'Upcoming item'}
          caption={`${longDate(p.dueOn)} · ${dueLabel(p.dueOn, today)}`}
          captionTone={isOverdue(p, today) ? 'warning' : undefined}
          onPress={() => onEdit(p.id)}
          end={
            <Amount
              minor={sign === 0 ? p.amountMinor : sign * p.amountMinor}
              currency={p.currency}
              signed={sign !== 0}
              tone={sign > 0 ? 'pos' : 'default'}
            />
          }
        />
        {repeating ? (
          <View style={styles.pad}>
            <Caption>{`${p.repeatPaused ? 'Paused · ' : ''}Repeats ${p.repeatEvery}`}</Caption>
          </View>
        ) : null}
        <View style={styles.actions}>
          {p.repeatPaused ? null : (
            <Button
              label="Post"
              variant="secondary"
              onPress={() =>
                ask({
                  title: 'Post this item?',
                  body: `${formatMoney(p.amountMinor, p.currency)} will be recorded on ${longDate(postDateFor(p, settings.postOn, today))}.${repeating ? ' The next occurrence is then scheduled.' : ''}`,
                  confirmLabel: 'Post',
                  altLabel: 'Skip',
                  onAlt: () => skip(p),
                  onConfirm: () => post(p),
                })
              }
            />
          )}
          {p.repeatPaused ? null : (
            <Button
              label="Skip"
              variant="ghost"
              onPress={() =>
                ask({
                  title: 'Skip this item?',
                  body: 'It will not be posted to your ledger.',
                  confirmLabel: 'Skip',
                  onConfirm: () => skip(p),
                })
              }
            />
          )}
          {repeating ? (
            p.repeatPaused ? (
              <Button label="Resume" variant="secondary" onPress={() => resume(p)} />
            ) : (
              <Button label="Pause" variant="ghost" onPress={() => pause(p)} />
            )
          ) : null}
          {repeating ? (
            <Button
              label="Stop"
              variant="ghost"
              onPress={() =>
                ask({
                  title: 'Stop repeating?',
                  body: 'Later occurrences will not be created. This item stays as a one-off.',
                  confirmLabel: 'Stop',
                  onConfirm: () => stop(p),
                })
              }
            />
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <View>
      {dialog}
      {pending.length > 0 ? (
        <View style={styles.summary}>
          <Caption>
            {`Out ${formatMoney(totals.outMinor, settings.currency)} · In ${formatMoney(totals.inMinor, settings.currency)} · ${totals.count} ${totals.count === 1 ? 'item' : 'items'}`}
          </Caption>
          {totals.otherCurrencyCount > 0 ? (
            <Caption>{`${totals.otherCurrencyCount} in other currencies not included`}</Caption>
          ) : null}
          <View style={styles.chips}>
            {FILTERS.map((f) => (
              <Chip key={f.value} label={f.label} selected={filter === f.value} onPress={() => setFilter(f.value)} />
            ))}
          </View>
        </View>
      ) : null}
      {nothing ? (
        <EmptyState
          title="Nothing planned"
          body="Add a bill or an expected payment. It stays out of your balances until you post it."
        />
      ) : (
        <>
          <SectionLabel style={{ marginTop: space.s2 }}>Overdue</SectionLabel>
          {overdue.length === 0 ? (
            <View style={styles.pad}>
              <Caption>Nothing overdue.</Caption>
            </View>
          ) : (
            overdue.map((p, i) => renderItem(p, i === 0))
          )}
          <SectionLabel style={{ marginTop: space.s4 }}>Upcoming</SectionLabel>
          {oneOffs.length === 0 ? (
            <View style={styles.pad}>
              <Caption>No one-off items planned.</Caption>
            </View>
          ) : (
            oneOffs.map((p, i) => renderItem(p, i === 0))
          )}
          <SectionLabel style={{ marginTop: space.s4 }}>Recurring</SectionLabel>
          {recurring.length === 0 ? (
            <View style={styles.pad}>
              <Caption>No recurring items planned.</Caption>
            </View>
          ) : (
            recurring.map((p, i) => renderItem(p, i === 0))
          )}
          {paused.length > 0 ? (
            <>
              <SectionLabel style={{ marginTop: space.s4 }}>Paused</SectionLabel>
              {paused.map((p, i) => renderItem(p, i === 0))}
            </>
          ) : null}
        </>
      )}
    </View>
  );
}

function PlannedEditor({ id, onBack }: { id?: string; onBack: () => void }) {
  const { snap, settings, refresh } = useStore();
  const toast = useToast();
  const { ask, dialog } = useConfirm();
  const existing = id ? snap.planned.find((p) => p.id === id) : undefined;
  const currency = existing?.currency ?? settings.currency;

  const [type, setType] = useState<TransactionType>(existing?.type ?? 'expense');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [raw, setRaw] = useState(existing ? String(fromMinor(existing.amountMinor, currency)) : '');
  const [dueOn, setDueOn] = useState(existing?.dueOn ?? todayIso());
  const [repeat, setRepeat] = useState<PlannedRepeat>(existing?.repeatEvery ?? 'none');
  const [untilRaw, setUntilRaw] = useState(existing?.repeatUntil ?? '');
  const [accountId, setAccountId] = useState<string | undefined>(
    existing?.accountId ?? snap.accounts.find((a) => a.isPrimary)?.id ?? snap.accounts[0]?.id,
  );
  const [toAccountId, setToAccountId] = useState<string | null>(existing?.toAccountId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [picking, setPicking] = useState(false);
  const existingShares = existing ? snap.plannedSplits.filter((s) => s.plannedId === existing.id) : [];
  const existingSplit = existingShares[0];
  // A split with several friends is made in the add form. This editor keeps it as it is instead of cutting it to one friend.
  const multiShares = existingShares.length > 1 ? existingShares : null;
  const [payerId, setPayerId] = useState<string | null>(existing?.paidByFriendId ?? null);
  const [friendIds, setFriendIds] = useState<string[]>(existingShares.map((s) => s.friendId));
  const [peopleOpen, setPeopleOpen] = useState<'pick' | 'add' | null>(null);
  // The one person of a single-friend split. Null when there are none or several.
  const friendId = friendIds.length === 1 ? friendIds[0] : null;
  const [mode, setMode] = useState<SplitMode>(existingSplit?.mode === 'unequal' ? 'unequal' : 'equal');
  const [friendPart, setFriendPart] = useState(
    existingSplit?.mode === 'unequal' ? String(fromMinor(existingSplit.friendShareMinor, currency)) : '',
  );
  const [remind, setRemind] = useState<boolean | null>(existing?.remind ?? null);
  const [remindDaysRaw, setRemindDaysRaw] = useState(existing?.remindDays == null ? '' : String(existing.remindDays));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setError(null);
    try {
      const amount = parseAmount(raw);
      if (amount === null || amount <= 0) throw new Error('Enter an amount above zero.');
      if (!accountId) throw new Error('Add an account first.');
      if (!isIsoDate(dueOn)) throw new Error('Enter the due date as YYYY-MM-DD.');
      const until = untilRaw.trim();
      if (repeat !== 'none' && until && !isIsoDate(until)) throw new Error('Enter the end date as YYYY-MM-DD.');
      // Splits and friend payers only apply to expenses. A friend who paid means no split.
      const sameSet =
        !!multiShares && friendIds.length === multiShares.length && multiShares.every((sh) => friendIds.includes(sh.friendId));
      const keepSplit = !!multiShares && sameSet && type === 'expense' && payerId === null && toMinor(amount, currency) === existing?.amountMinor;
      const split =
        type === 'expense' && multiShares && sameSet && payerId === null
          ? {
              // Shares and percent are re-sent as minor-unit weights ('shares'), so the saved split is unchanged.
              mode: multiShares[0].mode === 'percent' ? 'shares' : multiShares[0].mode,
              yourWeight: multiShares[0].mode === 'equal' ? undefined : multiShares[0].yourShareMinor,
              friends: multiShares.map((sh) => ({ friendId: sh.friendId, weight: multiShares[0].mode === 'equal' ? 0 : sh.friendShareMinor })),
            }
          : type === 'expense' && friendIds.length > 1 && payerId === null
          ? { mode: 'equal' as SplitMode, friends: friendIds.map((id) => ({ friendId: id, weight: 0 })) }
          : type === 'expense' && friendId && payerId === null
          ? {
              friendId,
              mode,
              friendPartMinor: mode === 'unequal' ? toMinor(parseAmount(friendPart) ?? -1, currency) : undefined,
            }
          : undefined;
      const input: NewPlanned = {
        split,
        paidByFriendId: type === 'expense' ? payerId : null,
        type,
        amountMinor: toMinor(amount, currency),
        currency,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : null,
        categoryId: type === 'transfer' ? null : categoryId,
        title,
        // The editor has no note field. Passing the existing note keeps it on update.
        note: existing?.note,
        dueOn,
        repeatEvery: repeat,
        repeatUntil: repeat !== 'none' && until ? until : null,
        remind,
        remindDays: remindDaysRaw.trim() === '' ? null : Math.min(30, Math.max(0, Math.round(Number(remindDaysRaw)) || 0)),
      };
      setSaving(true);
      if (existing) await updatePlanned(existing.id, input, keepSplit);
      else await createPlanned(input);
      await refresh();
      onBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setSaving(false);
    }
  };

  // Deletes only this occurrence. No next occurrence is created, so the series ends.
  const removeSeries = () => {
    if (!existing) return;
    ask({
      title: 'Delete this repeating item?',
      body: 'This occurrence is removed and no later ones are created, so the series ends. Posted transactions are not changed.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        try {
          await deletePlanned(existing.id);
          await refresh();
          onBack();
        } catch (e) {
          toast.show(e instanceof Error ? e.message : 'Could not delete the item.', 'error');
        }
      },
    });
  };

  // Archive for a repeating series pauses it. Restore resumes it.
  const archiveSeries = async () => {
    if (!existing) return;
    try {
      if (existing.repeatPaused) await resumePlanned(existing.id);
      else await pausePlanned(existing.id);
      await refresh();
      onBack();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not update the series.', 'error');
    }
  };

  return (
    <Overlay
      title={existing ? 'Edit upcoming' : 'Add upcoming'}
      onClose={onBack}
      instantBack
      footer={
        <View style={{ gap: space.s1 }}>
          <Button label={saving ? 'Saving…' : 'Save'} wide disabled={saving} onPress={save} />
          {existing && existing.repeatEvery !== 'none' ? (
            <Button label={existing.repeatPaused ? 'Restore' : 'Archive'} variant="secondary" wide onPress={archiveSeries} />
          ) : null}
          {existing && existing.repeatEvery !== 'none' ? (
            <Button label="Delete series" variant="ghost" wide onPress={removeSeries} />
          ) : null}
        </View>
      }
    >
      {dialog}
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <Segmented<TransactionType>
          options={TYPE_OPTIONS}
          value={type}
          onChange={(t) => {
            if (t !== type) {
              setType(t);
              setCategoryId(null);
              setPayerId(null);
              setFriendIds([]);
            }
          }}
        />
        <Field placeholder="Name, e.g. Rent" accessibilityLabel="Title" value={title} onChangeText={setTitle} />
        <Field
          label={`Amount (${currency})`}
          accessibilityLabel="Amount"
          keyboardType="decimal-pad"
          value={raw}
          onChangeText={setRaw}
        />
        <DateField label="Due date" value={dueOn} onChange={setDueOn} />
        <View style={{ gap: space.s1 }}>
          <Caption>Repeat</Caption>
          <Segmented<PlannedRepeat> options={REPEAT_OPTIONS} value={repeat} onChange={setRepeat} />
        </View>
        {repeat !== 'none' ? (
          <DateField label="Ends on" value={untilRaw} onChange={setUntilRaw} placeholder="No end date" clearable accessibilityLabel="Repeat end date" />
        ) : null}
        <View style={{ gap: space.s1 }}>
          <Caption>Reminder</Caption>
          <Segmented<'default' | 'on' | 'off'>
            options={[
              { value: 'default', label: 'Default' },
              { value: 'on', label: 'On' },
              { value: 'off', label: 'Off' },
            ]}
            value={remind === null ? 'default' : remind ? 'on' : 'off'}
            onChange={(m) => setRemind(m === 'default' ? null : m === 'on')}
          />
          <Field
            label="Days before (0 to 30, blank = default)"
            accessibilityLabel="Reminder days before"
            keyboardType="number-pad"
            value={remindDaysRaw}
            onChangeText={setRemindDaysRaw}
          />
        </View>
        {type !== 'transfer' ? (
          <View style={{ gap: space.s1 }}>
            <Caption>Category</Caption>
            <View style={styles.chips}>
              <Chip label={snap.categories.find((k) => k.id === categoryId)?.name ?? 'No category'} selected onPress={() => setPicking(true)} />
            </View>
          </View>
        ) : null}
        <View style={{ gap: space.s1 }}>
          <Caption>{type === 'transfer' ? 'From account' : 'Account'}</Caption>
          <View style={styles.chips}>
            {snap.accounts.map((a) => (
              <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
            ))}
          </View>
        </View>
        {type === 'transfer' ? (
          <View style={{ gap: space.s1 }}>
            <Caption>To account</Caption>
            <View style={styles.chips}>
              {snap.accounts
                .filter((a) => a.id !== accountId)
                .map((a) => (
                  <Chip key={a.id} label={a.name} selected={toAccountId === a.id} onPress={() => setToAccountId(a.id)} />
                ))}
            </View>
          </View>
        ) : null}
        {type === 'expense' && snap.friends.length > 0 ? (
          <View style={{ gap: space.s2 }}>
            <View style={{ gap: space.s1 }}>
              <Caption>Paid by</Caption>
              <View style={styles.chips}>
                <Chip label="Me" selected={payerId === null} onPress={() => setPayerId(null)} />
                {snap.friends.map((f) => (
                  <Chip
                    key={f.id}
                    label={f.name}
                    selected={payerId === f.id}
                    onPress={() => {
                      setPayerId(f.id);
                      setFriendIds([]);
                    }}
                  />
                ))}
              </View>
            </View>
            {payerId === null ? (
              <View style={{ gap: space.s1 }}>
                <Caption>Split with</Caption>
                <View style={styles.chips}>
                  <Chip label="No one" selected={friendIds.length === 0} onPress={() => setFriendIds([])} />
                  {snap.friends.map((f) => (
                    <Chip key={f.id} label={f.name} selected={friendId === f.id} onPress={() => setFriendIds([f.id])} />
                  ))}
                  <Chip
                    label={friendIds.length > 1 ? `${friendIds.length} people` : 'Several people'}
                    selected={friendIds.length > 1}
                    onPress={() => setPeopleOpen('pick')}
                  />
                </View>
                {friendIds.length > 1 ? (
                  <Caption>
                    {multiShares && friendIds.length === multiShares.length && multiShares.every((sh) => friendIds.includes(sh.friendId))
                      ? `Split with ${friendIds.length} people, kept as it is.`
                      : `Split equally with ${friendIds.length} people.`}
                  </Caption>
                ) : null}
                {friendId ? (
                  <View style={{ gap: space.s1 }}>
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
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : (
              <Caption>{`${snap.friends.find((f) => f.id === payerId)?.name ?? 'A friend'} paid. Nothing leaves your wallet, and this counts as your expense.`}</Caption>
            )}
          </View>
        ) : null}
        {error ? <Caption tone="neg">{error}</Caption> : null}
      </ScrollView>
      {peopleOpen === 'pick' ? (
        <SplitPeoplePopup
          selectedIds={friendIds}
          onChange={(ids) => setFriendIds(ids.slice(0, MAX_SPLIT_FRIENDS))}
          onClose={() => setPeopleOpen(null)}
          onAddPerson={() => setPeopleOpen('add')}
        />
      ) : null}
      {peopleOpen === 'add' ? (
        <AddPersonPopup
          onCreated={(id) => {
            setPeopleOpen(null);
            setFriendIds((cur) => (cur.includes(id) || cur.length >= MAX_SPLIT_FRIENDS ? cur : [...cur, id]));
          }}
          onClose={() => setPeopleOpen(null)}
        />
      ) : null}
      {picking && type !== 'transfer' ? (
        <CategoryPopup
          kind={type as CategoryKind}
          selectedId={categoryId}
          onSelect={(id) => setCategoryId(id || null)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </Overlay>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: space.s1,
    paddingHorizontal: space.screen,
    paddingBottom: space.s1,
  },
  summary: {
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
    gap: space.s1,
  },
  pad: {
    paddingHorizontal: space.screen,
  },
  form: {
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
    paddingBottom: space.s2,
    gap: space.s2,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s1,
  },
});
