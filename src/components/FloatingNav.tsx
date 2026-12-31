import React, { useEffect, useRef, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { BlurView } from 'expo-blur';
import { Icon } from './Icon';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { TAB_TIMING } from '../theme/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../theme/useColors';
import { useStore } from '../state/store';
import { radius, space, type } from '../theme/tokens';
import { Text } from './Text';
import { SPRING, type IconName } from './ui';

export type TabKey = 'home' | 'transactions' | 'plan' | 'grow' | 'people';

const TABS: { key: TabKey; icon: IconName; label: string }[] = [
  { key: 'home', icon: 'home', label: 'Home' },
  { key: 'transactions', icon: 'list', label: 'Transactions' },
  { key: 'plan', icon: 'target', label: 'Plan' },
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
export const ASK_HEIGHT = 44;
export function navClearance(bottomInset: number, withAsk = false): number {
  return bottomInset + NAV_INSET + NAV_HEIGHT + space.s2 + (withAsk ? ASK_HEIGHT + space.s1 : 0);
}

const SCROLL_HYSTERESIS = 12;

// Scroll props for a tab screen's main list. Reports 'down' / 'up' (with a hysteresis) so the nav can collapse,
// and keeps `scrolling` true while the list is dragged or coasting, so a touch that lands mid-scroll never opens a row.
export function useScrollNav(onScrollDirection?: (dir: 'down' | 'up') => void) {
  const scrolling = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirRef = useRef<'down' | 'up'>('up');
  const anchorRef = useRef(0);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  const start = () => {
    clear();
    scrolling.current = true;
  };
  const end = () => {
    clear();
    timer.current = setTimeout(() => {
      scrolling.current = false;
    }, 120);
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = Math.max(0, e.nativeEvent.contentOffset.y);
    if (y <= 0 && dirRef.current !== 'up') {
      dirRef.current = 'up';
      anchorRef.current = 0;
      onScrollDirection?.('up');
    }
    if (dirRef.current === 'down') {
      if (y > anchorRef.current) anchorRef.current = y;
      else if (anchorRef.current - y > SCROLL_HYSTERESIS) {
        dirRef.current = 'up';
        anchorRef.current = y;
        onScrollDirection?.('up');
      }
    } else {
      if (y < anchorRef.current) anchorRef.current = y;
      else if (y - anchorRef.current > SCROLL_HYSTERESIS && y > 0) {
        dirRef.current = 'down';
        anchorRef.current = y;
        onScrollDirection?.('down');
      }
    }
  };
  return {
    scrolling,
    scrollProps: {
      onScroll,
      scrollEventThrottle: 16,
      onScrollBeginDrag: start,
      onMomentumScrollBegin: start,
      onScrollEndDrag: end,
      onMomentumScrollEnd: end,
    },
  };
}

// Icon-only floating nav. The blur samples the screens behind it through blurTarget.
// The lens slides between tabs on a short ease-out. When the add button is hidden the bar widens to fill the row.
export function FloatingNav({
  active,
  onChange,
  blurTarget,
  addVisible,
  compact,
}: {
  active: TabKey;
  onChange: (t: TabKey) => void;
  blurTarget: RefObject<View | null>;
  addVisible: boolean;
  compact: boolean; // collapse the bar into one circle showing the active tab; tapping it restores the bar
}) {
  const c = useColors();
  const { width: winW } = useWindowDimensions();
  const comp = useSharedValue(compact ? 1 : 0);
  useEffect(() => {
    comp.value = withSpring(compact ? 1 : 0, SPRING);
  }, [compact, comp]);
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
  // Compact: the wrap shrinks to a NAV_HEIGHT circle at the left by pulling its right edge in.
  const wrapStyle = useAnimatedStyle(() => {
    const collapsedRight = winW - space.s3 - NAV_HEIGHT;
    return { right: right.value + (collapsedRight - right.value) * comp.value };
  });
  const rowFade = useAnimatedStyle(() => ({ opacity: 1 - comp.value }));
  const dotFade = useAnimatedStyle(() => ({ opacity: comp.value }));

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
        <Animated.View
          style={[styles.row, rowFade]}
          pointerEvents={compact ? 'none' : 'auto'}
          onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}
        >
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
                <Icon name={t.icon} size={22} color={on ? c.accent : c.text2} />
              </Pressable>
            );
          })}
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, dotFade]} pointerEvents={compact ? 'auto' : 'none'}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Show navigation"
            onPress={() => onChange(active)}
            android_ripple={null}
            style={styles.collapsed}
          >
            <Icon name={TABS[index].icon} size={22} color={c.accent} />
          </Pressable>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

export const RIGHT_WITH_ADD = space.s3 + FAB_SIZE + FAB_GAP;

// Tap target above the nav that opens the assistant. Not a TextInput, so the keyboard never covers the tabs.
export function AskBar({
  onPress,
  blurTarget,
  addVisible,
  compact,
}: {
  onPress: () => void;
  blurTarget: RefObject<View | null>;
  addVisible: boolean;
  compact: boolean; // slide down into the nav row, between the collapsed circle and the add button
}) {
  const c = useColors();
  const { settings } = useStore();
  const insets = useSafeAreaInsets();
  const right = useSharedValue(addVisible ? RIGHT_WITH_ADD : space.s3);
  useEffect(() => {
    right.value = withTiming(addVisible ? RIGHT_WITH_ADD : space.s3, MOVE);
  }, [addVisible, right]);
  const comp = useSharedValue(compact ? 1 : 0);
  useEffect(() => {
    comp.value = withSpring(compact ? 1 : 0, SPRING);
  }, [compact, comp]);
  // Full: a short pill above the nav. Compact: the same height and corners as the nav bar, filling the row
  // between the collapsed circle and the add button (or the screen edge), so the two read as one row.
  const bottomFull = insets.bottom + NAV_INSET + NAV_HEIGHT + space.s1;
  const bottomCompact = insets.bottom + NAV_INSET;
  const wrapStyle = useAnimatedStyle(() => ({
    right: right.value,
    left: space.s3 + (NAV_HEIGHT + FAB_GAP) * comp.value,
    bottom: bottomFull + (bottomCompact - bottomFull) * comp.value,
    height: ASK_HEIGHT + (NAV_HEIGHT - ASK_HEIGHT) * comp.value,
  }));
  return (
    <Animated.View
      style={[styles.wrap, wrapStyle]}
      pointerEvents="box-none"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ask Munim AI"
        onPress={onPress}
        hitSlop={2}
        android_ripple={null}
        style={[styles.ask, { borderColor: c.glassRim }]}
      >
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={60}
          tint={settings.theme === 'light' ? 'light' : 'dark'}
          style={StyleSheet.absoluteFill}
        />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.glass }]} />
        <Icon name="search" size={18} color={c.text2} />
        <Text numberOfLines={1} style={[type.body, { color: c.text2, marginLeft: space.s1, flexShrink: 1 }]}>
          {compact ? 'Ask' : 'Ask Munim AI'}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ask: {
    flex: 1,
    borderRadius: radius.nav,
    borderWidth: 1,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.s2,
  },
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
  collapsed: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
