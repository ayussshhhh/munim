import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Sheet } from './Sheet';
import { DateField } from './DateField';
import { Text } from './Text';
import { Button, Chip, Field, SectionLabel } from './ui';
import { useStore } from '../state/store';
import { fromMinor, parseAmount, toMinor } from '../domain/money';
import { EMPTY_FILTER, type TxFilter } from '../domain/txFilter';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export function FilterSheet({
  visible,
  value,
  onChange,
  onClose,
}: {
  visible: boolean;
  value: TxFilter;
  onChange: (f: TxFilter) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const { snap, settings } = useStore();
  const { accounts, categories, friends } = snap;
  const cur = settings.currency;
  const [minText, setMinText] = useState(value.minMinor !== undefined ? String(fromMinor(value.minMinor, cur)) : '');
  const [maxText, setMaxText] = useState(value.maxMinor !== undefined ? String(fromMinor(value.maxMinor, cur)) : '');
  const set = (patch: Partial<TxFilter>) => onChange({ ...value, ...patch });
  const setAmount = (which: 'minMinor' | 'maxMinor', text: string) => {
    if (which === 'minMinor') setMinText(text);
    else setMaxText(text);
    const n = parseAmount(text);
    set({ [which]: n === null ? undefined : toMinor(n, cur) });
  };
  const reset = () => {
    setMinText('');
    setMaxText('');
    onChange({ ...EMPTY_FILTER, accountIds: [], categoryIds: [], friendIds: [] });
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Filter" height="full">
      <ScrollView contentContainerStyle={{ padding: space.s3, gap: space.s4 }} keyboardShouldPersistTaps="handled">
        <View style={styles.section}>
          <SectionLabel style={styles.label}>Date</SectionLabel>
          <DateField label="From" value={value.from ?? ''} onChange={(v) => set({ from: v || undefined })} clearable />
          <DateField label="To" value={value.to ?? ''} onChange={(v) => set({ to: v || undefined })} clearable />
        </View>
        <View style={styles.section}>
          <SectionLabel style={styles.label}>Amount</SectionLabel>
          <Field label="Minimum" keyboardType="decimal-pad" value={minText} onChangeText={(t) => setAmount('minMinor', t)} />
          <Field label="Maximum" keyboardType="decimal-pad" value={maxText} onChangeText={(t) => setAmount('maxMinor', t)} />
        </View>
        <View style={styles.section}>
          <SectionLabel style={styles.label}>Account</SectionLabel>
          <View style={styles.wrap}>
            {accounts.map((a) => (
              <Chip key={a.id} label={a.name} selected={value.accountIds.includes(a.id)} onPress={() => set({ accountIds: toggle(value.accountIds, a.id) })} />
            ))}
          </View>
        </View>
        <View style={styles.section}>
          <SectionLabel style={styles.label}>Category</SectionLabel>
          <View style={styles.wrap}>
            {categories.map((k) => (
              <Chip key={k.id} label={k.name} selected={value.categoryIds.includes(k.id)} onPress={() => set({ categoryIds: toggle(value.categoryIds, k.id) })} />
            ))}
          </View>
        </View>
        <View style={styles.section}>
          <SectionLabel style={styles.label}>Friend</SectionLabel>
          {friends.length === 0 ? <Text style={[type.caption, { color: c.text2 }]}>No friends yet.</Text> : null}
          <View style={styles.wrap}>
            {friends.map((f) => (
              <Chip key={f.id} label={f.name} selected={value.friendIds.includes(f.id)} onPress={() => set({ friendIds: toggle(value.friendIds, f.id) })} />
            ))}
          </View>
        </View>
        <View style={styles.section}>
          <SectionLabel style={styles.label}>Split</SectionLabel>
          <View style={styles.wrap}>
            <Chip label="Split" selected={value.hasSplit === true} onPress={() => set({ hasSplit: value.hasSplit === true ? undefined : true })} />
            <Chip label="Not split" selected={value.hasSplit === false} onPress={() => set({ hasSplit: value.hasSplit === false ? undefined : false })} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: space.s2 }}>
          <View style={{ flex: 1 }}>
            <Button label="Reset" variant="ghost" wide onPress={reset} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Done" wide onPress={onClose} />
          </View>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.s2 },
  label: { paddingHorizontal: 0, marginBottom: 0 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s1 },
});
