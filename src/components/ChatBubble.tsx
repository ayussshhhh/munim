import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Text } from './Text';
import { PressFeedback } from './Press';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

export type BubbleVariant = 'user' | 'assistant' | 'error';

export function ChatBubble({
  variant,
  text,
  actionLabel,
  onAction,
}: {
  variant: BubbleVariant;
  text: string;
  actionLabel?: string; // the link under an error, for example "Retry"
  onAction?: () => void;
}) {
  const c = useColors();
  const isUser = variant === 'user';
  const isError = variant === 'error';
  const bg = isUser ? c.accent : isError ? `${c.negative}22` : c.surface;
  const fg = isUser ? c.accentOn : c.text;
  return (
    <View style={[styles.row, { justifyContent: isUser ? 'flex-end' : 'flex-start' }]}>
      <View style={[styles.bubble, { backgroundColor: bg }]}>
        {isError ? (
          <View style={styles.errHead}>
            <Feather name="alert-circle" size={16} color={c.negative} />
          </View>
        ) : null}
        <Text style={[type.body, { color: fg, flexShrink: 1 }]} selectable>
          {text}
        </Text>
        {isError && actionLabel && onAction ? (
          <PressFeedback accessibilityRole="button" onPress={onAction} hitSlop={8} style={{ marginTop: space.s1 }}>
            <Text style={[type.label, { color: c.accent, fontWeight: '600' }]}>{actionLabel}</Text>
          </PressFeedback>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: space.screen, marginVertical: space.half },
  bubble: { maxWidth: '85%', borderRadius: radius.lg, paddingHorizontal: space.s2, paddingVertical: space.s1 },
  errHead: { marginBottom: space.half },
});
