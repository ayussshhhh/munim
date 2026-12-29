import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/Text';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Caption, Dropdown, Field, type IconName } from '../components/ui';
import { createAccount } from '../data/repository';
import { CURRENCY_CODES, CURRENCY_INFO, parseAmount, toMinor } from '../domain/money';
import type { CurrencyCode } from '../domain/types';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

// Copy describes what the app covers. Items marked "coming" are not built yet.
const SLIDES: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'layers',
    title: 'Manage your finances',
    body: 'Track every account, card, and investment, and see your total net worth in one place. Everything stays on this device.',
  },
  {
    icon: 'pie-chart',
    title: 'Control your spending and savings',
    body: 'See where your money goes, set budgets, and get nudged to put money aside each month towards your goals.',
  },
  {
    icon: 'users',
    title: 'Split with friends',
    body: 'Share an expense and see what your friends owe you and what you owe them. Send reminders and settle up.',
  },
];

const QUESTION_COUNT = 4; // name, currency, first account, opening balance

// Three intro slides, then first-account setup, one question per step. Finishing creates the first wallet (once).
export function OnboardingScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { snap, settings, updateSettings, refresh } = useStore();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(settings.name);
  const [currency, setCurrency] = useState<CurrencyCode>(settings.currency);
  const [accountName, setAccountName] = useState('Main account');
  const [opening, setOpening] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState(0); // which setup question is showing, one at a time
  const scroller = useRef<ScrollView>(null);
  const setupIndex = SLIDES.length;
  const pages = SLIDES.length + 1;

  const goTo = (i: number) => {
    setStep(i);
    scroller.current?.scrollTo({ x: i * width, animated: true });
  };

  const nextQuestion = () => {
    setError(null);
    if (q === 2 && !accountName.trim()) return setError('Give your first account a name.');
    setQ(q + 1);
  };

  const finish = async () => {
    setError(null);
    if (!accountName.trim()) return setError('Give your first account a name.');
    const value = opening.trim() === '' ? 0 : parseAmount(opening);
    if (value === null) return setError('Enter the opening balance as a number, or leave it blank.');
    if (snap.accounts.length === 0) {
      await createAccount({
        name: accountName,
        currency,
        openingMinor: toMinor(value, currency),
        isPrimary: true,
      });
    }
    await updateSettings({ name: name.trim(), currency, onboarded: true });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.canvas, paddingTop: insets.top }}>
      <View style={styles.progress}>
        {Array.from({ length: pages }).map((_, i) => (
          <View key={i} style={[styles.bar, { backgroundColor: i <= step ? c.accent : c.chip }]} />
        ))}
      </View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        scrollEnabled={false}
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
      >
        {SLIDES.map((s) => (
          <View key={s.title} style={[styles.page, { width }]}>
            <View style={[styles.glyph, { borderColor: c.border }]}>
              <Feather name={s.icon} size={40} color={c.accent} />
            </View>
            <Text style={[type.heading, { color: c.text, marginTop: space.s4 }]}>{s.title}</Text>
            <Text style={[type.body, { color: c.text2, marginTop: space.s2 }]}>{s.body}</Text>
          </View>
        ))}

        <ScrollView style={{ width }} contentContainerStyle={[styles.page, { paddingBottom: 140 }]} keyboardShouldPersistTaps="handled">
          <Caption>{`Question ${q + 1} of ${QUESTION_COUNT}`}</Caption>
          {q === 0 ? (
            <>
              <Text style={[type.heading, { color: c.text, marginTop: space.s1 }]}>What should we call you?</Text>
              <View style={{ marginTop: space.s4 }}>
                <Field label="Your name (optional)" value={name} onChangeText={setName} autoFocus />
              </View>
            </>
          ) : null}
          {q === 1 ? (
            <>
              <Text style={[type.heading, { color: c.text, marginTop: space.s1 }]}>Which currency do you use?</Text>
              <View style={{ marginTop: space.s4 }}>
                <Dropdown<CurrencyCode>
                  label="Currency"
                  value={currency}
                  options={CURRENCY_CODES.map((code) => ({
                    value: code,
                    label: `${CURRENCY_INFO[code].symbol}  ${code} · ${CURRENCY_INFO[code].name}`,
                  }))}
                  onChange={setCurrency}
                />
              </View>
            </>
          ) : null}
          {q === 2 ? (
            <>
              <Text style={[type.heading, { color: c.text, marginTop: space.s1 }]}>What is your first account called?</Text>
              <Text style={[type.body, { color: c.text2, marginTop: space.s1 }]}>You can add more accounts later.</Text>
              <View style={{ marginTop: space.s4 }}>
                <Field label="First account" value={accountName} onChangeText={setAccountName} autoFocus />
              </View>
            </>
          ) : null}
          {q === 3 ? (
            <>
              <Text style={[type.heading, { color: c.text, marginTop: space.s1 }]}>How much is in it today?</Text>
              <Text style={[type.body, { color: c.text2, marginTop: space.s1 }]}>Leave it blank to start at zero.</Text>
              <View style={{ marginTop: space.s4 }}>
                <Field
                  label="Opening balance (optional)"
                  placeholder="0"
                  keyboardType="decimal-pad"
                  value={opening}
                  onChangeText={setOpening}
                  autoFocus
                />
              </View>
            </>
          ) : null}
          {error ? <Caption tone="neg">{error}</Caption> : null}
        </ScrollView>
      </ScrollView>

      <View style={[styles.foot, { paddingBottom: insets.bottom + space.s4 }]}>
        {step < setupIndex ? (
          <>
            <Pressable accessibilityRole="button" onPress={() => goTo(setupIndex)} hitSlop={space.s1}>
              <Text style={[type.label, { color: c.text2, fontWeight: '500' }]}>Skip</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next"
              onPress={() => goTo(step + 1)}
              style={[styles.round, { backgroundColor: c.accent }]}
            >
              <Feather name="arrow-right" size={22} color={c.accentOn} />
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={() => (q > 0 ? setQ(q - 1) : goTo(SLIDES.length - 1))}
              hitSlop={space.s1}
            >
              <Text style={[type.label, { color: c.text2, fontWeight: '500' }]}>Back</Text>
            </Pressable>
            {q < QUESTION_COUNT - 1 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next"
                onPress={nextQuestion}
                style={[styles.round, { backgroundColor: c.accent }]}
              >
                <Feather name="arrow-right" size={22} color={c.accentOn} />
              </Pressable>
            ) : (
              <View style={{ flex: 1, marginLeft: space.s2 }}>
                <Button label="Get started" wide onPress={finish} />
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  progress: {
    flexDirection: 'row',
    gap: space.s1,
    paddingHorizontal: space.screen,
    paddingTop: space.s3,
  },
  bar: {
    flex: 1,
    height: 3,
    borderRadius: radius.sm,
  },
  page: {
    paddingHorizontal: space.screen,
    paddingTop: space.s6,
  },
  glyph: {
    width: 96,
    height: 96,
    borderRadius: radius.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
  },
  round: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
