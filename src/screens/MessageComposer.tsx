import React, { useState } from 'react';
import { Linking, Share, View } from 'react-native';
import { useToast } from '../components/Toast';
import { Button, Caption, Field } from '../components/ui';
import { Popup } from '../components/Popup';
import { formatMoney } from '../domain/money';
import { space } from '../theme/tokens';
import type { CurrencyCode } from '../domain/types';

export type MessageKind = 'remind' | 'request';

// Polite default text, built from the app's own numbers. The user can edit it before sending.
export function defaultMessage(
  kind: MessageKind,
  p: { name: string; amountMinor: number; currency: CurrencyCode; openCount: number; upiId: string },
): string {
  const amount = formatMoney(p.amountMinor, p.currency);
  if (kind === 'remind') {
    const count = p.openCount > 0 ? ` across ${p.openCount} ${p.openCount === 1 ? 'payment' : 'payments'}` : '';
    return `Hi ${p.name}, hope you're doing well! Just a friendly reminder that ${amount} is still pending from our shared expenses${count}. Whenever you get a chance, could you settle it? Thank you!`;
  }
  const upi = p.upiId ? ` You can pay to my UPI ID ${p.upiId}.` : '';
  return `Hi ${p.name}, could you please send ${amount} when you get a chance?${upi} Thank you!`;
}

// Pop-up that shows the default message, lets the user edit it, then sends it on WhatsApp.
export function MessageComposer({
  kind,
  name,
  phone,
  amountMinor,
  currency,
  openCount,
  upiId,
  onClose,
}: {
  kind: MessageKind;
  name: string;
  phone: string;
  amountMinor: number;
  currency: CurrencyCode;
  openCount: number;
  upiId: string;
  onClose: () => void;
}) {
  const build = () => defaultMessage(kind, { name, amountMinor, currency, openCount, upiId });
  const toast = useToast();
  const [text, setText] = useState(build);
  const digits = phone.replace(/\D/g, '');

  // WhatsApp opens a chat with the message filled in. The user taps send. No account or API key is needed.
  const sendWhatsApp = () => {
    if (!digits) return;
    Linking.openURL(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`).catch(() =>
      toast.show('Could not open WhatsApp. Check it is installed and the number has the country code.', 'error'),
    );
  };

  // Without a number, pass the text to any app through the system share sheet.
  const share = () => {
    Share.share({ message: text }).catch(() => undefined);
  };

  return (
    <Popup
      title={kind === 'remind' ? 'WhatsApp reminder' : 'Request money'}
      onClose={onClose}
      footer={
        <View style={{ gap: space.s1 }}>
          {digits ? (
            <Button label="Send on WhatsApp" wide onPress={sendWhatsApp} />
          ) : (
            <Button label="Share message" wide onPress={share} />
          )}
          <Button label="Reset to default" variant="ghost" wide onPress={() => setText(build())} />
        </View>
      }
    >
      <View style={{ padding: space.screen, gap: space.s2 }}>
        <Field
          label="Message"
          value={text}
          onChangeText={setText}
          multiline
          style={{ minHeight: 160, textAlignVertical: 'top' }}
        />
        <Caption>
          {digits
            ? 'You can edit the message. It opens in WhatsApp, and you tap send.'
            : 'Add their phone number on their page to send on WhatsApp. Until then, you can share this message.'}
        </Caption>
      </View>
    </Popup>
  );
}
