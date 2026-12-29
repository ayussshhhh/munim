import React from 'react';
import { View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Button, Caption, Overlay } from '../components/ui';
import { Text } from '../components/Text';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

// Voice entry is not built yet. This keeps the menu option honest instead of pretending to work.
export function SpeakScreen({ onClose, onAddTransaction }: { onClose: () => void; onAddTransaction: () => void }) {
  const c = useColors();
  return (
    <Overlay
      title="Speak an entry"
      onClose={onClose}
      footer={<Button label="Add transaction instead" wide onPress={onAddTransaction} />}
    >
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.screen, gap: space.s2 }}>
        <View style={{ width: 96, height: 96, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: c.chip }}>
          <Feather name="mic" size={40} color={c.text2} />
        </View>
        <Text style={[type.title, { color: c.text, textAlign: 'center' }]}>Voice entry is coming soon</Text>
        <Caption>For now, add a payment with the form.</Caption>
      </View>
    </Overlay>
  );
}
