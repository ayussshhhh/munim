import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { PressFeedback } from './Press';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

export type ToastTone = 'neutral' | 'error';
export type ToastAction = { label: string; onPress: () => void };
type Show = (message: string, tone?: ToastTone, action?: ToastAction) => void;

type Current = { message: string; tone: ToastTone; action?: ToastAction } | null;
type Ctx = { show: Show; hide: () => void; toast: Current; p: SharedValue<number> };
const ToastContext = createContext<Ctx | null>(null);

const NOOP: Show = () => {};
const SHOW_MS = 2200;
const ACTION_MS = 5000; // a toast with a button stays up longer so it can be tapped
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

  // Fades the toast out, then clears it so a hidden toast never takes touches.
  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    p.value = withTiming(0, { duration: 200 });
    timer.current = setTimeout(() => setToast(null), 200);
  }, [p]);

  const show = useCallback<Show>(
    (message, tone = 'neutral', action) => {
      if (timer.current) clearTimeout(timer.current);
      setToast({ message, tone, action });
      p.value = withTiming(1, { duration: 220 });
      timer.current = setTimeout(hide, action ? ACTION_MS : SHOW_MS);
    },
    [p, hide],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo(() => ({ show, hide, toast, p }), [show, hide, toast, p]);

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
  const action = toast.action;
  return (
    // Only a toast with a button takes touches. Everything else passes through to the screen below.
    <View pointerEvents={action ? 'box-none' : 'none'} style={[styles.wrap, { bottom: insets.bottom + NAV_CLEARANCE }]}>
      <Animated.View
        accessibilityLiveRegion="polite"
        style={[
          styles.toast,
          action ? styles.withAction : null,
          { backgroundColor: c.surfaceRaised, borderColor: toast.tone === 'error' ? c.negative : c.border },
          style,
        ]}
      >
        <Text style={[type.label, { color: toast.tone === 'error' ? c.negative : c.text }]}>{toast.message}</Text>
        {action ? (
          <PressFeedback
            accessibilityRole="button"
            accessibilityLabel={action.label}
            hitSlop={8}
            onPress={() => {
              ctx?.hide();
              action.onPress();
            }}
          >
            <Text style={[type.label, { color: c.accent, fontWeight: '600' }]}>{action.label}</Text>
          </PressFeedback>
        ) : null}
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
  withAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
  },
  toast: {
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: space.s2,
    paddingVertical: space.s1,
  },
});
