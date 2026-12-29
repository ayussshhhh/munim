import React from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '../theme/useColors';
import { radius, space } from '../theme/tokens';
import type { IconName } from './ui';

// Icons a category can use. Names are Feather icons, and existing categories already store these names.
export const CATEGORY_ICONS: IconName[] = [
  'shopping-cart', 'coffee', 'navigation', 'file-text', 'shopping-bag', 'repeat', 'heart', 'more-horizontal',
  'briefcase', 'plus-circle', 'home', 'zap', 'film', 'book', 'gift', 'smartphone',
  'wifi', 'truck', 'music', 'tool', 'scissors', 'award', 'star', 'droplet',
];

const COLS = 6;

// Grid of icons sized to the screen width, so the rows fill edge to edge with 8pt gaps.
export function IconPicker({ value, onChange }: { value: string; onChange: (icon: IconName) => void }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const cell = (width - space.screen * 2 - space.s1 * (COLS - 1)) / COLS;
  return (
    <View style={styles.grid}>
      {CATEGORY_ICONS.map((icon) => {
        const on = value === icon;
        return (
          <Pressable
            key={icon}
            accessibilityRole="button"
            accessibilityLabel={icon}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(icon)}
            style={[
              styles.cell,
              { width: cell, height: cell, backgroundColor: on ? c.accentTint : c.surface, borderColor: on ? c.accent : 'transparent' },
            ]}
          >
            <Feather name={icon} size={22} color={on ? c.accent : c.text} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s1,
  },
  cell: {
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
