import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors } from '../theme/tokens';

export type TabKey = 'home' | 'activity' | 'profile' | 'more';

const tabs: { key: TabKey; icon: 'home' | 'time' | 'person' | 'ellipsis-horizontal'; outline: 'home-outline' | 'time-outline' | 'person-outline' | 'ellipsis-horizontal'; label: string }[] = [
  { key: 'home', icon: 'home', outline: 'home-outline', label: 'Home' },
  { key: 'activity', icon: 'time', outline: 'time-outline', label: 'Activity' },
  { key: 'profile', icon: 'person', outline: 'person-outline', label: 'Profile' },
  { key: 'more', icon: 'ellipsis-horizontal', outline: 'ellipsis-horizontal', label: 'More' },
];

type Props = {
  active: TabKey | null;
  onSelect: (tab: TabKey) => void;
  onAssistant: () => void;
};

export function FloatingNav({ active, onSelect, onAssistant }: Props) {
  return (
    <View style={styles.row} pointerEvents="box-none">
      <View style={styles.pill}>
        {tabs.map((tab) => {
          const selected = tab.key === active;
          return (
            <Pressable
              key={tab.key}
              accessibilityLabel={tab.label}
              onPress={() => onSelect(tab.key)}
              style={[styles.item, selected && styles.itemActive]}
            >
              <Ionicons
                name={selected ? tab.icon : tab.outline}
                size={22}
                color={colors.textPrimary}
              />
            </Pressable>
          );
        })}
      </View>
      <Pressable style={styles.ai} accessibilityLabel="Ask Munim" onPress={onAssistant}>
        <Ionicons name="sparkles" size={22} color={colors.textPrimary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.control,
    borderRadius: 32,
    height: 64,
    paddingHorizontal: 8,
  },
  item: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemActive: { backgroundColor: colors.selected },
  ai: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.accentAi,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
