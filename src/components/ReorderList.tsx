import React, { useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useColors } from '../theme/useColors';

export const REORDER_ROW_HEIGHT = 48;
const SHIFT_MS = 150;

type DragState = { active: SharedValue<number>; target: SharedValue<number>; dy: SharedValue<number> };

// Rows of fixed height with a grip handle on the right. Only the handle takes the drag.
// The first `pinned` rows stay put and cannot be dragged or dropped over.
export function ReorderList<T>({
  items,
  keyOf,
  labelOf,
  renderItem,
  pinned = 1,
  onReorder,
  onDragChange,
}: {
  items: T[];
  keyOf: (item: T) => string;
  labelOf: (item: T) => string;
  renderItem: (item: T, index: number) => React.ReactNode;
  pinned?: number;
  onReorder: (key: string, toIndex: number) => void;
  onDragChange?: (dragging: boolean) => void;
}) {
  const active = useSharedValue(-1);
  const target = useSharedValue(-1);
  const dy = useSharedValue(0);
  const drag: DragState = { active, target, dy };
  const n = items.length;
  return (
    <View>
      {items.map((item, i) => (
        <ReorderRow
          key={keyOf(item)}
          index={i}
          count={n}
          pinned={pinned}
          label={labelOf(item)}
          drag={drag}
          onDragChange={onDragChange}
          onDrop={(to) => onReorder(keyOf(item), to)}
        >
          {renderItem(item, i)}
        </ReorderRow>
      ))}
    </View>
  );
}

function ReorderRow({
  index,
  count,
  pinned,
  label,
  drag,
  onDragChange,
  onDrop,
  children,
}: {
  index: number;
  count: number;
  pinned: number;
  label: string;
  drag: DragState;
  onDragChange?: (dragging: boolean) => void;
  onDrop: (to: number) => void;
  children: React.ReactNode;
}) {
  const c = useColors();
  const { active, target, dy } = drag;
  const latest = useRef({ index, count, pinned, onDragChange, onDrop });
  latest.current = { index, count, pinned, onDragChange, onDrop };
  const movable = index >= pinned;
  const raised = c.surfaceRaised;

  const responder = useMemo(() => {
    const finish = () => {
      const { index: from, onDragChange: changed, onDrop: drop } = latest.current;
      const to = target.value;
      active.value = -1;
      dy.value = 0;
      changed?.(false);
      if (to >= 0 && to !== from) drop(to);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const { index: from, onDragChange: changed } = latest.current;
        active.value = from;
        target.value = from;
        dy.value = 0;
        changed?.(true);
      },
      onPanResponderMove: (_, g) => {
        const { index: from, count: total, pinned: pin } = latest.current;
        dy.value = g.dy;
        const raw = Math.round((from * REORDER_ROW_HEIGHT + g.dy) / REORDER_ROW_HEIGHT);
        target.value = Math.max(pin, Math.min(total - 1, raw));
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, [active, target, dy]);

  const style = useAnimatedStyle(() => {
    const from = active.value;
    if (from < 0) return { transform: [{ translateY: 0 }], zIndex: 0, backgroundColor: 'transparent' };
    if (from === index) return { transform: [{ translateY: dy.value }], zIndex: 1, backgroundColor: raised };
    const to = target.value;
    let shift = 0;
    if (from < to && index > from && index <= to) shift = -REORDER_ROW_HEIGHT;
    else if (from > to && index < from && index >= to) shift = REORDER_ROW_HEIGHT;
    return { transform: [{ translateY: withTiming(shift, { duration: SHIFT_MS }) }], zIndex: 0, backgroundColor: 'transparent' };
  });

  const move = (to: number) => {
    const clamped = Math.max(pinned, Math.min(count - 1, to));
    if (clamped !== index) onDrop(clamped);
  };

  return (
    <Animated.View
      style={[
        styles.row,
        index > 0 && { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: c.divider },
        style,
      ]}
    >
      <View style={styles.content}>{children}</View>
      {movable ? (
        <View
          {...responder.panHandlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Reorder ${label}`}
          accessibilityActions={[
            { name: 'moveUp', label: 'Move up' },
            { name: 'moveDown', label: 'Move down' },
          ]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'moveUp') move(index - 1);
            if (e.nativeEvent.actionName === 'moveDown') move(index + 1);
          }}
          style={styles.handle}
        >
          <Feather name="menu" size={20} color={c.text2} />
        </View>
      ) : (
        <View style={styles.handle} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: REORDER_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
  },
  content: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  handle: { width: REORDER_ROW_HEIGHT, height: REORDER_ROW_HEIGHT, alignItems: 'center', justifyContent: 'center' },
});
