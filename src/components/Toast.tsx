import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

export type ToastTone = 'neutral' | 'error';
type Show = (message: string, tone?: ToastTone) => void;

type Current = { message: string; tone: ToastTone } | null;
type Ctx = { show: Show; toast: Current; p: SharedValue<number> };
const ToastContext = createContext<Ctx | null>(null);

const NOOP: Show = () => {};
const SHOW_MS = 2200;
const NAV_CLEARANCE = 96; // keeps the toast above the floating nav

export function useToast() {
  const ctx = useContext(ToastContext);
  const show = ctx ? ctx.show : NOOP;
  return useMemo(() => ({ show }), [show]);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Current>(null);
  const p = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback<Show>(
    (message, tone = 'neutral') => {
      if (timer.current) clearTimeout(timer.current);
      setToast({ message, tone });
      p.value = withTiming(1, { duration: 220 });
      timer.current = setTimeout(() => {
        p.value = withTiming(0, { duration: 200 });
      }, SHOW_MS);
    },
    [p],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo(() => ({ show, toast, p }), [show, toast, p]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastView />
    </ToastContext.Provider>
  );
}

// Draws the current toast. Also placed inside full-screen Modals, which would otherwise cover it.
export function ToastView() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const ctx = useContext(ToastContext);
  const p = ctx ? ctx.p : null;
  const style = useAnimatedStyle(() => ({
    opacity: p ? p.value : 0,
    transform: [{ translateY: (1 - (p ? p.value : 0)) * 24 }],
  }));
  const toast = ctx ? ctx.toast : null;
  if (!toast) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + NAV_CLEARANCE }]}>
      <Animated.View
        accessibilityLiveRegion="polite"
        style={[
          styles.toast,
          { backgroundColor: c.surfaceRaised, borderColor: toast.tone === 'error' ? c.negative : c.border },
          style,
        ]}
      >
        <Text style={[type.label, { color: toast.tone === 'error' ? c.negative : c.text }]}>{toast.message}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: space.screen,
  },
  toast: {
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: space.s2,
    paddingVertical: space.s1,
  },
});
