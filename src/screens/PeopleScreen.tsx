import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Amount, Button, Caption, EmptyState, Field, IconButton, Overlay, ProfileAvatar, SectionLabel } from '../components/ui';
import { PressFeedback } from '../components/Press';
import { useConfirm } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { createFriend, deleteFriend, updateFriend } from '../data/repository';
import { friendBalances, friendTotals, outstandingForSplit } from '../domain/ledger';
import { byId, initialsOf } from '../domain/lookup';
import { formatMoney } from '../domain/money';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, touch, type } from '../theme/tokens';
import { navClearance, useScrollNav } from '../components/FloatingNav';

export function PeopleScreen({
  onOpenPerson,
  onOpenTx,
  onScrollDirection,
  onOpenGroups,
}: {
  onOpenPerson: (id: string) => void;
  onOpenTx: (id: string) => void;
  onOpenGroups?: () => void;
  onScrollDirection?: (dir: 'down' | 'up') => void;
}) {
  const c = useColors();
  // While the list is dragged or coasting, rows ignore presses; a short press delay keeps a scroll from flashing a row.
  const { scrolling, scrollProps } = useScrollNav(onScrollDirection);
  const insets = useSafeAreaInsets();
  const { snap, settings, refresh } = useStore();
  const [showSettled, setShowSettled] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const toast = useToast();
  const { ask, dialog } = useConfirm();

  const balances = useMemo(
    () => friendBalances(snap.friends, snap.splits, snap.repayments, snap.transactions, snap.friendPayments),
    [snap],
  );
  const { owedToYouMinor: owedToYou, youOweMinor: youOwe } = useMemo(() => friendTotals(balances), [balances]);
  // Friends grouped by who owes whom, each group biggest balance first.
  const groups = useMemo(() => {
    const withBal = snap.friends.map((f) => ({ f, bal: balances.get(f.id) ?? 0 }));
    const sorted = (list: typeof withBal) => [...list].sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal));
    return {
      owes: sorted(withBal.filter((x) => x.bal > 0)),
      owed: sorted(withBal.filter((x) => x.bal < 0)),
      settled: sorted(withBal.filter((x) => x.bal === 0)),
    };
  }, [snap.friends, balances]);
  const splitRows = useMemo(() => {
    const rows = snap.splits.map((sp) => {
      const left = outstandingForSplit(sp, snap.repayments);
      return { sp, left, total: sp.friendShareMinor };
    });
    return { open: rows.filter((r) => r.left > 0), settled: rows.filter((r) => r.left <= 0) };
  }, [snap.splits, snap.repayments]);
  const txById = useMemo(() => byId(snap.transactions), [snap]);
  const friendById = useMemo(() => byId(snap.friends), [snap]);

  // Returns true when the person was added, so the pop-up knows to close.
  const addFriend = async (): Promise<boolean> => {
    setError(null);
    if (!name.trim()) {
      setError('Enter a name.');
      return false;
    }
    await createFriend(name, phone);
    setName('');
    setPhone('');
    await refresh();
    return true;
  };

  const editing = editId ? snap.friends.find((f) => f.id === editId) : undefined;
  const hasActivity = (id: string) =>
    snap.splits.some((x) => x.friendId === id) ||
    snap.friendPayments.some((x) => x.friendId === id) ||
    snap.transactions.some((x) => x.paidByFriendId === id) ||
    snap.planned.some((x) => x.paidByFriendId === id) ||
    snap.plannedSplits.some((x) => x.friendId === id);
  const locked = editing ? hasActivity(editing.id) : false;
  const fail = (e: unknown) => toast.show(e instanceof Error ? e.message : 'Something went wrong.', 'error');

  const renderSplit = (r: { sp: (typeof snap.splits)[number]; left: number; total: number }, i: number, open: boolean) => {
    const tx = txById.get(r.sp.transactionId);
    const friend = friendById.get(r.sp.friendId);
    const repaid = Math.max(0, r.total - Math.max(0, r.left));
    const frac = r.total > 0 ? Math.min(1, repaid / r.total) : 1;
    return (
      <PressFeedback
        key={r.sp.id}
        accessibilityRole="button"
        onPress={() => {
          if (!scrolling.current && tx) onOpenTx(tx.id);
        }}
        unstable_pressDelay={100}
        style={[styles.splitRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: c.divider }]}
      >
        <View style={styles.splitHead}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.row, { color: c.text }]} numberOfLines={1}>
              {tx?.title || 'Shared payment'}
            </Text>
            <Caption>{open ? `${friend?.name ?? 'Friend'} owes you` : 'Settled'}</Caption>
          </View>
          {open ? <Amount minor={r.left} currency={settings.currency} /> : null}
        </View>
        <View style={[styles.track, { backgroundColor: c.chip }]}>
          <View style={{ width: `${frac * 100}%`, height: '100%', borderRadius: space.half, backgroundColor: c.accent }} />
        </View>
        <Caption>{`${formatMoney(repaid, settings.currency)} of ${formatMoney(r.total, settings.currency)} repaid`}</Caption>
      </PressFeedback>
    );
  };

  const settledCount = groups.settled.length + splitRows.settled.length;
  const cardStyle = [styles.card, { backgroundColor: c.surface }];
  const personRow = (f: (typeof snap.friends)[number], bal: number, i: number) => (
    <PressFeedback
      key={f.id}
      accessibilityRole="button"
      onPress={() => {
        if (!scrolling.current) onOpenPerson(f.id);
      }}
      onLongPress={() => {
        if (scrolling.current) return;
        setEditName(f.name);
        setEditId(f.id);
      }}
      delayLongPress={350}
      unstable_pressDelay={100}
      style={[styles.personRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: c.divider }]}
    >
      <ProfileAvatar avatar="" initials={initialsOf(f.name)} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.row, { color: c.text }]} numberOfLines={1}>
          {f.name}
        </Text>
        <Caption>{bal > 0 ? 'Owes you' : bal < 0 ? 'You owe' : 'Settled'}</Caption>
      </View>
      {bal === 0 ? null : <Amount minor={Math.abs(bal)} currency={settings.currency} />}
    </PressFeedback>
  );

  return (
    <ScrollView {...scrollProps} contentContainerStyle={{ paddingTop: insets.top + space.s2, paddingBottom: navClearance(insets.bottom, settings.aiEnabled) }}>
      <View style={[styles.header, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text style={[type.screenTitle, { color: c.text }]}>People</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s1 }}>
          {onOpenGroups ? <IconButton icon="users" label="Groups" onPress={onOpenGroups} /> : null}
          <IconButton icon="user-plus" label="Add person" onPress={() => setAdding(true)} />
        </View>
      </View>
      {adding ? (
        <Overlay title="Add person" onClose={() => { setAdding(false); setError(null); }}>
          <View style={{ padding: space.screen, gap: space.s2 }}>
            <Field
              placeholder="Name"
              accessibilityLabel="Name of person"
              value={name}
              autoFocus
              onChangeText={(t) => {
                setError(null);
                setName(t);
              }}
              returnKeyType="next"
            />
            <Field
              placeholder="Phone (optional, with country code)"
              accessibilityLabel="Phone number"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              returnKeyType="done"
              onSubmitEditing={() => void addFriend()}
            />
            {error ? <Caption tone="neg">{error}</Caption> : null}
            <Button
              label="Add person"
              wide
              onPress={async () => {
                if (await addFriend()) setAdding(false);
              }}
            />
          </View>
        </Overlay>
      ) : null}
      {dialog}
      {editing ? (
        <Overlay title="Edit person" onClose={() => setEditId(null)}>
          <View style={{ padding: space.screen, gap: space.s2 }}>
            <Field placeholder="Name" accessibilityLabel="Name of person" value={editName} autoFocus onChangeText={setEditName} />
            <Button
              label="Save"
              wide
              disabled={!editName.trim()}
              onPress={async () => {
                try {
                  await updateFriend(editing.id, editName);
                  await refresh();
                  setEditId(null);
                } catch (e) {
                  fail(e);
                }
              }}
            />
            <Button
              label="Delete"
              variant="secondary"
              wide
              disabled={locked}
              onPress={() =>
                ask({
                  title: `Delete ${editing.name}?`,
                  confirmLabel: 'Delete',
                  destructive: true,
                  onConfirm: async () => {
                    try {
                      await deleteFriend(editing.id);
                      await refresh();
                      setEditId(null);
                    } catch (e) {
                      fail(e);
                    }
                  },
                })
              }
            />
            {locked ? <Caption>Has activity, can't delete</Caption> : null}
          </View>
        </Overlay>
      ) : null}
      <View style={[styles.totals, { backgroundColor: c.surface }]}>
        <View style={{ flex: 1, gap: space.s1 }}>
          <Caption>Owes you</Caption>
          <Amount minor={owedToYou} currency={settings.currency} size="title" />
        </View>
        <View style={{ flex: 1, gap: space.s1 }}>
          <Caption>You owe</Caption>
          <Amount minor={youOwe} currency={settings.currency} size="title" />
        </View>
      </View>

      {snap.friends.length === 0 ? (
        <View style={{ marginTop: space.s4 }}>
          <EmptyState title="No people yet" body="Add someone here, then split an expense with them from Add." />
        </View>
      ) : (
        ([
          ['Owes you', groups.owes],
          ['You owe', groups.owed],
        ] as const).map(([label, list]) =>
          list.length === 0 ? null : (
            <View key={label} style={{ marginTop: space.s4 }}>
              <SectionLabel>{label}</SectionLabel>
              <View style={cardStyle}>{list.map(({ f, bal }, i) => personRow(f, bal, i))}</View>
            </View>
          )
        )
      )}

      <View style={{ marginTop: space.s4 }}>
        <SectionLabel>Open splits</SectionLabel>
        {splitRows.open.length === 0 ? (
          <View style={[cardStyle, styles.cardPad]}>
            <Caption>{snap.splits.length === 0 ? 'No splits yet. Choose a person when you add an expense.' : 'No open splits.'}</Caption>
          </View>
        ) : (
          <View style={cardStyle}>{splitRows.open.map((r, i) => renderSplit(r, i, true))}</View>
        )}
      </View>

      {settledCount > 0 ? (
        <View style={{ marginTop: space.s4 }}>
          <SectionLabel>{`Settled (${settledCount})`}</SectionLabel>
          <View style={cardStyle}>
            <PressFeedback
              accessibilityRole="button"
              onPress={() => {
                if (!scrolling.current) setShowSettled((v) => !v);
              }}
              unstable_pressDelay={100}
              style={styles.settledRow}
            >
              <Text style={[type.label, { color: c.text2 }]}>{showSettled ? 'Hide settled' : 'Show settled'}</Text>
            </PressFeedback>
            {showSettled
              ? [
                  ...groups.settled.map(({ f, bal }) => personRow(f, bal, 1)),
                  ...splitRows.settled.map((r) => renderSplit(r, 1, false)),
                ]
              : null}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: space.screen,
    height: 48,
    justifyContent: 'center',
  },
  card: {
    marginHorizontal: space.screen,
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  cardPad: {
    padding: space.s2,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    minHeight: 64,
    paddingHorizontal: space.s2,
    paddingVertical: space.s1,
  },
  settledRow: {
    minHeight: touch,
    justifyContent: 'center',
    paddingHorizontal: space.s2,
  },
  splitRow: {
    padding: space.s2,
    gap: space.s1,
  },
  splitHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
  },
  track: {
    height: space.half,
    borderRadius: space.half,
    overflow: 'hidden',
  },
  totals: {
    flexDirection: 'row',
    gap: space.s2,
    marginHorizontal: space.screen,
    marginTop: space.s3,
    padding: space.s2,
    borderRadius: radius.xl,
  },
});
