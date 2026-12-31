import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconBox, ListRow, SPRING, type IconName } from './ui';
import { FAB_SIZE, NAV_HEIGHT, NAV_INSET } from './FloatingNav';
import { useColors } from '../theme/useColors';
import { radius, space } from '../theme/tokens';
import { EXIT_TIMING } from '../theme/motion';

const SHEET_OVERHANG = 400;

// Round add button at the bottom right, beside the nav bar. It fades and shrinks away when hidden,
// and the nav bar moves to fill the row. It is not tappable while hidden.
export function AddFab({ onPress, visible }: { onPress: () => void; visible: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const scale = useSharedValue(1);
  const shown = useSharedValue(visible ? 1 : 0);
  useEffect(() => {
    shown.value = visible ? withSpring(1, SPRING) : withTiming(0, EXIT_TIMING);
  }, [visible, shown]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ scale: scale.value * (0.6 + 0.4 * shown.value) }],
  }));
  return (
    <View
      pointerEvents={visible ? 'box-none' : 'none'}
      style={[styles.fabWrap, { bottom: insets.bottom + NAV_INSET + (NAV_HEIGHT - FAB_SIZE) / 2 }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add"
        disabled={!visible}
        onPress={onPress}
        onPressIn={() => {
          scale.value = withSpring(0.9, SPRING);
        }}
        onPressOut={() => {
          scale.value = withSpring(1, SPRING);
        }}
        hitSlop={space.s1}
      >
        <Animated.View style={[styles.fab, { backgroundColor: c.accent }, style]}>
          <Feather name="plus" size={26} color={c.accentOn} />
        </Animated.View>
      </Pressable>
    </View>
  );
}

// Bottom menu opened by the add button. Two choices: speak an entry, or add one by form.
export function AddMenu({
  onClose,
  onSpeak,
  onAddTransaction,
  onSplitBill,
}: {
  onClose: () => void;
  onSpeak: () => void;
  onAddTransaction: () => void;
  onSplitBill: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const p = useSharedValue(0);
  useEffect(() => {
    // Clamped so the sheet never overshoots and leaves a gap at the bottom edge.
    p.value = withSpring(1, SPRING);
  }, [p]);

  const close = (then?: () => void) => {
    const done = () => {
      onClose();
      then?.();
    };
    p.value = withTiming(0, EXIT_TIMING, (finished) => {
      if (finished) runOnJS(done)();
    });
  };

  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.value) * 320 }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: p.value }));

  const items: { icon: IconName; title: string; caption: string; onPress: () => void }[] = [
    {
      icon: 'mic',
      title: 'Speak an entry',
      caption: 'Type or dictate an entry',
      onPress: () => close(onSpeak),
    },
    {
      icon: 'file-text',
      title: 'Add transaction',
      caption: 'Income or expense, with a friend split if you like',
      onPress: () => close(onAddTransaction),
    },
    {
      icon: 'users',
      title: 'Split a bill',
      caption: 'Share an expense with several friends',
      onPress: () => close(onSplitBill),
    },
  ];

  return (
    <Modal transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }, scrim]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close menu" />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            // The sheet is pushed 400px below the screen edge, so its padding includes that same 400px.
            { backgroundColor: c.surfaceRaised, borderTopWidth: 1, borderTopColor: c.rimTop, paddingBottom: insets.bottom + space.s3 + SHEET_OVERHANG },
            sheet,
          ]}
        >
          {items.map((it, i) => (
            <ListRow
              key={it.title}
              first={i === 0}
              onPress={it.onPress}
              leading={<IconBox icon={it.icon} />}
              title={it.title}
              caption={it.caption}
              end={<Feather name="chevron-right" size={18} color={c.text2} />}
            />
          ))}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fabWrap: {
    position: 'absolute',
    right: space.s3,
  },
  fab: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -SHEET_OVERHANG, // extends below the screen so the sheet never reveals what is underneath
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: space.s3,
  },
});
