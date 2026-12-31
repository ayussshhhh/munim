import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { PressFeedback } from './Press';
import { ToastView, useToast } from './Toast';
import { Button, SectionLabel, SPRING } from './ui';
import { EXIT_TIMING } from '../theme/motion';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

const TIERS = [
  { emoji: '☕', amount: '₹80', label: 'Coffee' },
  { emoji: '🍪', amount: '₹200', label: 'Snack' },
  { emoji: '🍱', amount: '₹500', label: 'Meal' },
];
const OVERHANG = 400;

// Bottom sheet for supporting the developer. Payments are not live yet, so each tier only shows a toast.
export function SupportSheet({ onClose }: { onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withSpring(1, SPRING);
  }, [p]);
  const close = () => {
    p.value = withTiming(0, EXIT_TIMING, (finished) => {
      if (finished) runOnJS(onClose)();
    });
  };
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.value) * 600 }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: p.value }));
  return (
    <Modal transparent animationType="none" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }, scrimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          { backgroundColor: c.surfaceRaised, borderTopWidth: 1, borderTopColor: c.rimTop, bottom: -OVERHANG, paddingBottom: space.s5 + insets.bottom + OVERHANG },
          sheetStyle,
        ]}
      >
        <SectionLabel style={{ paddingHorizontal: 0 }}>Support Munim</SectionLabel>
        <Text style={[type.caption, { color: c.text2, marginBottom: space.s2 }]}>
          Munim is free. If it helps you, buy me something small.
        </Text>
        <View style={{ flexDirection: 'row', gap: space.s2 }}>
          {TIERS.map((t) => (
            <PressFeedback
              key={t.label}
              accessibilityRole="button"
              accessibilityLabel={`${t.label} ${t.amount}`}
              onPress={() => toast.show('Payments are coming soon.')}
              style={[styles.tier, { backgroundColor: c.accentTint, borderColor: c.border }]}
            >
              <Text style={{ fontSize: 28 }}>{t.emoji}</Text>
              <Text style={[type.row, { color: c.text }]}>{t.amount}</Text>
              <Text style={[type.caption, { color: c.text2 }]}>{t.label}</Text>
            </PressFeedback>
          ))}
        </View>
        <View style={{ marginTop: space.s2 }}>
          <Button label="Not now" variant="tinted" wide onPress={close} />
        </View>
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
    padding: space.s3,
  },
  tier: {
    flex: 1,
    minHeight: 96,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
