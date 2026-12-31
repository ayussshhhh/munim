import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { Button, IconButton, SectionLabel, SPRING } from './ui';
import { PressFeedback } from './Press';
import type { ChatSummary } from '../data/repository';
import { EXIT_TIMING } from '../theme/motion';
import { useColors } from '../theme/useColors';
import { space, touch, type } from '../theme/tokens';

export const DRAWER_WIDTH = 288;

// Saved assistant chats as a left drawer. The parent owns `progress` (0 closed, 1 open) and uses it to push the chat
// aside as a card; the empty area to the right of the drawer sits over that card, so tapping it closes the drawer.
// The drawer lives in its own Modal so Android Back closes it before the page.
export function ChatHistorySheet({
  open,
  progress,
  chats,
  currentId,
  onOpen,
  onDelete,
  onNew,
  onClose,
}: {
  open: boolean;
  progress: SharedValue<number>;
  chats: ChatSummary[];
  currentId: string | null;
  onOpen: (id: string) => void;
  onDelete: (chat: ChatSummary) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      progress.value = withSpring(1, SPRING);
    } else {
      progress.value = withTiming(0, EXIT_TIMING, (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
  }, [open, progress]);
  const drawerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (progress.value - 1) * DRAWER_WIDTH }] }));
  const coverStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  if (!mounted) return null;
  return (
    <Modal transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Animated.View
        style={[styles.drawer, { backgroundColor: c.canvas, paddingTop: insets.top + space.s2, paddingBottom: insets.bottom }, drawerStyle]}
      >
        <SectionLabel style={{ paddingHorizontal: 0 }}>Chats</SectionLabel>
        <Button label="New chat" variant="secondary" wide icon="plus" onPress={onNew} />
        <ScrollView style={{ flex: 1, marginTop: space.s1 }}>
          {chats.length === 0 ? <Text style={[type.body, { color: c.text2, paddingVertical: space.s2 }]}>No saved chats yet.</Text> : null}
          {chats.map((ch) => (
            <View key={ch.id} style={styles.row}>
              <PressFeedback accessibilityRole="button" onPress={() => onOpen(ch.id)} style={styles.rowMain}>
                <Text style={[type.row, { color: c.text }]} numberOfLines={1}>
                  {ch.title || 'Chat'}
                </Text>
                <Text style={[type.caption, { color: c.text2 }]}>
                  {new Date(ch.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                  {ch.id === currentId ? ' · open' : ''}
                </Text>
              </PressFeedback>
              <IconButton icon="trash-2" label={`Delete chat ${ch.title}`} onPress={() => onDelete(ch)} />
            </View>
          ))}
        </ScrollView>
      </Animated.View>
      <Animated.View style={[styles.cardCover, { left: DRAWER_WIDTH, backgroundColor: c.scrim }, coverStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close chats"
        />
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: DRAWER_WIDTH,
    paddingHorizontal: space.s3,
    gap: space.s1,
  },
  cardCover: { position: 'absolute', top: 0, bottom: 0, right: 0 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: touch, gap: space.s1 },
  rowMain: { flex: 1, minWidth: 0, paddingVertical: space.s1 },
});
