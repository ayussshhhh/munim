import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useConfirm } from '../components/ConfirmDialog';
import { CategoryPopup } from '../components/Pickers';
import { DateField } from '../components/DateField';
import { Popup } from '../components/Popup';
import { useToast } from '../components/Toast';
import { Amount, Button, Caption, Chip, EmptyState, Field, IconButton, ListRow, Overlay, Segmented, SectionLabel } from '../components/ui';
import { Text } from '../components/Text';
import { BudgetCard } from '../components/BudgetCard';
import {
  createBudget,
  deleteBudget,
  duplicateBudget,
  setBudgetArchived,
  setBudgetCategoryLimit,
  updateBudget,
} from '../data/repository';
import {
  budgetCategoryAverages,
  budgetCategoryRows,
  budgetHistory,
  budgetPeriodTransactions,
  budgetProgress,
  effectiveLimit,
} from '../domain/budgets';
import { longDate, todayIso } from '../domain/dates';
import { formatMoney, fromMinor, parseAmount, toMinor } from '../domain/money';
import type { Budget, BudgetCadence, BudgetFilterMode, CurrencyCode } from '../domain/types';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, touch, type } from '../theme/tokens';

// Budgets list, one budget's detail (past periods) and the editor. Each is its own Overlay page.
export type Mode = { kind: 'list' } | { kind: 'detail'; id: string } | { kind: 'edit'; id?: string } | { kind: 'archive' };
// The editable fields. Pinned and archived have their own actions, so the editor never sends them.
type NewBudget = Omit<Parameters<typeof createBudget>[0], 'archived'>;

const CADENCE_OPTIONS: { value: BudgetCadence; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'once', label: 'One-off' },
];
const FILTER_OPTIONS: { value: BudgetFilterMode; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'include', label: 'Include' },
  { value: 'exclude', label: 'Exclude' },
];
const CADENCE_LABEL: Record<BudgetCadence, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
  custom: 'Custom',
  once: 'One-off',
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function isIsoDate(s: string): boolean {
  if (!ISO.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function BudgetsScreen({
  onClose,
  start,
  onOpenTx,
}: {
  onClose: () => void;
  start?: Mode;
  onOpenTx: (id: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(start ?? { kind: 'list' });
  if (mode.kind === 'detail') return <BudgetDetail key={mode.id} id={mode.id} go={setMode} onOpenTx={onOpenTx} />;
  if (mode.kind === 'edit') return <BudgetEditor key={mode.id ?? 'new'} id={mode.id} go={setMode} />;
  if (mode.kind === 'archive') return <BudgetArchive go={setMode} />;
  return <BudgetList onClose={onClose} go={setMode} />;
}

// Spent of limit for one period. Spend over the limit shows in the negative tone.
function SpentOfLimit({ spent, limit, currency }: { spent: number; limit: number; currency: CurrencyCode }) {
  return (
    <View style={styles.spent}>
      <Amount minor={spent} currency={currency} tone={spent > limit ? 'neg' : 'default'} />
      <Caption>of</Caption>
      <Amount minor={limit} currency={currency} />
    </View>
  );
}

function filterText(b: Budget, categories: { id: string; name: string }[]): string {
  if (b.filterMode === 'all') return 'All spending';
  const names = b.categories.map((c) => categories.find((k) => k.id === c.categoryId)?.name ?? 'Unknown').join(', ');
  const list = names || 'no categories';
  return b.filterMode === 'include' ? `Only ${list}` : `Everything except ${list}`;
}

function BudgetList({ onClose, go }: { onClose: () => void; go: (m: Mode) => void }) {
  return (
    <Overlay
      title="Budgets"
      onClose={onClose}
      footer={<Button label="New budget" wide icon="plus" onPress={() => go({ kind: 'edit' })} />}
    >
      <ScrollView contentContainerStyle={{ paddingBottom: space.s2 }}>
        <BudgetListBody go={go} />
      </ScrollView>
    </Overlay>
  );
}

// The budget rows and archived section, without the page chrome, so Plan can show them inline.
// Tapping a row calls go. Must sit inside a scroll view when used on its own.
export function BudgetListBody({ go }: { go: (m: Mode) => void }) {
  const { snap, settings } = useStore();
  const c = useColors();
  const today = todayIso();
  const active = snap.budgets.filter((b) => !b.archived);
  const archived = snap.budgets.filter((b) => b.archived);

  if (active.length === 0 && archived.length === 0) {
    return (
      <EmptyState
        title="No budgets yet"
        body="Set a limit for groceries, eating out or anything else you want to keep in check."
      />
    );
  }

  return (
    <View>
      {active.map((b, i) => {
        const progress = budgetProgress(b, snap.transactions, snap.categories, today);
        if (!progress) {
          return (
            <View key={b.id} style={[styles.group, { backgroundColor: c.surface, marginTop: i === 0 ? 0 : space.s1 }]}>
              <ListRow
                first
                title={b.name}
                caption={CADENCE_LABEL[b.cadence]}
                onPress={() => go({ kind: 'detail', id: b.id })}
                end={<Caption>{`Starts ${longDate(b.anchorOn)}`}</Caption>}
              />
            </View>
          );
        }
        return (
          <View key={b.id} style={{ paddingTop: i === 0 ? 0 : space.s1 }}>
            <BudgetCard
              name={b.name}
              progress={progress}
              currency={settings.currency}
              onPress={() => go({ kind: 'detail', id: b.id })}
            />
          </View>
        );
      })}
      {archived.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => go({ kind: 'archive' })}
          style={{ minHeight: touch, justifyContent: 'center' }}
        >
          <SectionLabel style={{ marginTop: space.s3 }}>{`Archive (${archived.length}) ›`}</SectionLabel>
        </Pressable>
      ) : null}
    </View>
  );
}

// Archived budgets, each with Restore. Tapping a row opens its detail.
function BudgetArchive({ go }: { go: (m: Mode) => void }) {
  const { snap, settings, refresh } = useStore();
  const toast = useToast();
  const today = todayIso();
  const archived = snap.budgets.filter((b) => b.archived);

  const restoreBudget = async (budgetId: string) => {
    try {
      await setBudgetArchived(budgetId, false);
      await refresh();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not restore the budget.', 'error');
    }
  };

  return (
    <Overlay title="Archive" onClose={() => go({ kind: 'list' })} instantBack>
      <ScrollView contentContainerStyle={{ paddingBottom: space.s2 }}>
        {archived.length === 0 ? <EmptyState title="Nothing archived" body="Archived budgets show up here." /> : null}
        {archived.map((b, i) => {
          const progress = budgetProgress(b, snap.transactions, snap.categories, today);
          return (
            <View key={b.id} style={{ paddingTop: i === 0 ? 0 : space.s1, gap: space.s1 }}>
              <View style={{ opacity: 0.6 }}>
                {progress ? (
                  <BudgetCard
                    name={b.name}
                    progress={progress}
                    currency={settings.currency}
                    onPress={() => go({ kind: 'detail', id: b.id })}
                  />
                ) : (
                  <ListRow first title={b.name} caption={CADENCE_LABEL[b.cadence]} onPress={() => go({ kind: 'detail', id: b.id })} />
                )}
              </View>
              <View style={{ paddingHorizontal: space.screen }}>
                <Button label="Restore" variant="secondary" wide onPress={() => restoreBudget(b.id)} />
              </View>
            </View>
          );
        })}
      </ScrollView>
    </Overlay>
  );
}

// Sets or clears the limit of one category in an 'include' budget.
function CategoryLimitPopup({
  budgetId,
  categoryId,
  name,
  limitMinor,
  currency,
  onClose,
}: {
  budgetId: string;
  categoryId: string;
  name: string;
  limitMinor: number | null;
  currency: CurrencyCode;
  onClose: () => void;
}) {
  const { refresh } = useStore();
  const toast = useToast();
  const [raw, setRaw] = useState(limitMinor !== null ? String(fromMinor(limitMinor, currency)) : '');

  const save = async (clear: boolean) => {
    try {
      let next: number | null = null;
      if (!clear) {
        const amount = parseAmount(raw);
        if (amount === null || amount <= 0) throw new Error('Enter a limit above zero.');
        next = toMinor(amount, currency);
      }
      await setBudgetCategoryLimit(budgetId, categoryId, next);
      await refresh();
      onClose();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not save the limit.', 'error');
    }
  };

  return (
    <Popup
      title={`Limit for ${name}`}
      onClose={onClose}
      footer={
        <View style={{ gap: space.s1 }}>
          <Button label="Save" wide onPress={() => save(false)} />
          <Button label="Remove limit" variant="ghost" wide onPress={() => save(true)} />
        </View>
      }
    >
      <Field
        label={`Limit (${currency})`}
        accessibilityLabel="Category limit"
        keyboardType="decimal-pad"
        value={raw}
        onChangeText={setRaw}
      />
    </Popup>
  );
}

function BudgetDetail({
  id,
  go,
  onOpenTx,
}: {
  id: string;
  go: (m: Mode) => void;
  onOpenTx: (id: string) => void;
}) {
  const { snap, settings, refresh } = useStore();
  const toast = useToast();
  const c = useColors();
  const today = todayIso();
  const [periodCount, setPeriodCount] = useState(6);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const b = snap.budgets.find((x) => x.id === id);
  if (!b) return null;

  const nameOf = (key: string) =>
    key === '' ? 'Uncategorised' : snap.categories.find((k) => k.id === key)?.name ?? 'Unknown';
  const progress = budgetProgress(b, snap.transactions, snap.categories, today);
  const rows = progress ? budgetCategoryRows(b, snap.transactions, snap.categories, progress.start, progress.end) : [];
  const txs = progress
    ? budgetPeriodTransactions(b, snap.transactions, snap.categories, progress.start, progress.end, selectedKey)
    : [];
  const periods = budgetHistory(b, snap.transactions, snap.categories, today, periodCount);
  const canShowMore = periods.length > 0 && periods[periods.length - 1].index > 0;
  const averages = [...budgetCategoryAverages(b, snap.transactions, snap.categories, today).entries()]
    .sort((x, y) => y[1] - x[1])
    .slice(0, 3);
  const averageLine = averages.map(([key, avg]) => `${nameOf(key)} ${formatMoney(avg, settings.currency)}`).join(' · ');
  const editingEntry = editingId ? b.categories.find((x) => x.categoryId === editingId) : undefined;

  const restore = async () => {
    try {
      await setBudgetArchived(b.id, false);
      await refresh();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not restore the budget.', 'error');
    }
  };

  return (
    <Overlay
      title={b.name}
      onClose={() => go({ kind: 'list' })}
      instantBack
      footer={
        <View style={{ gap: space.s1 }}>
          <Button label="Edit budget" wide onPress={() => go({ kind: 'edit', id: b.id })} />
          {b.archived ? <Button label="Restore" variant="secondary" wide onPress={restore} /> : null}
        </View>
      }
    >
      <ScrollView contentContainerStyle={{ paddingBottom: space.s2 }}>
        {progress ? (
          <View style={[styles.summary, { paddingHorizontal: 0 }]}>
            <BudgetCard name={b.name} progress={progress} currency={settings.currency} hideTitle />
            <View style={styles.pad}>
              <Caption>{filterText(b, snap.categories)}</Caption>
            </View>
          </View>
        ) : (
          <View style={styles.summary}>
            <Caption>{`${CADENCE_LABEL[b.cadence]} limit`}</Caption>
            <Amount minor={effectiveLimit(b)} currency={settings.currency} size="title" />
            <Caption>{filterText(b, snap.categories)}</Caption>
          </View>
        )}
        {progress ? (
          <>
            <View style={[styles.labelRow, { marginTop: space.s3 }]}>
              <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>Categories</SectionLabel>
              <Pressable
                accessibilityRole="button"
                disabled={selectedKey === null}
                onPress={() => setSelectedKey(null)}
                hitSlop={15}
              >
                <Text style={[type.caption, { color: selectedKey === null ? c.text2 : c.accent }]}>
                  {selectedKey === null ? 'Tap to filter' : 'Clear filter'}
                </Text>
              </Pressable>
            </View>
            {rows.length === 0 ? (
              <View style={styles.pad}>
                <Caption>No spending in this period.</Caption>
              </View>
            ) : (
              <View style={[styles.group, { backgroundColor: c.surface }]}>
              {rows.map((r, i) => {
                const selected = selectedKey === r.key;
                return (
                  <View key={r.key} style={selected ? { backgroundColor: c.accentTint } : undefined}>
                    <ListRow
                      first={i === 0}
                      title={nameOf(r.key)}
                      onPress={() => setSelectedKey(selected ? null : r.key)}
                      end={
                        <View style={styles.rowEnd}>
                          {r.limitMinor !== null ? (
                            <SpentOfLimit spent={r.spentMinor} limit={r.limitMinor} currency={settings.currency} />
                          ) : (
                            <Amount minor={r.spentMinor} currency={settings.currency} />
                          )}
                          {b.filterMode === 'include' ? (
                            <IconButton
                              icon="edit-2"
                              label={`Edit limit for ${nameOf(r.key)}`}
                              onPress={() => setEditingId(r.key)}
                            />
                          ) : null}
                        </View>
                      }
                    />
                  </View>
                );
              })}
              </View>
            )}
            <SectionLabel style={{ marginTop: space.s4 }}>Transactions</SectionLabel>
            {txs.length === 0 ? (
              <View style={styles.pad}>
                <Caption>No payments in this period.</Caption>
              </View>
            ) : (
              <View style={[styles.group, { backgroundColor: c.surface }]}>
                {txs.map((t, i) => (
                  <ListRow
                    key={t.id}
                    first={i === 0}
                    title={t.title || nameOf(t.categoryId ?? '')}
                    caption={longDate(t.occurredOn)}
                    onPress={() => onOpenTx(t.id)}
                    end={<Amount minor={t.personalMinor} currency={settings.currency} />}
                  />
                ))}
              </View>
            )}
          </>
        ) : null}
        <SectionLabel style={{ marginTop: space.s4 }}>Past periods</SectionLabel>
        {averageLine ? (
          <View style={[styles.pad, { marginBottom: space.s1 }]}>
            <Caption>{`Average per period: ${averageLine}`}</Caption>
          </View>
        ) : null}
        {periods.length === 0 ? (
          <View style={styles.pad}>
            <Caption>{today < b.anchorOn ? `Starts ${longDate(b.anchorOn)}` : 'No periods yet.'}</Caption>
          </View>
        ) : (
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {periods.map((p, i) => (
              <ListRow
                key={p.index}
                first={i === 0}
                title={longDate(p.start)}
                caption={`Until ${longDate(p.end)}`}
                end={<SpentOfLimit spent={p.spentMinor} limit={p.limitMinor} currency={settings.currency} />}
              />
            ))}
          </View>
        )}
        {canShowMore ? (
          <View style={[styles.pad, { marginTop: space.s1 }]}>
            <Button label="Show more" variant="ghost" wide onPress={() => setPeriodCount((n) => n + 6)} />
          </View>
        ) : null}
      </ScrollView>
      {editingEntry ? (
        <CategoryLimitPopup
          budgetId={b.id}
          categoryId={editingEntry.categoryId}
          name={nameOf(editingEntry.categoryId)}
          limitMinor={editingEntry.limitMinor}
          currency={settings.currency}
          onClose={() => setEditingId(null)}
        />
      ) : null}
    </Overlay>
  );
}

function BudgetEditor({ id, go }: { id?: string; go: (m: Mode) => void }) {
  const { snap, settings, refresh } = useStore();
  const toast = useToast();
  const { ask, dialog } = useConfirm();
  const existing = id ? snap.budgets.find((b) => b.id === id) : undefined;
  const currency = settings.currency;

  const [name, setName] = useState(existing?.name ?? '');
  const [raw, setRaw] = useState(existing ? String(fromMinor(existing.limitMinor, currency)) : '');
  const [cadence, setCadence] = useState<BudgetCadence>(existing?.cadence ?? 'monthly');
  const [anchor, setAnchor] = useState(existing?.anchorOn ?? todayIso());
  const [endOn, setEndOn] = useState(existing?.endOn ?? '');
  const [filterMode, setFilterMode] = useState<BudgetFilterMode>(existing?.filterMode ?? 'all');
  const [categoryIds, setCategoryIds] = useState<string[]>(existing?.categories.map((c) => c.categoryId) ?? []);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const back = () => go(existing ? { kind: 'detail', id: existing.id } : { kind: 'list' });

  // Ticking a parent drops its already-ticked children, since the parent covers them.
  const toggleCategory = (categoryId: string) =>
    setCategoryIds((ids) => {
      if (ids.includes(categoryId)) return ids.filter((x) => x !== categoryId);
      const kids = snap.categories.filter((k) => k.parentId === categoryId).map((k) => k.id);
      return [...ids.filter((x) => !kids.includes(x)), categoryId];
    });

  // Builds the saved shape from the form. Throws a readable message when something is missing.
  const buildInput = (): NewBudget => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Give the budget a name.');
    const amount = parseAmount(raw);
    if (amount === null || amount <= 0) throw new Error('Enter a limit above zero.');
    if (!isIsoDate(anchor)) throw new Error('Enter the start date as YYYY-MM-DD.');
    if (cadence === 'once' && !isIsoDate(endOn)) throw new Error('Enter the end date as YYYY-MM-DD.');
    if (filterMode !== 'all' && categoryIds.length === 0) throw new Error('Pick at least one category.');
    return {
      name: trimmed,
      cadence,
      customDays: cadence === 'custom' ? existing?.customDays ?? null : null,
      anchorOn: anchor,
      endOn: cadence === 'once' ? endOn : null,
      limitMinor: toMinor(amount, currency),
      filterMode,
      categories:
        filterMode === 'all'
          ? []
          : categoryIds.map((categoryId) => ({
              categoryId,
              limitMinor: existing?.categories.find((c) => c.categoryId === categoryId)?.limitMinor ?? null,
            })),
    };
  };

  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      const input = buildInput();
      if (existing) await updateBudget(existing.id, input);
      else await createBudget({ ...input, archived: false });
      await refresh();
      back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the budget.');
      setSaving(false);
    }
  };

  // Copies the saved budget (not unsaved edits in this form) and opens the copy in the editor.
  const duplicate = async () => {
    if (!existing) return;
    try {
      const copy = await duplicateBudget(existing.id);
      await refresh();
      go({ kind: 'edit', id: copy.id });
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not duplicate the budget.', 'error');
    }
  };

  const archive = () => {
    if (!existing) return;
    ask({
      title: 'Archive this budget?',
      body: 'It leaves the list and Home. Your transactions are not changed.',
      confirmLabel: 'Archive',
      onConfirm: async () => {
        try {
          await setBudgetArchived(existing.id, true);
          await refresh();
          go({ kind: 'list' });
        } catch (e) {
          toast.show(e instanceof Error ? e.message : 'Could not archive the budget.', 'error');
        }
      },
    });
  };

  const remove = () => {
    if (!existing) return;
    ask({
      title: 'Delete this budget?',
      body: 'Its limit and category choices are removed. Your transactions are not changed.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteBudget(existing.id);
          await refresh();
          go({ kind: 'list' });
        } catch (e) {
          toast.show(e instanceof Error ? e.message : 'Could not delete the budget.', 'error');
        }
      },
    });
  };

  return (
    <Overlay
      title={existing ? 'Edit budget' : 'New budget'}
      onClose={back}
      instantBack
      footer={
        <View style={{ gap: space.s1 }}>
          <Button label={saving ? 'Saving…' : 'Save'} wide disabled={saving} onPress={save} />
          {existing ? (
            <View style={styles.actions}>
              {!existing.archived ? <Button label="Archive" variant="ghost" onPress={archive} /> : <View />}
              <Button label="Duplicate" variant="ghost" onPress={duplicate} />
              <Button label="Delete" variant="ghost" onPress={remove} />
            </View>
          ) : null}
        </View>
      }
    >
      {dialog}
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <Field placeholder="Name, e.g. Groceries" accessibilityLabel="Budget name" value={name} onChangeText={setName} />
        <Field
          label={`Limit (${currency})`}
          accessibilityLabel="Limit"
          keyboardType="decimal-pad"
          value={raw}
          onChangeText={setRaw}
        />
        <Segmented<BudgetCadence> options={CADENCE_OPTIONS} value={cadence} onChange={setCadence} />
        <DateField label="Starts" value={anchor} onChange={setAnchor} accessibilityLabel="Start date" />
        {cadence === 'once' ? (
          <DateField label="Ends" value={endOn} onChange={setEndOn} accessibilityLabel="End date" />
        ) : null}
        <Segmented<BudgetFilterMode> options={FILTER_OPTIONS} value={filterMode} onChange={setFilterMode} />
        {filterMode !== 'all' ? (
          <View style={{ gap: space.s1 }}>
            <Caption>Categories</Caption>
            <View style={styles.chips}>
              <Chip
                label={
                  categoryIds.length
                    ? categoryIds.map((i) => snap.categories.find((k) => k.id === i)?.name ?? 'Unknown').join(', ')
                    : 'Pick categories'
                }
                selected
                onPress={() => setPicking(true)}
              />
            </View>
          </View>
        ) : null}
        {error ? <Caption tone="neg">{error}</Caption> : null}
      </ScrollView>
      {picking ? (
        <CategoryPopup
          kind="expense"
          multi
          selectedIds={categoryIds}
          onToggle={toggleCategory}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </Overlay>
  );
}

const styles = StyleSheet.create({
  spent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
  },
  summary: {
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
    paddingBottom: space.s2,
    gap: space.s1,
  },
  pad: {
    paddingHorizontal: space.screen,
  },
  group: {
    marginHorizontal: space.screen,
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.screen,
    marginBottom: space.s1,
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
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rowEnd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
  },
});
