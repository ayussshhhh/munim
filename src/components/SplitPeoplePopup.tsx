import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Text } from './Text';
import { Popup } from './Popup';
import { Button, Caption, Chip, IconBox } from './ui';
import { MAX_SPLIT_FRIENDS } from '../domain/splits';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

// Pick who an expense is split with: any friends, up to the limit, or a saved group in one tap.
export function SplitPeoplePopup({
  selectedIds,
  onChange,
  onClose,
  onAddPerson,
}: {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  onClose: () => void;
  onAddPerson: () => void;
}) {
  const c = useColors();
  const { snap } = useStore();
  const [note, setNote] = React.useState<string | null>(null);

  const toggle = (id: string) => {
    setNote(null);
    if (selectedIds.includes(id)) return onChange(selectedIds.filter((x) => x !== id));
    if (selectedIds.length >= MAX_SPLIT_FRIENDS) return setNote(`A split can include up to ${MAX_SPLIT_FRIENDS} friends.`);
    onChange([...selectedIds, id]);
  };

  const pickGroup = (friendIds: string[]) => {
    const alive = friendIds.filter((id) => snap.friends.some((f) => f.id === id));
    onChange(alive.slice(0, MAX_SPLIT_FRIENDS));
    setNote(alive.length > MAX_SPLIT_FRIENDS ? `Only the first ${MAX_SPLIT_FRIENDS} friends were added.` : null);
  };

  return (
    <Popup
      title="Split with"
      onClose={onClose}
      footer={
        <View style={{ gap: space.s1 }}>
          <Button label="Done" wide onPress={onClose} />
          <Button label="Add person" variant="secondary" wide icon="plus" onPress={onAddPerson} />
        </View>
      }
    >
      <View style={{ gap: space.s1 }}>
        {snap.groups.length > 0 ? (
          <View style={{ gap: space.s1 }}>
            <Caption>Groups</Caption>
            <View style={styles.wrap}>
              {snap.groups.map((g) => (
                <Chip key={g.id} label={g.name} selected={false} onPress={() => pickGroup(g.friendIds)} />
              ))}
            </View>
          </View>
        ) : null}
        <Caption>{`${selectedIds.length} of ${MAX_SPLIT_FRIENDS} friends`}</Caption>
        {snap.friends.map((f) => {
          const on = selectedIds.includes(f.id);
          return (
            <Pressable
              key={f.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => toggle(f.id)}
              style={({ pressed }) => [styles.row, { backgroundColor: on ? c.accentTint : pressed ? c.chip : 'transparent' }]}
            >
              <IconBox icon="user" />
              <Text style={[type.row, { color: c.text, flex: 1 }]} numberOfLines={1}>
                {f.name}
              </Text>
              {on ? <Feather name="check" size={18} color={c.accent} /> : null}
            </Pressable>
          );
        })}
        {note ? <Caption tone="neg">{note}</Caption> : null}
      </View>
    </Popup>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s1, padding: space.s1, borderRadius: radius.lg },
});
