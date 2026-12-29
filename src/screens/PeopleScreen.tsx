import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Amount, Button, Caption, EmptyState, Field, IconButton, ListRow, Overlay, Score, Segmented, SectionLabel } from '../components/ui';
import { createFriend } from '../data/repository';
import { friendBalances, outstandingForSplit } from '../domain/ledger';
import { byId } from '../domain/lookup';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { SplitRanking } from '../components/SplitRanking';
import { space, type } from '../theme/tokens';
import { navClearance } from '../components/FloatingNav';

type Panel = 'people' | 'splits';

export function PeopleScreen({
  onOpenPerson,
  onOpenTx,
}: {
  onOpenPerson: (id: string) => void;
  onOpenTx: (id: string) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { snap, settings, refresh } = useStore();
  const [panel, setPanel] = useState<Panel>('people');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const balances = useMemo(
    () => friendBalances(snap.friends, snap.splits, snap.repayments, snap.transactions, snap.friendPayments),
    [snap],
  );
  const owedToYou = [...balances.values()].reduce((s, v) => (v > 0 ? s + v : s), 0);
  const youOwe = [...balances.values()].reduce((s, v) => (v < 0 ? s - v : s), 0);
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

  return (
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.s2, paddingBottom: navClearance(insets.bottom) }}>
      <View style={[styles.header, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text style={[type.screenTitle, { color: c.text }]}>People</Text>
        <IconButton icon="user-plus" label="Add person" onPress={() => setAdding(true)} />
      </View>
      {adding ? (
        <Overlay title="Add person" onClose={() => { setAdding(false); setError(null); }}>
          <View style={{ padding: space.screen, gap: space.s1 }}>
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
      <View style={{ paddingHorizontal: space.screen }}>
        <Segmented<Panel>
          options={[
            { value: 'people', label: 'People' },
            { value: 'splits', label: 'Splits' },
          ]}
          value={panel}
          onChange={setPanel}
        />
      </View>

      {panel === 'people' ? (
        <View>

          <View style={{ marginTop: space.s4 }}>
            <SectionLabel>Friends</SectionLabel>
            {snap.friends.length === 0 ? (
              <EmptyState title="No people yet" body="Add someone here, then split an expense with them from Add." />
            ) : null}
            {snap.friends.map((f, i) => {
              const bal = balances.get(f.id) ?? 0;
              const letter = bal > 0 ? 'O' : bal < 0 ? 'I' : 'E';
              const caption = bal > 0 ? 'Owes you' : bal < 0 ? 'You owe' : 'Even';
              return (
                <ListRow
                  key={f.id}
                  first={i === 0}
                  onPress={() => onOpenPerson(f.id)}
                  leading={<Score letter={letter} />}
                  title={f.name}
                  caption={caption}
                  end={<Amount minor={Math.abs(bal)} currency={settings.currency} tone={bal > 0 ? 'pos' : 'default'} />}
                />
              );
            })}
          </View>

          <View style={{ paddingHorizontal: space.screen, marginTop: space.s3 }}>
            <Caption>O owes you · I you owe · E even</Caption>
          </View>
        </View>
      ) : (
        <View>
          <View style={styles.totals}>
            <View style={{ flex: 1 }}>
              <Amount minor={owedToYou} currency={settings.currency} size="title" tone="pos" />
              <Caption>Owes you</Caption>
            </View>
            <View style={{ flex: 1 }}>
              <Amount minor={youOwe} currency={settings.currency} size="title" tone={youOwe > 0 ? 'neg' : 'default'} />
              <Caption>You owe</Caption>
            </View>
          </View>

          <View style={{ marginTop: space.s3 }}>
            <SplitRanking balances={balances} friends={snap.friends} currency={settings.currency} owedToYou={owedToYou} youOwe={youOwe} />
          </View>

          <View style={{ marginTop: space.s4 }}>
            <SectionLabel>Split ledger</SectionLabel>
            {snap.splits.length === 0 ? (
              <EmptyState title="No splits yet" body="Choose a person when you add an expense." />
            ) : null}
            {snap.splits.map((s, i) => {
              const tx = txById.get(s.transactionId);
              const friend = friendById.get(s.friendId);
              const left = outstandingForSplit(s, snap.repayments);
              return (
                <ListRow
                  key={s.id}
                  first={i === 0}
                  onPress={() => tx && onOpenTx(tx.id)}
                  title={tx?.title || 'Shared payment'}
                  caption={friend?.name ?? 'Friend'}
                  end={<Amount minor={left} currency={settings.currency} tone={left > 0 ? 'pos' : 'default'} />}
                />
              );
            })}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: space.screen,
    height: 48,
    justifyContent: 'center',
    marginBottom: space.s2,
  },
  totals: {
    flexDirection: 'row',
    gap: space.s2,
    paddingHorizontal: space.screen,
    marginTop: space.s3,
  },
});
