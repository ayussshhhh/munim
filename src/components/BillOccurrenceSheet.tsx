import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Sheet, SheetHeader } from './Sheet';
import { Text } from './Text';
import { useToast } from './Toast';
import { Amount, Button, Caption, Chip, Field, ListRow, SectionLabel, Segmented } from './ui';
import { FxRateBlock, useFxRate } from './FxRate';
import { linkPlanned, postPlanned, removeBillPaymentByTx, setPlannedMatchTag, skipPlanned, unlinkPlanned, updatePlanned } from '../data/repository';
import type { NewPlanned } from '../data/repository';
import { amountInCurrency, billProgress } from '../domain/billPayments';
import { isBillMatch, occurrenceWindow } from '../domain/billMatch';
import { longDate, todayIso } from '../domain/dates';
import { formatMoney, fromMinor, parseAmount, toMinor } from '../domain/money';
import type { Transaction } from '../domain/types';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';

type Mode = 'open' | 'paid';

// One bill occurrence: its matching rules, the linked transaction, and Link, Unlink and Skip.
// Linking only marks the bill as paid by a transaction that already exists. It never creates or changes one.
export function BillOccurrenceSheet({
  plannedId,
  onClose,
  onEdit,
  onRecordPayment,
}: {
  plannedId: string | null;
  onClose: () => void;
  onEdit: (id: string) => void;
  onRecordPayment?: (plannedId: string, remainingMinor: number) => void; // opens the add-payment form for this bill
}) {
  const c = useColors();
  const toast = useToast();
  const { snap, refresh } = useStore();
  const [picking, setPicking] = useState(false);
  const busy = useRef(false);
  const today = todayIso();
  const item = plannedId ? snap.planned.find((p) => p.id === plannedId) ?? null : null;
  const tx = item?.postedTxId ? snap.transactions.find((t) => t.id === item.postedTxId) ?? null : null;
  const linked = !!item && item.status === 'posted' && !!item.linkMode;
  const progress = item ? billProgress(item) : null;
  const accountCur = snap.accounts.find((a) => a.id === item?.accountId)?.currency ?? item?.currency ?? snap.accounts[0]?.currency ?? 'INR';
  const foreign = !!item && item.currency !== accountCur;
  const fxState = useFxRate(foreign && item ? item.currency : accountCur, accountCur);
  const [applyRaw, setApplyRaw] = useState('');
  const [daysRaw, setDaysRaw] = useState('');
  useEffect(() => {
    setDaysRaw(item?.remindDays == null ? '' : String(item.remindDays));
  }, [item?.id, item?.remindDays]);
  const payments = useMemo(
    () => (item ? item.paymentTxIds.map((id) => snap.transactions.find((t) => t.id === id)).filter((t): t is Transaction => !!t) : []),
    [item, snap.transactions],
  );

  const tagsByTx = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const r of snap.transactionTags) {
      const l = m.get(r.transactionId);
      if (l) l.push(r.tagId);
      else m.set(r.transactionId, [r.tagId]);
    }
    return m;
  }, [snap.transactionTags]);
  const linkedIds = useMemo(
    () => new Set(snap.planned.flatMap((p) => p.paymentTxIds)),
    [snap.planned],
  );

  const { best, others } = useMemo(() => {
    if (!item || item.status !== 'planned') return { best: [] as Transaction[], others: [] as Transaction[] };
    const best: Transaction[] = [];
    const others: Transaction[] = [];
    for (const t of snap.transactions) {
      if (linkedIds.has(t.id) || t.type !== item.type || amountInCurrency(t, item.currency) === null) continue;
      if (isBillMatch(item, t, tagsByTx.get(t.id) ?? [], linkedIds)) best.push(t);
      else others.push(t);
    }
    const byDate = (a: Transaction, b: Transaction) => (a.occurredOn < b.occurredOn ? 1 : a.occurredOn > b.occurredOn ? -1 : 0);
    best.sort(byDate);
    others.sort(byDate);
    return { best, others: others.slice(0, 50) };
  }, [item, snap.transactions, linkedIds, tagsByTx]);

  const act = async (done: string, write: () => Promise<unknown>, close = false) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await write();
      await refresh();
      toast.show(done, 'neutral');
      setPicking(false);
      if (close) onClose();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Something went wrong.', 'error');
    } finally {
      busy.current = false;
    }
  };

  const close = () => {
    setPicking(false);
    onClose();
  };

  if (!item) return <Sheet visible={false} onClose={close} height="half">{null}</Sheet>;

  const win = occurrenceWindow(item);
  const tagName = item.matchTagId ? snap.tags.find((t) => t.id === item.matchTagId)?.name : null;
  const mode: Mode = item.status === 'posted' ? 'paid' : 'open';
  const openLabel = item.status === 'skipped' ? 'Skipped' : item.dueOn < today ? 'Overdue' : 'Upcoming';
  const title = item.title || snap.categories.find((k) => k.id === item.categoryId)?.name || 'Bill';

  const onMode = (m: Mode) => {
    if (m === mode) return;
    if (m === 'paid') setPicking(true);
    else if (linked) act('Unlinked', () => unlinkPlanned(item.id));
    else if (item.status === 'planned') act('Skipped', () => skipPlanned(item.id), true);
  };

  const remaining = progress?.remainingMinor ?? 0;
  const txRow = (t: Transaction, first: boolean) => {
    const inBill = amountInCurrency(t, item.currency) ?? t.amountMinor;
    return (
      <ListRow
        key={t.id}
        first={first}
        title={t.title || snap.categories.find((k) => k.id === t.categoryId)?.name || 'Payment'}
        caption={longDate(t.occurredOn)}
        onPress={() => {
          const typed = applyRaw.trim() === '' ? null : parseAmount(applyRaw);
          const applied = typed === null ? Math.min(remaining, inBill) : toMinor(typed, item.currency);
          void act('Linked', () => linkPlanned(item.id, t.id, 'manual', applied));
        }}
        end={<Amount minor={t.type === 'income' ? inBill : -inBill} currency={item.currency} signed tone={t.type === 'income' ? 'pos' : 'default'} />}
      />
    );
  };

  const payRemaining = () => {
    if (remaining <= 0) return;
    if (foreign && !fxState.fx) return toast.show('Enter the exchange rate first', 'error');
    const fx =
      foreign && fxState.fx
        ? { origAmountMinor: remaining, origCurrency: item.currency, rate: fxState.fx.rate, rateOn: fxState.fx.rateOn, source: fxState.fx.source }
        : undefined;
    void act('Paid', () => postPlanned(item.id, today, '00:00', fx), true);
  };

  const saveReminder = (remind: boolean | null, days: number | null) => {
    const input: NewPlanned = {
      type: item.type,
      amountMinor: item.amountMinor,
      currency: item.currency,
      accountId: item.accountId,
      toAccountId: item.toAccountId,
      categoryId: item.categoryId,
      title: item.title,
      note: item.note,
      dueOn: item.dueOn,
      paidByFriendId: item.paidByFriendId,
      repeatEvery: item.repeatEvery,
      repeatUntil: item.repeatUntil,
      remind,
      remindDays: days,
    };
    void act('Updated', () => updatePlanned(item.id, input, true));
  };
  const remindMode: 'default' | 'on' | 'off' = item.remind === null ? 'default' : item.remind ? 'on' : 'off';
  const commitDays = () => {
    const t = daysRaw.trim();
    const n = t === '' ? null : Math.min(30, Math.max(0, Math.round(Number(t))));
    if (n !== null && !Number.isFinite(n)) return;
    if (n === item.remindDays) return;
    saveReminder(item.remind, n);
  };

  return (
    <Sheet visible onClose={close} height="full">
      <SheetHeader title={picking ? 'Link a transaction' : title} onClose={close} />
      {picking ? (
        <ScrollView contentContainerStyle={{ paddingBottom: space.s6 }} keyboardShouldPersistTaps="handled">
          <View style={styles.pad}>
            <Field
              label={`Amount to apply (${item.currency})`}
              accessibilityLabel="Amount to apply"
              keyboardType="decimal-pad"
              value={applyRaw}
              onChangeText={setApplyRaw}
            />
          </View>
          {best.length > 0 ? <SectionLabel>Matches the rules</SectionLabel> : null}
          {best.map((t, i) => txRow(t, i === 0))}
          <SectionLabel style={{ marginTop: space.s2 }}>Other transactions</SectionLabel>
          {others.length === 0 ? (
            <View style={{ paddingHorizontal: space.screen }}>
              <Caption>No other transactions of this type.</Caption>
            </View>
          ) : (
            others.map((t, i) => txRow(t, i === 0))
          )}
          <View style={styles.pad}>
            <Button label="Back" variant="secondary" wide onPress={() => setPicking(false)} />
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: space.s6 }}>
          <View style={styles.pad}>
            <Segmented<Mode>
              value={mode}
              onChange={onMode}
              options={[
                { value: 'open', label: openLabel },
                { value: 'paid', label: 'Paid' },
              ]}
            />
          </View>
          <View style={styles.pad}>
            <Text style={[type.body, { color: c.text }]}>
              {formatMoney(item.amountMinor, item.currency)} due {longDate(item.dueOn)}
            </Text>
            {progress && (progress.paidMinor > 0 || progress.state === 'partly_paid') ? (
              <Caption>
                {`Paid ${formatMoney(progress.paidMinor, item.currency)} · Remaining ${formatMoney(progress.remainingMinor, item.currency)}`}
              </Caption>
            ) : null}
            {progress?.state === 'partly_paid' ? <Chip label="Partly paid" selected onPress={() => undefined} /> : null}
          </View>

          <SectionLabel style={{ marginTop: space.s3 }}>Matching rules</SectionLabel>
          <View style={styles.pad}>
            <Caption>Same title: {item.title ? `"${item.title}"` : 'none set, so nothing auto-links'}</Caption>
            <Caption>Exact amount: {formatMoney(item.amountMinor, item.currency)}</Caption>
            <Caption>Tag: {tagName ? tagName : 'any'}</Caption>
            <Caption>
              Dated {longDate(win.from)} to {longDate(win.to)}
            </Caption>
          </View>
          {item.status === 'planned' ? (
            <View style={[styles.pad, styles.chips]}>
              <Chip label="Any tag" selected={!item.matchTagId} onPress={() => act('Updated', () => setPlannedMatchTag(item.id, null))} />
              {snap.tags.map((t) => (
                <Chip key={t.id} label={t.name} selected={item.matchTagId === t.id} onPress={() => act('Updated', () => setPlannedMatchTag(item.id, t.id))} />
              ))}
            </View>
          ) : null}

          {payments.length > 0 && !(item.status === 'posted' && payments.length === 1 && payments[0].id === item.postedTxId) ? (
            <View>
              <SectionLabel style={{ marginTop: space.s3 }}>Payments</SectionLabel>
              {payments.map((t, i) => (
                <View key={t.id}>
                  <ListRow
                    first={i === 0}
                    title={t.title || 'Payment'}
                    caption={longDate(t.occurredOn)}
                    end={<Amount minor={t.type === 'income' ? t.amountMinor : -t.amountMinor} currency={t.currency} signed tone={t.type === 'income' ? 'pos' : 'default'} />}
                  />
                  {item.linkedTxIds.includes(t.id) ? (
                    <Button label="Unlink" variant="ghost" wide onPress={() => act('Unlinked', () => removeBillPaymentByTx(item.id, t.id))} />
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}

          {item.status === 'posted' ? (
            <View>
              <SectionLabel style={{ marginTop: space.s3 }}>{linked ? 'Linked transaction' : 'Posted transaction'}</SectionLabel>
              {tx ? (
                <ListRow
                  first
                  title={tx.title || 'Payment'}
                  caption={`${longDate(tx.occurredOn)}${linked ? (item.linkMode === 'auto' ? ' · Auto-linked' : ' · Linked by you') : ''}`}
                  end={<Amount minor={tx.type === 'income' ? tx.amountMinor : -tx.amountMinor} currency={tx.currency} signed tone={tx.type === 'income' ? 'pos' : 'default'} />}
                />
              ) : (
                <View style={styles.pad}>
                  <Caption>Posted, but the transaction is missing.</Caption>
                  <Button label="Put back in Upcoming" variant="secondary" wide onPress={() => act('Put back in Upcoming', () => unlinkPlanned(item.id))} />
                </View>
              )}
            </View>
          ) : null}

          {item.status === 'planned' ? (
            <View>
              <SectionLabel style={{ marginTop: space.s3 }}>Reminder</SectionLabel>
              <View style={styles.pad}>
                <Segmented<'default' | 'on' | 'off'>
                  value={remindMode}
                  onChange={(m) => saveReminder(m === 'default' ? null : m === 'on', item.remindDays)}
                  options={[
                    { value: 'default', label: 'Default' },
                    { value: 'on', label: 'On' },
                    { value: 'off', label: 'Off' },
                  ]}
                />
                <Field
                  label="Days before (0 to 30, blank = default)"
                  accessibilityLabel="Reminder days before"
                  keyboardType="number-pad"
                  value={daysRaw}
                  onChangeText={setDaysRaw}
                  onEndEditing={commitDays}
                />
              </View>
            </View>
          ) : null}

          {item.status === 'planned' && foreign ? (
            <View style={styles.pad}>
              <FxRateBlock state={fxState} from={item.currency} to={accountCur} amountMinor={remaining} />
            </View>
          ) : null}

          <View style={[styles.pad, { gap: space.s1, marginTop: space.s2 }]}>
            {item.status === 'planned' ? (
              <>
                {onRecordPayment ? <Button label="Record payment" wide onPress={() => onRecordPayment(item.id, remaining)} /> : null}
                <Button label="Pay remaining" variant="secondary" wide onPress={payRemaining} />
                <Button
                  label="Link payment"
                  variant="secondary"
                  wide
                  onPress={() => {
                    setApplyRaw(String(fromMinor(remaining, item.currency)));
                    setPicking(true);
                  }}
                />
                <Button label="Skip" variant="secondary" wide onPress={() => act('Skipped', () => skipPlanned(item.id), true)} />
                <Button label="Edit" variant="ghost" wide onPress={() => onEdit(item.id)} />
              </>
            ) : null}
 {item.status === 'planned' && progress && progress.paidMinor > 0 && payments.length > 0 ? (
              <Button label="Unlink payments" variant="secondary" wide onPress={() => act('Unlinked', () => unlinkPlanned(item.id))} />
            ) : null}
            {linked ? <Button label="Unlink" variant="secondary" wide onPress={() => act('Unlinked', () => unlinkPlanned(item.id))} /> : null}
          </View>
        </ScrollView>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.screen, marginBottom: space.s1, gap: space.half },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s1 },
});
