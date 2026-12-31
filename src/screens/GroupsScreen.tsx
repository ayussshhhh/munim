import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useConfirm } from '../components/ConfirmDialog';
import { Button, Caption, Chip, Field, ListRow, Overlay, SectionLabel } from '../components/ui';
import { createGroup, deleteGroup, updateGroup } from '../data/repository';
import { MAX_SPLIT_FRIENDS } from '../domain/splits';
import { useStore } from '../state/store';
import { space } from '../theme/tokens';

// Named sets of friends, such as "Trip". Pick one in the add form to fill in who an expense is split with.
export function GroupsScreen({ onClose }: { onClose: () => void }) {
  const { snap, refresh } = useStore();
  const { ask, dialog } = useConfirm();
  // A group id, 'new', or null for the list.
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const existing = editing && editing !== 'new' ? snap.groups.find((g) => g.id === editing) : undefined;
  const [name, setName] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const open = (target: string | 'new') => {
    const g = target === 'new' ? undefined : snap.groups.find((x) => x.id === target);
    setName(g?.name ?? '');
    setIds(g ? g.friendIds.filter((id) => snap.friends.some((f) => f.id === id)) : []);
    setError(null);
    setEditing(target);
  };

  const toggle = (id: string) => {
    setError(null);
    if (ids.includes(id)) return setIds(ids.filter((x) => x !== id));
    if (ids.length >= MAX_SPLIT_FRIENDS) return setError(`A group can hold up to ${MAX_SPLIT_FRIENDS} friends.`);
    setIds([...ids, id]);
  };

  const save = async () => {
    setError(null);
    try {
      if (existing) await updateGroup(existing.id, name, ids);
      else await createGroup(name, ids);
      await refresh();
      setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the group.');
    }
  };

  const remove = () => {
    if (!existing) return;
    ask({
      title: `Delete ${existing.name}?`,
      body: 'Past splits keep their friends. Only the saved group is removed.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteGroup(existing.id);
        await refresh();
        setEditing(null);
      },
    });
  };

  const nameOf = (id: string) => snap.friends.find((f) => f.id === id)?.name ?? 'Person';

  return (
    <Overlay title={editing === null ? 'Groups' : existing ? 'Edit group' : 'New group'} onClose={editing === null ? onClose : () => setEditing(null)}>
      {dialog}
      <ScrollView contentContainerStyle={{ paddingBottom: space.s6 }} keyboardShouldPersistTaps="handled">
        {editing === null ? (
          <View>
            {snap.groups.map((g, i) => (
              <ListRow
                key={g.id}
                first={i === 0}
                onPress={() => open(g.id)}
                title={g.name}
                caption={g.friendIds.map(nameOf).join(', ') || 'No friends'}
              />
            ))}
            <View style={{ padding: space.screen, gap: space.s1 }}>
              {snap.groups.length === 0 ? <Caption>No groups yet. A group is a saved set of friends you split with often.</Caption> : null}
              <Button
                label="New group"
                variant="secondary"
                wide
                icon="plus"
                disabled={snap.friends.length === 0}
                onPress={() => open('new')}
              />
              {snap.friends.length === 0 ? <Caption>Add people first, then group them here.</Caption> : null}
            </View>
          </View>
        ) : (
          <View style={{ padding: space.screen, gap: space.s2 }}>
            <Field placeholder="Group name, for example Trip" accessibilityLabel="Group name" value={name} onChangeText={setName} />
            <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>{`Friends (${ids.length} of ${MAX_SPLIT_FRIENDS})`}</SectionLabel>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s1 }}>
              {snap.friends.map((f) => (
                <Chip key={f.id} label={f.name} selected={ids.includes(f.id)} onPress={() => toggle(f.id)} />
              ))}
            </View>
            {error ? <Caption tone="neg">{error}</Caption> : null}
            <Button label="Save group" wide onPress={() => void save()} />
            {existing ? <Button label="Delete group" variant="ghost" wide onPress={remove} /> : null}
          </View>
        )}
      </ScrollView>
    </Overlay>
  );
}
