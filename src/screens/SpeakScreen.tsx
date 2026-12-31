import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Caption, Field, Overlay } from '../components/ui';
import { Text } from '../components/Text';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';
import { addDaysIso, todayIso } from '../domain/dates';
import { parseEntry } from '../domain/voiceParse';
import { useStore } from '../state/store';
import type { EntryPrefill } from './AddTransactionScreen';

// Text box for a dictated or typed entry. The keyboard's mic key fills the box; "Fill the form" parses it locally
// and opens the Add payment form pre-filled, where the user checks everything and presses Save.
export function SpeakScreen({ onClose, onFill }: { onClose: () => void; onFill: (prefill: EntryPrefill) => void }) {
  const c = useColors();
  const { snap, settings } = useStore();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const fill = () => {
    const parsed = parseEntry(text, {
      friendNames: snap.friends.map((f) => f.name),
      categoryNames: snap.categories.map((k) => ({ name: k.name, kind: k.kind })),
      currency: settings.currency,
    });
    if ('error' in parsed) return setError(parsed.error);
    const friend = parsed.friendName ? snap.friends.find((f) => f.name === parsed.friendName) : undefined;
    const category = parsed.categoryName
      ? snap.categories.find((k) => k.name === parsed.categoryName && k.kind === parsed.type)
      : undefined;
    onFill({
      kind: parsed.type,
      amountMinor: parsed.amountMinor,
      title: parsed.title,
      dateOn: addDaysIso(todayIso(), parsed.dateOffsetDays),
      categoryId: category?.id ?? null,
      friendId: friend?.id ?? null,
      notice: parsed.warnings.join(' ') || undefined,
    });
  };

  return (
    <Overlay
      title="Speak an entry"
      onClose={onClose}
      footer={<Button label="Fill the form" wide onPress={fill} />}
    >
      <View style={{ padding: space.screen, gap: space.s2 }}>
        <View style={{ borderRadius: radius.xl, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, padding: space.s3, gap: space.s1 }}>
          <Text style={[type.caption, { color: c.text2, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 1.2 }]}>Try saying</Text>
          <Text style={[type.body, { color: c.text2, textAlign: 'center' }]}>
            {'\u201CLunch with Asha 450 yesterday, paid by Ravi\u201D'}
          </Text>
          <Field
            multiline
            placeholder="Type or dictate an entry"
            accessibilityLabel="Entry text"
            value={text}
            onChangeText={(t) => {
              setError(null);
              setText(t);
            }}
            style={{ minHeight: 96, textAlignVertical: 'top', borderRadius: radius.lg }}
          />
        </View>
        <Text style={[type.body, { color: c.text2, textAlign: 'center' }]}>Tap the keyboard mic to dictate</Text>
        {error ? <Caption tone="neg">{error}</Caption> : null}
      </View>
    </Overlay>
  );
}
