import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Text } from './Text';
import { Button, Caption, Field, IconBox, type IconName } from './ui';
import { Popup } from './Popup';
import { IconPicker } from './IconPicker';
import { createCategory, createFriend } from '../data/repository';
import { useStore } from '../state/store';
import type { Account, CategoryKind } from '../domain/types';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

// Accounts to offer in a picker. Archived accounts are hidden, but their balances and old payments stay.
export function activeAccounts(accounts: Account[]): Account[] {
  return accounts.filter((a) => !a.archived);
}

export interface PickOption {
  id: string;
  label: string;
  icon?: IconName;
  caption?: string;
  indent?: boolean;
}

// A list of choices in a pop-up. Used for who paid, who to split with, and similar single choices.
export function PickerPopup({
  title,
  options,
  selectedId,
  onSelect,
  onClose,
  footer,
}: {
  title: string;
  options: PickOption[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
  footer?: React.ReactNode;
}) {
  const c = useColors();
  return (
    <Popup title={title} onClose={onClose} footer={footer}>
      <View style={{ gap: space.s1 }}>
        {options.map((o) => {
          const on = o.id === selectedId;
          return (
            <Pressable
              key={o.id || 'none'}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                onSelect(o.id);
                onClose();
              }}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: on ? c.accentTint : pressed ? c.chip : 'transparent', marginLeft: o.indent ? space.s4 : 0 },
              ]}
            >
              {o.icon ? <IconBox icon={o.icon} /> : null}
              <View style={{ flex: 1 }}>
                <Text style={[type.row, { color: c.text }]} numberOfLines={1}>
                  {o.label}
                </Text>
                {o.caption ? <Caption>{o.caption}</Caption> : null}
              </View>
              {on ? <Feather name="check" size={18} color={c.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Popup>
  );
}

// Creates a person without leaving the add payment page. Returns the new person's id.
export function AddPersonPopup({ onCreated, onClose }: { onCreated: (id: string) => void; onClose: () => void }) {
  const { refresh } = useStore();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError('Enter a name.');
    const friend = await createFriend(name, phone);
    await refresh();
    onCreated(friend.id);
    onClose();
  };

  return (
    <Popup
      title="Add person"
      onClose={onClose}
      footer={<Button label="Add person" wide onPress={save} />}
    >
      <View style={{ gap: space.s1 }}>
        <Field placeholder="Name" accessibilityLabel="Name of person" value={name} onChangeText={setName} autoFocus />
        <Field placeholder="Phone (optional)" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        {error ? <Caption tone="neg">{error}</Caption> : null}
      </View>
    </Popup>
  );
}

// Category choice with sub-categories shown under their parent, and an inline form to add one.
// In multi mode the list stays open and ticks categories (used by budgets). A category whose parent is ticked is included already.
export function CategoryPopup({
  kind,
  selectedId,
  onSelect,
  onClose,
  multi = false,
  selectedIds,
  onToggle,
}: {
  kind: CategoryKind;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onClose: () => void;
  multi?: boolean;
  selectedIds?: string[];
  onToggle?: (id: string) => void;
}) {
  const c = useColors();
  const { snap, refresh } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>('tag');
  const [parentId, setParentId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cats = useMemo(() => snap.categories.filter((k) => k.kind === kind), [snap, kind]);
  const roots = cats.filter((k) => !k.parentId);
  const childrenOf = (id: string) => cats.filter((k) => k.parentId === id);

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError('Give the category a name.');
    const created = await createCategory({ name, kind, icon, parentId });
    await refresh();
    if (multi) onToggle?.(created.id);
    else onSelect?.(created.id);
    onClose();
  };

  if (adding) {
    return (
      <Popup
        title="New category"
        onClose={onClose}
        footer={
          <View style={{ gap: space.s1 }}>
            <Button label="Add category" wide onPress={save} />
            <Button label="Back to list" variant="ghost" wide onPress={() => setAdding(false)} />
          </View>
        }
      >
        <View style={{ gap: space.s2 }}>
          <Field placeholder="Name" accessibilityLabel="Category name" value={name} onChangeText={setName} autoFocus />
          <Caption>Under (optional)</Caption>
          <View style={styles.chips}>
            <Pressable onPress={() => setParentId(null)} style={[styles.chip, { backgroundColor: parentId === null ? c.accentTint : c.chip }]}>
              <Text style={[type.caption, { color: c.text }]}>None</Text>
            </Pressable>
            {roots.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => setParentId(r.id)}
                style={[styles.chip, { backgroundColor: parentId === r.id ? c.accentTint : c.chip }]}
              >
                <Text style={[type.caption, { color: c.text }]}>{r.name}</Text>
              </Pressable>
            ))}
          </View>
          <IconPicker value={icon} onChange={setIcon} />
          {error ? <Caption tone="neg">{error}</Caption> : null}
        </View>
      </Popup>
    );
  }

  const ids = selectedIds ?? [];
  const rows: (PickOption & { parentId?: string })[] = [];
  for (const r of roots) {
    rows.push({ id: r.id, label: r.name, icon: r.icon as IconName });
    for (const ch of childrenOf(r.id)) {
      rows.push({ id: ch.id, label: ch.name, icon: ch.icon as IconName, indent: true, parentId: r.id });
    }
  }

  const newButton = <Button label="New category" variant="secondary" wide icon="plus" onPress={() => setAdding(true)} />;

  return (
    <Popup
      title="Category"
      onClose={onClose}
      footer={
        multi ? (
          <View style={{ gap: space.s1 }}>
            <Button label="Done" wide onPress={onClose} />
            {newButton}
          </View>
        ) : (
          newButton
        )
      }
    >
      <View style={{ gap: space.s1 }}>
        {multi ? null : (
          <Pressable
            onPress={() => {
              onSelect?.('');
              onClose();
            }}
            style={[styles.row, { backgroundColor: selectedId === null ? c.accentTint : 'transparent' }]}
          >
            <Text style={[type.row, { color: c.text2, flex: 1 }]}>No category</Text>
            {selectedId === null ? <Feather name="check" size={18} color={c.accent} /> : null}
          </Pressable>
        )}
        {rows.map((o) => {
          const covered = !!o.parentId && ids.includes(o.parentId);
          const on = multi ? ids.includes(o.id) : o.id === selectedId;
          const showCheck = on && !covered;
          return (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: covered }}
              disabled={covered}
              onPress={() => {
                if (multi) {
                  onToggle?.(o.id);
                  return;
                }
                onSelect?.(o.id);
                onClose();
              }}
              style={[styles.row, { backgroundColor: on && !multi ? c.accentTint : 'transparent', marginLeft: o.indent ? space.s4 : 0 }]}
            >
              {o.icon ? <IconBox icon={o.icon} /> : null}
              <View style={{ flex: 1 }}>
                <Text style={[type.row, { color: covered ? c.text3 : c.text }]} numberOfLines={1}>
                  {o.label}
                </Text>
                {covered ? <Caption>Included with parent</Caption> : null}
              </View>
              {showCheck ? <Feather name="check" size={18} color={c.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Popup>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
    minHeight: 48,
    paddingHorizontal: space.s1,
    borderRadius: radius.lg,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s1,
  },
  chip: {
    paddingHorizontal: space.s2,
    height: space.s5,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
