import React, { useEffect, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Feather } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { TAB_TIMING } from '../theme/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../theme/useColors';
import { useStore } from '../state/store';
import { radius, space } from '../theme/tokens';
import type { IconName } from './ui';

export type TabKey = 'home' | 'transactions' | 'grow' | 'people';

const TABS: { key: TabKey; icon: IconName; label: string }[] = [
  { key: 'home', icon: 'home', label: 'Home' },
  { key: 'transactions', icon: 'list', label: 'Transactions' },
  { key: 'grow', icon: 'trending-up', label: 'Grow' },
  { key: 'people', icon: 'users', label: 'People' },
];

const LENS = 48;
export const NAV_HEIGHT = 68;
export const NAV_INSET = space.s2; // gap between the bar and the screen edge, and above it for the add button
export const FAB_SIZE = 56; // add button, sits to the right of the nav bar
const FAB_GAP = space.s2;
const MOVE = TAB_TIMING;

// Height the screens must keep clear at the bottom, so content can scroll past the nav.
export function navClearance(bottomInset: number): number {
  return bottomInset + NAV_INSET + NAV_HEIGHT + space.s2;
}

// Icon-only floating nav. The blur samples the screens behind it through blurTarget.
// The lens slides between tabs on a short ease-out. When the add button is hidden the bar widens to fill the row.
export function FloatingNav({
  active,
  onChange,
  blurTarget,
  addVisible,
}: {
  active: TabKey;
  onChange: (t: TabKey) => void;
  blurTarget: RefObject<View | null>;
  addVisible: boolean;
}) {
  const c = useColors();
  const { settings } = useStore();
  const insets = useSafeAreaInsets();
  // rowWidth is measured on the tab row itself (inside the border), so the lens lines up with the cells.
  const [rowWidth, setRowWidth] = useState(0);
  const tabWidth = rowWidth / TABS.length;
  const index = TABS.findIndex((t) => t.key === active);
  const lensX = useSharedValue(0);
  const right = useSharedValue(addVisible ? RIGHT_WITH_ADD : space.s3);

  useEffect(() => {
    right.value = withTiming(addVisible ? RIGHT_WITH_ADD : space.s3, MOVE);
  }, [addVisible, right]);

  useEffect(() => {
    if (tabWidth > 0) lensX.value = withTiming(index * tabWidth + (tabWidth - LENS) / 2, MOVE);
  }, [index, tabWidth, lensX]);

  const lensStyle = useAnimatedStyle(() => ({ transform: [{ translateX: lensX.value }] }));
  const wrapStyle = useAnimatedStyle(() => ({ right: right.value }));

  return (
    <Animated.View style={[styles.wrap, { bottom: insets.bottom + NAV_INSET }, wrapStyle]} pointerEvents="box-none">
      <View style={[styles.bar, { borderColor: c.glassRim }]}>
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={60}
          tint={settings.theme === 'light' ? 'light' : 'dark'}
          style={StyleSheet.absoluteFill}
        />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.glass }]} />
        <View style={styles.row} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
          {tabWidth > 0 ? (
            <Animated.View style={[styles.lens, { backgroundColor: c.accentTint }, lensStyle]} />
          ) : null}
          {TABS.map((t) => {
            const on = t.key === active;
            return (
              <Pressable
                key={t.key}
                accessibilityRole="tab"
                accessibilityLabel={t.label}
                accessibilityState={{ selected: on }}
                onPress={() => onChange(t.key)}
                android_ripple={null}
                style={styles.tab}
              >
                <Feather name={t.icon} size={22} color={on ? c.accent : c.text2} />
              </Pressable>
            );
          })}
        </View>
      </View>
    </Animated.View>
  );
}

const RIGHT_WITH_ADD = space.s3 + FAB_SIZE + FAB_GAP;

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: space.s3,
  },
  bar: {
    height: NAV_HEIGHT,
    borderRadius: radius.nav,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tab: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  lens: {
    position: 'absolute',
    left: 0,
    top: (NAV_HEIGHT - 2 - LENS) / 2, // the row is inside the bar's 1px top and bottom border
    width: LENS,
    height: LENS,
    borderRadius: radius.pill,
  },
});
