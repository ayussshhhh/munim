import React, { useEffect, useState, type ReactNode } from 'react';
import {
Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Text } from './Text';
import { PressFeedback } from './Press';
import { ToastView } from './Toast';
import { ConfirmDialog } from './ConfirmDialog';
import { Feather } from '@expo/vector-icons';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { moneyParts } from '../domain/money';
import type { CurrencyCode } from '../domain/types';
import { useColors } from '../theme/useColors';
import { mono, radius, space, touch, type } from '../theme/tokens';
import { EXIT_TIMING } from '../theme/motion';

export type IconName = keyof typeof Feather.glyphMap;

// ---------- Money ----------

const AMOUNT_SIZE = {
  row: type.row,
  title: type.title,
  figure: type.figure,
  display: type.display,
} as const;

// Symbol and decimals render at 60% size; decimals are dimmed (design tokens: .amt).
export function Amount({
  minor,
  currency,
  size = 'row',
  signed = false,
  tone = 'default',
  numberOfLines,
}: {
  minor: number;
  currency: CurrencyCode;
  size?: keyof typeof AMOUNT_SIZE;
  signed?: boolean;
  tone?: 'default' | 'pos' | 'neg';
  numberOfLines?: number;
}) {
  const c = useColors();
  const p = moneyParts(minor, currency);
  const sign = p.negative ? '−' : signed && minor > 0 ? '+' : '';
  const base = AMOUNT_SIZE[size];
  const color = tone === 'pos' ? c.accent : tone === 'neg' ? c.negative : c.text;
  const small = { fontSize: (base.fontSize ?? 16) * 0.6, color: c.text2 };
  return (
    <Text numberOfLines={numberOfLines} style={[{ fontFamily: mono, fontVariant: ['tabular-nums'], color, fontWeight: '500' }, base]}>
      {sign}
      <Text style={small}>{p.symbol}</Text>
      {p.whole}
      {p.fraction ? <Text style={{ ...small, color: c.text3 }}>{'.' + p.fraction}</Text> : null}
    </Text>
  );
}

// ---------- Text ----------

export function SectionLabel({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return <Text style={[styles.sectionLabel, { color: c.text2 }, style]}>{children}</Text>;
}

export function Caption({ children, tone }: { children: ReactNode; tone?: 'muted' | 'neg' | 'pos' }) {
  const c = useColors();
  const color = tone === 'neg' ? c.negative : tone === 'pos' ? c.accent : c.text2;
  return <Text style={[type.caption, { color }]}>{children}</Text>;
}

// ---------- Controls ----------

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  wide,
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  wide?: boolean;
  icon?: IconName;
}) {
  const c = useColors();
  const isPrimary = variant === 'primary';
  const bg = isPrimary ? (disabled ? c.chip : c.accent) : 'transparent';
  const fg = isPrimary ? (disabled ? c.text3 : c.accentOn) : disabled ? c.text3 : c.text;
  return (
    <PressFeedback
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: bg,
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: c.border,
          width: wide ? '100%' : undefined,
        },
      ]}
    >
      {icon ? <Feather name={icon} size={18} color={fg} /> : null}
      <Text style={[type.label, { color: fg, fontWeight: '600' }]}>{label}</Text>
    </PressFeedback>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <PressFeedback
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? c.chip : 'transparent',
          borderColor: c.border,
          borderWidth: selected ? 0 : 1,
        },
      ]}
    >
      <Text style={[type.caption, { color: selected ? c.text : c.text2, fontWeight: '500' }]}>{label}</Text>
    </PressFeedback>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={[styles.seg, { backgroundColor: c.chip }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressFeedback
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.segItem, on && { backgroundColor: c.surfaceRaised }]}
          >
            <Text style={[type.label, { color: on ? c.text : c.text2, fontWeight: '500' }]}>{o.label}</Text>
          </PressFeedback>
        );
      })}
    </View>
  );
}

export function Field(props: TextInputProps & { label?: string }) {
  const c = useColors();
  const { label, style, ...rest } = props;
  return (
    <View style={[styles.field, { borderColor: c.border }, label ? styles.fieldLabelled : null]}>
      {label ? <Text style={[type.caption, { color: c.text2 }]}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={c.text2}
        style={[type.body, { color: c.text, padding: 0, minHeight: 36, flex: 1 }, style]}
        {...rest}
      />
    </View>
  );
}

export function IconButton({ icon, onPress, label }: { icon: IconName; onPress: () => void; label: string }) {
  const c = useColors();
  return (
    <PressFeedback
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={12}
      style={styles.iconBtn}
    >
      <Feather name={icon} size={22} color={c.text} />
    </PressFeedback>
  );
}

export function Avatar({ initials, size = 40 }: { initials: string; size?: number }) {
  const c = useColors();
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.chip }]}>
      <Text style={[type.caption, { color: c.text, fontWeight: '600' }]}>{initials}</Text>
    </View>
  );
}

// Shows the chosen emoji or photo, or initials when nothing is chosen.
export function ProfileAvatar({ avatar, initials, size = 40 }: { avatar: string; initials: string; size?: number }) {
  const c = useColors();
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (avatar.startsWith('photo:')) {
    return <Image source={{ uri: avatar.slice(6) }} style={[shape, { backgroundColor: c.chip }]} />;
  }
  if (avatar.startsWith('emoji:')) {
    return (
      <View style={[styles.avatar, shape, { backgroundColor: c.chip }]}>
        <Text style={{ fontSize: size * 0.5 }}>{avatar.slice(6)}</Text>
      </View>
    );
  }
  return <Avatar initials={initials} size={size} />;
}

export function Score({ letter }: { letter: 'O' | 'I' | 'E' }) {
  const c = useColors();
  const on = letter === 'O';
  return (
    <View
      style={[
        styles.score,
        on ? { backgroundColor: c.accentTint } : { borderWidth: 1, borderColor: c.border },
      ]}
    >
      <Text style={[type.caption, { color: on ? c.accent : letter === 'I' ? c.warning : c.text2, fontWeight: '600' }]}>
        {letter}
      </Text>
    </View>
  );
}

export function ListRow({
  title,
  caption,
  end,
  onPress,
  leading,
  first,
}: {
  title: string;
  caption?: string;
  end?: ReactNode;
  onPress?: () => void;
  leading?: ReactNode;
  first?: boolean;
}) {
  const c = useColors();
  const body = (
    <>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.row, { color: c.text }]} numberOfLines={1}>
          {title}
        </Text>
        {caption ? (
          <Text style={[type.caption, { color: c.text2 }]} numberOfLines={1}>
            {caption}
          </Text>
        ) : null}
      </View>
      {end}
    </>
  );
  const borderTop = first ? {} : { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: c.divider };
  if (!onPress) return <View style={[styles.row, borderTop]}>{body}</View>;
  return (
    <PressFeedback accessibilityRole="button" onPress={onPress} style={[styles.row, borderTop]}>
      {body}
    </PressFeedback>
  );
}

export function IconBox({ icon }: { icon: IconName }) {
  const c = useColors();
  return (
    <View style={[styles.iconBox, { backgroundColor: c.chip }]}>
      <Feather name={icon} size={18} color={c.text} />
    </View>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  const c = useColors();
  return (
    <View style={styles.empty}>
      <Text style={[type.title, { color: c.text, marginBottom: space.s1, textAlign: 'center' }]}>{title}</Text>
      <Text style={[type.body, { color: c.text2, textAlign: 'center' }]}>{body}</Text>
    </View>
  );
}

const SHEET_OVERHANG = 400; // how far a bottom sheet runs past the screen edge

// Field-style button that opens a list in a bottom sheet. Used for currency and category.
export function Dropdown<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label ?? 'Choose';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={[styles.dropdown, { borderColor: c.border }]}
      >
        <View style={{ flex: 1 }}>
          <Text style={[type.micro, { color: c.text2 }]}>{label}</Text>
          <Text style={[type.row, { color: value ? c.text : c.text2 }]} numberOfLines={1}>
            {current}
          </Text>
        </View>
        <Feather name="chevron-down" size={18} color={c.text2} />
      </Pressable>
      {open ? (
        <DropdownSheet label={label} value={value} options={options} onChange={onChange} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

// The sheet is mounted only while open. It springs in, and onClose runs once the exit has finished,
// so the Modal stays up until the motion is done.
function DropdownSheet<T extends string | number>({
  label,
  value,
  options,
  onChange,
  onClose,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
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
      {/* The sheet runs off the bottom edge, so nothing from behind shows through below the buttons. */}
      <Animated.View
        style={[
          styles.sheet,
          { backgroundColor: c.surfaceRaised, bottom: -SHEET_OVERHANG, paddingBottom: space.s5 + insets.bottom + SHEET_OVERHANG },
          sheetStyle,
        ]}
      >
        <SectionLabel style={{ paddingHorizontal: 0 }}>{label}</SectionLabel>
        <ScrollView style={{ maxHeight: 420 }}>
          {options.map((o) => (
            <PressFeedback
              key={o.value}
              accessibilityRole="button"
              accessibilityState={{ selected: o.value === value }}
              onPress={() => {
                onChange(o.value);
                close();
              }}
              style={styles.sheetRow}
            >
              <Text style={[type.row, { color: c.text, flex: 1 }]}>{o.label}</Text>
              {o.value === value ? <Feather name="check" size={18} color={c.accent} /> : null}
            </PressFeedback>
          ))}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

// ---------- Overlays ----------

// Spring used for every entrance, clamped so nothing passes its rest position.
export const SPRING = { damping: 15, stiffness: 170, mass: 0.9, overshootClamping: true };

// Drives an entering and leaving page. The page springs in from the right and fades; leaving reverses it,
// and onClose runs only once the exit has finished, so the Modal never disappears mid-motion.
export function useSpringPage(onClose: () => void, instant = false) {
  const { width } = useWindowDimensions();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withSpring(1, SPRING);
  }, [p]);
  // Animates out, then calls onClose. With instant set (sub-page back, where the page stays mounted),
  // it calls onClose straight away, so no invisible page is left behind.
  const close = () => {
    if (instant) return onClose();
    p.value = withTiming(0, EXIT_TIMING, (finished) => {
      if (finished) runOnJS(onClose)();
    });
  };
  // Transform only, no opacity: the page is opaque, and a fade would show the screen behind it.
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - p.value) * width * 0.12 }, { scale: 0.96 + 0.04 * p.value }],
  }));
  return { style, close };
}

// Full-screen page with a back button, used for detail and form screens.
export function Overlay({
  title,
  onClose,
  children,
  footer,
  instantBack = false,
  confirmDiscard = false,
  headerRight,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  instantBack?: boolean; // true when going back within the same page, so there is no exit animation
  confirmDiscard?: boolean; // ask before leaving, for forms with unsaved input
  headerRight?: ReactNode; // an action shown at the top right of the page
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { style, close } = useSpringPage(onClose, instantBack);
  const [confirming, setConfirming] = useState(false);
  const back = () => {
    if (!confirmDiscard) return close();
    setConfirming(true);
  };
  return (
    <Modal transparent animationType="none" onRequestClose={back} statusBarTranslucent navigationBarTranslucent>
      {/* A solid canvas behind the sliding page, so the screen underneath never shows through the gap. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.canvas }]}>
      <Animated.View style={[{ flex: 1, backgroundColor: c.canvas, paddingTop: insets.top }, style]}>
        <View style={styles.overlayBar}>
          <IconButton icon="arrow-left" label="Back" onPress={back} />
          <Text style={[type.title, { color: c.text, flex: 1 }]} numberOfLines={1}>
            {title}
          </Text>
          {headerRight}
        </View>
        <View style={{ flex: 1 }}>{children}</View>
        {footer ? (
          <View style={[styles.footer, { paddingBottom: insets.bottom + space.s2 }]}>{footer}</View>
        ) : null}
      </Animated.View>
      </View>
      <ToastView />
      <ConfirmDialog
        visible={confirming}
        title="Discard this payment?"
        body="What you entered will not be saved."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        destructive
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          close();
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  sectionLabel: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    paddingHorizontal: space.screen,
    marginBottom: space.s1,
  },
  button: {
    height: touch,
    paddingHorizontal: space.s2,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s1,
  },
  chip: {
    height: 36,
    paddingHorizontal: space.s2,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seg: {
    flexDirection: 'row',
    height: touch,
    padding: space.half,
    borderRadius: radius.pill,
  },
  segItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  field: {
    minHeight: touch,
    paddingHorizontal: space.s2,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
  },
  fieldLabelled: {
    flexDirection: 'column',
    alignItems: 'stretch',
    borderRadius: radius.lg,
    paddingVertical: space.s1,
    gap: 0,
  },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  score: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    minHeight: 64,
    paddingVertical: space.s1,
    paddingHorizontal: space.screen,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: space.s6,
    paddingHorizontal: space.screen,
  },
  dropdown: {
    minHeight: touch,
    paddingVertical: space.half,
    paddingHorizontal: space.s2,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: space.s3,
    paddingBottom: space.s5,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touch,
    gap: space.s1,
  },
  overlayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
    paddingHorizontal: space.s2,
    height: 56,
  },
  footer: {
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
  },
});
