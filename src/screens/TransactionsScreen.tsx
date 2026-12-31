import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Text } from '../components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Amount, Button, Caption, Chip, EmptyState, Field, IconBox, ListRow, Segmented, SectionLabel, SPRING, type IconName } from '../components/ui';
import { useConfirm } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { bulkUpdateTransactions, deleteTransactions } from '../data/repository';
import { PickerPopup } from '../components/Pickers';
import { latestUndoId, undoIfLatest } from '../data/history';
import { bulkDeleteImpact } from '../domain/impact';
import { accountBalances } from '../domain/ledger';
import { dayLabel, todayIso } from '../domain/dates';
import { byId, viewOf } from '../domain/lookup';
import type { TransactionType } from '../domain/types';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';
import { navClearance } from '../components/FloatingNav';
import { Icon } from '../components/Icon';
import { FilterSheet } from '../components/FilterSheet';
import { applyTxFilter, EMPTY_FILTER, filterCount, type TxFilter } from '../domain/txFilter';

type Panel = 'accounts' | 'payments';
type Filter = 'all' | TransactionType;

const SCROLL_HYSTERESIS = 12;
const TITLE_HEIGHT = 48;

export function TransactionsScreen({
  onOpenTx,
  onAdd,
  onScrollDirection,
}: {
  onOpenTx: (id: string) => void;
  onAdd: () => void;
  onScrollDirection?: (dir: 'down' | 'up') => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { snap, settings, refresh } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [panel, setPanel] = useState<Panel>('payments');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [txFilter, setTxFilter] = useState<TxFilter>(EMPTY_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const [bulkPicker, setBulkPicker] = useState<'category' | 'account' | 'tag' | null>(null);
  // Payment ids picked in selection mode. Long press starts it; an empty set means normal mode.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const busy = useRef(false);
  // True while the list is being dragged or is coasting, so a touch that lands mid-scroll never opens a row.
  const scrolling = useRef(false);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearScrollTimer = () => {
    if (scrollTimer.current) clearTimeout(scrollTimer.current);
    scrollTimer.current = null;
  };
  const scrollStart = () => {
    clearScrollTimer();
    scrolling.current = true;
  };
  const scrollEnd = () => {
    clearScrollTimer();
    scrollTimer.current = setTimeout(() => {
      scrolling.current = false;
    }, 120);
  };
  useEffect(() => clearScrollTimer, []);
  // Scroll direction with a hysteresis, plus the compact header that appears once the title has scrolled away.
  const dirRef = useRef<'down' | 'up'>('up');
  const anchorRef = useRef(0);
  const compactRef = useRef(false);
  const compactP = useSharedValue(0);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = Math.max(0, e.nativeEvent.contentOffset.y);
    if (y <= 0 && dirRef.current !== 'up') {
      dirRef.current = 'up';
      onScrollDirection?.('up');
    }
    if (dirRef.current === 'down') {
      if (y > anchorRef.current) anchorRef.current = y;
      else if (anchorRef.current - y > SCROLL_HYSTERESIS) {
        dirRef.current = 'up';
        anchorRef.current = y;
        onScrollDirection?.('up');
      }
    } else {
      if (y < anchorRef.current) anchorRef.current = y;
      else if (y - anchorRef.current > SCROLL_HYSTERESIS && y > 0) {
        dirRef.current = 'down';
        anchorRef.current = y;
        onScrollDirection?.('down');
      }
    }
    const wantCompact = compactRef.current ? y > 0 : y > TITLE_HEIGHT;
    if (wantCompact !== compactRef.current) {
      compactRef.current = wantCompact;
      compactP.value = withSpring(wantCompact ? 1 : 0, SPRING);
    }
  };
  const compactStyle = useAnimatedStyle(() => ({
    opacity: compactP.value,
    transform: [{ translateY: (compactP.value - 1) * 12 }],
  }));
  const today = todayIso();
  const activeFilters = filterCount(txFilter);
  const selecting = panel === 'payments' && selected.size > 0;

  const maps = useMemo(
    () => ({
      categories: byId(snap.categories),
      accounts: byId(snap.accounts),
      friends: byId(snap.friends),
      splitByTx: new Map(snap.splits.map((s) => [s.transactionId, s])),
    }),
    [snap],
  );
  const balances = useMemo(
    () => accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments),
    [snap],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tagged = tagFilter ? new Set(snap.transactionTags.filter((l) => l.tagId === tagFilter).map((l) => l.transactionId)) : null;
    return applyTxFilter(snap.transactions, snap.splits, txFilter).filter((tx) => {
      if (filter !== 'all' && tx.type !== filter) return false;
      if (tagged && !tagged.has(tx.id)) return false;
      if (!q) return true;
      const v = viewOf(tx, maps);
      return [tx.title, v.category?.name, v.account?.name, v.friend?.name]
        .some((s) => (s ?? '').toLowerCase().includes(q));
    });
  }, [snap, query, filter, tagFilter, txFilter, maps]);

  // Drops selected ids that a search or filter hid, so a delete never removes a payment the user cannot see.
  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      const visible = new Set(filtered.map((t) => t.id));
      const next = new Set(Array.from(prev).filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filtered]);

  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const clearSelection = () => setSelected(new Set());

  // Undo is keyed to the entry this delete records, so it is read after the delete, not before.
  const runDelete = async (ids: string[]) => {
    if (busy.current || ids.length === 0) return;
    busy.current = true;
    try {
      await deleteTransactions(ids);
      const undoId = await latestUndoId();
      await refresh();
      clearSelection();
      const n = ids.length;
      toast.show(n === 1 ? 'Deleted 1 payment' : `Deleted ${n} payments`, 'neutral', {
        label: 'Undo',
        onPress: () => runUndo(undoId),
      });
    } catch {
      toast.show('Could not delete those payments.', 'error');
    } finally {
      busy.current = false;
    }
  };

  const runUndo = async (undoId: number | null) => {
    const ok = undoId !== null && (await undoIfLatest(undoId));
    if (!ok) {
      toast.show("Can't undo: something else changed since.", 'error');
      return;
    }
    await refresh();
  };

  const runBulk = async (patch: { categoryId?: string | null; accountId?: string; addTagIds?: string[] }) => {
    if (busy.current || selected.size === 0) return;
    busy.current = true;
    const ids = Array.from(selected);
    try {
      await bulkUpdateTransactions(ids, patch);
      const undoId = await latestUndoId();
      await refresh();
      clearSelection();
      toast.show(`Updated ${ids.length} ${ids.length === 1 ? 'payment' : 'payments'}`, 'neutral', {
        label: 'Undo',
        onPress: () => runUndo(undoId),
      });
    } catch {
      toast.show('Could not update those payments.', 'error');
    } finally {
      busy.current = false;
    }
  };

  // Category choices follow the selected payments' type, so an income category never lands on an expense.
  const bulkCategoryKind = useMemo(() => {
    const types = new Set(filtered.filter((t) => selected.has(t.id) && t.type !== 'transfer').map((t) => t.type));
    return types.size === 1 ? (Array.from(types)[0] as 'expense' | 'income') : null;
  }, [filtered, selected]);

  const openBulkCategory = () => {
    if (!bulkCategoryKind) {
      toast.show('Select payments of one type (income or expense) to set a category.', 'error');
      return;
    }
    setBulkPicker('category');
  };

  const askDelete = () => {
    const ids = Array.from(selected);
    const impact = bulkDeleteImpact(ids, snap.transactions, snap.splits, snap.repayments, snap.planned);
    const n = impact.count;
    const plural = (k: number) => (k === 1 ? '' : 's');
    const lines: string[] = [];
    if (impact.splitCount > 0 || impact.repaymentCount > 0) {
      const reps =
        impact.repaymentCount > 0 ? ` and their ${impact.repaymentCount} repayment${plural(impact.repaymentCount)}` : '';
      lines.push(`${impact.splitCount} split${plural(impact.splitCount)} will be removed${reps}.`);
    }
    if (impact.friendPaidCount > 0) {
      lines.push(
        `${impact.friendPaidCount} friend-paid payment${plural(impact.friendPaidCount)} will no longer count toward friend balances.`,
      );
    }
    if (impact.postedPlannedCount > 0) {
      const k = impact.postedPlannedCount;
      lines.push(
        `${k} posted upcoming item${plural(k)} ${k === 1 ? 'stays' : 'stay'} marked as posted and will not return to the list.`,
      );
    }
    confirm.ask({
      title: `Delete ${n} payment${plural(n)}?`,
      body: lines.length > 0 ? lines.join(' ') : undefined,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => runDelete(ids),
    });
  };

  // Group by day, newest first. Transactions arrive sorted newest first from the repository.
  const groups = useMemo(() => {
    const out: { date: string; items: typeof filtered }[] = [];
    for (const tx of filtered) {
      const last = out[out.length - 1];
      if (last && last.date === tx.occurredOn) last.items.push(tx);
      else out.push({ date: tx.occurredOn, items: [tx] });
    }
    return out;
  }, [filtered]);

  return (
    <View style={{ flex: 1 }}>
    <ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      onScrollBeginDrag={scrollStart}
      onMomentumScrollBegin={scrollStart}
      onMomentumScrollEnd={scrollEnd}
      onScrollEndDrag={scrollEnd}
      contentContainerStyle={{ paddingTop: insets.top + space.s2, paddingBottom: navClearance(insets.bottom, settings.aiEnabled) }}
    >
      {selecting ? (
        <View style={[styles.header, styles.selectHead]}>
          <Text style={[type.title, { color: c.text, flex: 1 }]}>{`${selected.size} selected`}</Text>
          <Pressable accessibilityRole="button" onPress={clearSelection} hitSlop={8} style={styles.selectAction}>
            <Text style={[type.label, { color: c.text2 }]}>Cancel</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={askDelete} hitSlop={8} style={styles.selectAction}>
            <Text style={[type.label, { color: c.negative, fontWeight: '600' }]}>Delete</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.header}>
          <Text style={[type.screenTitle, { color: c.text }]}>Transactions</Text>
        </View>
      )}
      {selecting ? (
        <View style={[styles.bulkBar, { borderColor: c.border }]}>
          <Chip label="Category" selected={false} onPress={openBulkCategory} />
          <Chip label="Account" selected={false} onPress={() => setBulkPicker('account')} />
          {snap.tags.length > 0 ? <Chip label="Tag" selected={false} onPress={() => setBulkPicker('tag')} /> : null}
        </View>
      ) : null}
      <View style={{ paddingHorizontal: space.screen }}>
        <Segmented<Panel>
          options={[
            { value: 'accounts', label: 'Accounts' },
            { value: 'payments', label: 'Payments' },
          ]}
          value={panel}
          onChange={(p) => {
            clearSelection();
            setPanel(p);
          }}
        />
      </View>

      {panel === 'accounts' ? (
        <View style={{ marginTop: space.s2 }}>
          {snap.accounts.length === 0 ? (
            <EmptyState title="No accounts yet" body="Add one from Home to get started." />
          ) : null}
          {snap.accounts.map((a, i) => (
            <ListRow
              key={a.id}
              first={i === 0}
              title={a.name}
              caption={`${a.currency}${a.isPrimary ? ' · Primary' : ''}`}
              end={<Amount minor={balances.get(a.id) ?? 0} currency={a.currency} />}
            />
          ))}
        </View>
      ) : (
        <View>
          <View style={{ paddingHorizontal: space.screen, marginTop: space.s2, flexDirection: 'row', alignItems: 'center', gap: space.s1 }}>
            <View style={{ flex: 1 }}>
              <Field
                placeholder="Search payments"
                accessibilityLabel="Search payments"
                value={query}
                onChangeText={setQuery}
                autoCorrect={false}
                returnKeyType="search"
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={activeFilters > 0 ? `Filter, ${activeFilters} active` : 'Filter'}
              onPress={() => setFilterOpen(true)}
              hitSlop={8}
              style={styles.filterBtn}
            >
              <Icon name="filter" size={22} color={activeFilters > 0 ? c.accent : c.text} />
              {activeFilters > 0 ? (
                <View style={[styles.badge, { backgroundColor: c.accent }]}>
                  <Text style={[type.caption, { color: c.accentOn }]}>{activeFilters}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.screen, gap: space.s1, marginTop: space.s2 }}
          >
            {(
              [
                ['all', 'All'],
                ['income', 'Income'],
                ['expense', 'Expense'],
                ['transfer', 'Transfers'],
              ] as [Filter, string][]
            ).map(([f, label]) => (
              <Chip key={f} label={label} selected={filter === f} onPress={() => setFilter(f)} />
            ))}
            {snap.tags.map((t) => (
              <Chip key={t.id} label={`#${t.name}`} selected={tagFilter === t.id} onPress={() => setTagFilter(tagFilter === t.id ? null : t.id)} />
            ))}
          </ScrollView>

          <View style={[styles.countRow]}>
            <Caption>{filtered.length} {filtered.length === 1 ? 'payment' : 'payments'}</Caption>
          </View>

          {filtered.length === 0 ? (
            <View style={styles.empty}>
              <Text style={[type.title, { color: c.text, textAlign: 'center' }]}>
                {snap.transactions.length === 0 ? 'No payments yet' : 'No payments match'}
              </Text>
              <Text style={[type.body, { color: c.text2, textAlign: 'center', marginVertical: space.s2 }]}>
                {snap.transactions.length === 0
                  ? 'Record your first income or expense to see it here.'
                  : 'Try another word, or clear the filter.'}
              </Text>
              <Button label="Add payment" onPress={onAdd} />
            </View>
          ) : (
            groups.map((g) => (
              <View key={g.date}>
                <SectionLabel style={{ marginTop: space.s2 }}>{dayLabel(g.date, today)}</SectionLabel>
                {g.items.map((tx, i) => {
                  const v = viewOf(tx, maps);
                  const sign = tx.type === 'income' ? 1 : tx.type === 'expense' ? -1 : 0;
                  const caption = [v.category?.name, v.account?.name].filter(Boolean).join(' · ');
                  return (
                    <ListRow
                      key={tx.id}
                      first={i === 0}
                      onPress={() => {
                        if (scrolling.current) return;
                        if (selecting) toggleSelected(tx.id);
                        else onOpenTx(tx.id);
                      }}
                      onLongPress={() => {
                        if (scrolling.current) return;
                        toggleSelected(tx.id);
                      }}
                      selected={selected.has(tx.id)}
                      leading={<IconBox icon={(v.category?.icon as IconName) || 'circle'} />}
                      title={tx.title || v.category?.name || (tx.type === 'transfer' ? 'Transfer' : 'Payment')}
                      caption={v.friend ? `Split with ${v.friend.name}` : caption}
                      end={
                        <Amount
                          minor={sign * tx.amountMinor}
                          currency={tx.currency}
                          signed
                          tone={sign > 0 ? 'pos' : 'default'}
                        />
                      }
                    />
                  );
                })}
              </View>
            ))
          )}
        </View>
      )}
      {confirm.dialog}
      {bulkPicker === 'category' ? (
        <PickerPopup
          title="Set category"
          selectedId={null}
          options={snap.categories
            .filter((k) => k.kind === bulkCategoryKind)
            .map((k) => ({ id: k.id, label: k.name, icon: k.icon as IconName }))}
          onSelect={(id) => runBulk({ categoryId: id })}
          onClose={() => setBulkPicker(null)}
        />
      ) : null}
      {bulkPicker === 'account' ? (
        <PickerPopup
          title="Move to account"
          selectedId={null}
          options={snap.accounts.map((a) => ({ id: a.id, label: a.name, caption: a.currency }))}
          onSelect={(id) =>
            confirm.ask({
              title: 'Move to this account?',
              body: 'Balances of the old and new accounts will change. Payments in another currency stay where they are.',
              confirmLabel: 'Move',
              onConfirm: () => runBulk({ accountId: id }),
            })
          }
          onClose={() => setBulkPicker(null)}
        />
      ) : null}
      {bulkPicker === 'tag' ? (
        <PickerPopup
          title="Add tag"
          selectedId={null}
          options={snap.tags.map((t) => ({ id: t.id, label: `#${t.name}` }))}
          onSelect={(id) => runBulk({ addTagIds: [id] })}
          onClose={() => setBulkPicker(null)}
        />
      ) : null}
    </ScrollView>
    <FilterSheet visible={filterOpen} value={txFilter} onChange={setTxFilter} onClose={() => setFilterOpen(false)} />
    {!selecting ? (
      <Animated.View
        pointerEvents="none"
        style={[styles.compactHead, { paddingTop: insets.top, backgroundColor: c.canvas }, compactStyle]}
      >
        <Text style={[type.title, { color: c.text, textAlign: 'center' }]}>Transactions</Text>
      </Animated.View>
    ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bulkBar: {
    flexDirection: 'row',
    gap: space.s1,
    paddingHorizontal: space.screen,
    paddingBottom: space.s2,
  },
  filterBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: space.half,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactHead: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 48 + 16,
    justifyContent: 'center',
    paddingBottom: space.s1,
  },
  header: {
    paddingHorizontal: space.screen,
    height: 48,
    justifyContent: 'center',
    marginBottom: space.s2,
  },
  selectHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s3,
  },
  selectAction: {
    minHeight: 48,
    justifyContent: 'center',
  },
  countRow: {
    paddingHorizontal: space.screen,
    marginTop: space.s3,
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: space.screen,
    paddingVertical: space.s6,
  },
});
