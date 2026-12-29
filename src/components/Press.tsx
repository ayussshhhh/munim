import React from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

// One pressed look for every tappable control: slightly faded and slightly smaller.
export const PRESS_OPACITY = 0.7;
export const PRESS_SCALE = 0.97;

export function pressStyle(pressed: boolean): ViewStyle {
  return pressed ? { opacity: PRESS_OPACITY, transform: [{ scale: PRESS_SCALE }] } : {};
}

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
};

// A Pressable that applies the shared pressed look after the caller's own style.
export function PressFeedback({ style, ...rest }: Props) {
  return (
    <Pressable
      {...rest}
      style={({ pressed }) => [typeof style === 'function' ? style({ pressed }) : style, pressStyle(pressed)]}
    />
  );
}
