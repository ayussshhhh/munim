import React, { useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Popup } from './Popup';
import { PressFeedback } from './Press';
import { useColors } from '../theme/useColors';
import { radius, space, touch, type } from '../theme/tokens';

// A themed yes/no decision. Rendered only while visible. Cancel also runs on scrim tap and back.
export function ConfirmDialog({
  visible,
  title,
  body,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  altLabel,
  onAlt,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  altLabel?: string;
  onAlt?: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const c = useColors();
  if (!visible) return null;
  const bg = destructive ? c.negative : c.accent;
  const fg = destructive ? '#FFFFFF' : c.accentOn;
  return (
    <Popup
      title={title}
      onClose={onCancel}
      footer={
        <View style={styles.actions}>
          <PressFeedback
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
            onPress={onCancel}
            style={[styles.btn, { borderWidth: 1, borderColor: c.border }]}
          >
            <Text style={[type.label, { color: c.text, fontWeight: '600' }]}>{cancelLabel}</Text>
          </PressFeedback>
          {altLabel && onAlt ? (
            <PressFeedback
              accessibilityRole="button"
              accessibilityLabel={altLabel}
              onPress={onAlt}
              style={[styles.btn, { borderWidth: 1, borderColor: c.border }]}
            >
              <Text style={[type.label, { color: c.text, fontWeight: '600' }]}>{altLabel}</Text>
            </PressFeedback>
          ) : null}
          <PressFeedback
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            onPress={onConfirm}
            style={[styles.btn, { backgroundColor: bg }]}
          >
            <Text style={[type.label, { color: fg, fontWeight: '600' }]}>{confirmLabel}</Text>
          </PressFeedback>
        </View>
      }
    >
      {body ? <Text style={[type.body, { color: c.text2, paddingHorizontal: space.s1 }]}>{body}</Text> : null}
    </Popup>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.s1 },
  btn: {
    flex: 1,
    height: touch,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

type ConfirmOptions = {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  altLabel?: string;
  onAlt?: () => void;
  onConfirm: () => void;
};

// Imperative use: call ask({...}) and render `dialog` once in the screen.
export function useConfirm(): { ask: (o: ConfirmOptions) => void; dialog: ReactElement } {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const dialog = (
    <ConfirmDialog
      visible={opts !== null}
      title={opts?.title ?? ''}
      body={opts?.body}
      confirmLabel={opts?.confirmLabel}
      cancelLabel={opts?.cancelLabel}
      destructive={opts?.destructive}
      altLabel={opts?.altLabel}
      onAlt={
        opts?.onAlt
          ? () => {
              const run = opts.onAlt;
              setOpts(null);
              run?.();
            }
          : undefined
      }
      onCancel={() => setOpts(null)}
      onConfirm={() => {
        const run = opts?.onConfirm;
        setOpts(null);
        run?.();
      }}
    />
  );
  return { ask: setOpts, dialog };
}
