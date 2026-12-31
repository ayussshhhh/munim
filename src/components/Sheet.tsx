import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { IconButton, SPRING } from './ui';
import { ToastView } from './Toast';
import { EXIT_TIMING } from '../theme/motion';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

const OVERHANG = 400;
const FLING_DY = 60;

export function SheetHeader({ title, onClose, right }: { title: string; onClose: () => void; right?: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.header}>
      <Text style={[type.title, { color: c.text, flex: 1 }]} numberOfLines={1}>
        {title}
      </Text>
      {right}
      <IconButton icon="x" label="Close" onPress={onClose} />
    </View>
  );
}

// Bottom sheet. The Modal's onRequestClose handles Android Back. The pan responder sits only on the handle,
// so it never fights a ScrollView inside the sheet.
export function Sheet({
  visible,
  onClose,
  title,
  height,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  height: 'half' | 'full';
  children: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const p = useSharedValue(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      p.value = withSpring(1, SPRING);
    } else if (mounted) {
      p.value = withTiming(0, EXIT_TIMING, (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
  }, [visible, mounted, p]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderRelease: (_e, g) => {
        if (g.dy > FLING_DY || g.vy > 0.8) closeRef.current();
      },
    }),
  ).current;

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.value) * winH }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: p.value }));
  const sheetHeight = height === 'full' ? winH - insets.top - space.s4 : winH * 0.5;

  if (!mounted) return null;
  return (
    <Modal transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }, scrimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          {
            backgroundColor: c.surfaceRaised,
            borderTopWidth: 1,
            borderTopColor: c.rimTop,
            bottom: -OVERHANG,
            height: sheetHeight + OVERHANG,
            paddingBottom: insets.bottom + OVERHANG,
          },
          sheetStyle,
        ]}
      >
        <View {...pan.panHandlers} style={styles.handleArea} accessibilityLabel="Drag down to close">
          <View style={[styles.handle, { backgroundColor: c.border }]} />
        </View>
        {title ? <SheetHeader title={title} onClose={onClose} /> : null}
        <View style={{ flex: 1 }}>{children}</View>
      </Animated.View>
      <ToastView />
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    overflow: 'hidden',
  },
  handleArea: { alignItems: 'center', paddingVertical: space.s2 },
  handle: { width: 40, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s3, gap: space.s1 },
});
