import React, { useEffect, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Text } from './Text';
import { ToastView } from './Toast';
import { IconButton, SPRING } from './ui';
import { EXIT_TIMING } from '../theme/motion';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

// A centred card over a scrim. Used for quick choices and short forms, instead of a full page.
export function Popup({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const c = useColors();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withSpring(1, SPRING);
  }, [p]);

  const close = () => {
    p.value = withTiming(0, EXIT_TIMING,(finished) => {
      if (finished) runOnJS(onClose)();
    });
  };

  // The card only scales. Fading it would let the screen behind show through the card while it opens.
  const card = useAnimatedStyle(() => ({
    transform: [{ scale: 0.94 + 0.06 * p.value }],
  }));
  const scrim = useAnimatedStyle(() => ({ opacity: p.value }));

  return (
    <Modal transparent animationType="none" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.wrap}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }, scrim]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View style={[styles.card, { backgroundColor: c.surfaceRaised, borderWidth: 1, borderColor: c.rimTop }, card]}>
          <View style={styles.head}>
            <Text style={[type.title, { color: c.text, flex: 1 }]} numberOfLines={1}>
              {title}
            </Text>
            <IconButton icon="x" label="Close" onPress={close} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.body}>
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
        <ToastView />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'center',
    padding: space.s2,
  },
  card: {
    borderRadius: radius.xl,
    padding: space.s2,
    maxHeight: '85%',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
    paddingLeft: space.s1,
    marginBottom: space.s1,
  },
  body: {
    flexGrow: 0,
  },
  footer: {
    paddingTop: space.s2,
    gap: space.s1,
  },
});
