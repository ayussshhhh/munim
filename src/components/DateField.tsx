import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Feather } from '@expo/vector-icons';
import { Text } from './Text';
import { longDate } from '../domain/dates';
import { toIsoDate } from '../domain/ledger';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// A date as YYYY-MM-DD ('' means none). Tapping opens the platform date picker.
export function DateField({
  label,
  value,
  onChange,
  placeholder = 'Not set',
  clearable = false,
  accessibilityLabel,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  placeholder?: string;
  clearable?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);

  const onPicked = (event: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (event.type === 'dismissed' || !picked) return;
    onChange(toIsoDate(picked));
  };

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        onPress={() => setOpen(true)}
        style={[styles.box, { borderColor: c.border }]}
      >
        <View style={{ flex: 1 }}>
          <Text style={[type.caption, { color: c.text2 }]}>{label}</Text>
          <Text style={[type.body, { color: value ? c.text : c.text2, lineHeight: 36 }]}>
            {value ? longDate(value) : placeholder}
          </Text>
        </View>
        {clearable && value ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label}`} hitSlop={15} onPress={() => onChange('')}>
            <Feather name="x" size={18} color={c.text2} />
          </Pressable>
        ) : (
          <Feather name="calendar" size={18} color={c.text2} />
        )}
      </Pressable>
      {open ? (
        <DateTimePicker
          value={value ? parseIso(value) : new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={onPicked}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: space.s2,
    paddingVertical: space.s1,
  },
});
