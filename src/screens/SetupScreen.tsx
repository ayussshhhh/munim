import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, CurrencyCode, currencies, ordinal, space } from '../theme/tokens';

export type SetupValues = { budget: string; startDay: number; currency: CurrencyCode };

type Props = {
  initial: SetupValues;
  onNext: (values: SetupValues) => void;
};

export function SetupScreen({ initial, onNext }: Props) {
  const [budget, setBudget] = useState(initial.budget);
  const [startDay, setStartDay] = useState(initial.startDay);
  const [currency, setCurrency] = useState<CurrencyCode>(initial.currency);

  const changeDay = (delta: number) => {
    setStartDay((day) => Math.min(28, Math.max(1, day + delta)));
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Set up your month</Text>

        <Text style={styles.question}>What is the budget for one month?</Text>
        <TextInput
          style={styles.input}
          value={budget}
          onChangeText={setBudget}
          placeholder="0.00"
          placeholderTextColor={colors.textSecondary}
          keyboardType="decimal-pad"
        />

        <Text style={styles.question}>When does it begin?</Text>
        <View style={styles.stepper}>
          <Pressable style={styles.stepButton} onPress={() => changeDay(-1)} accessibilityLabel="Previous day">
            <Text style={styles.stepText}>−</Text>
          </Pressable>
          <Text style={styles.stepValue}>{ordinal(startDay)} of the month</Text>
          <Pressable style={styles.stepButton} onPress={() => changeDay(1)} accessibilityLabel="Next day">
            <Text style={styles.stepText}>+</Text>
          </Pressable>
        </View>

        <Text style={styles.question}>Which currency do you want?</Text>
        <View style={styles.chips}>
          {currencies.map((c) => {
            const selected = c.code === currency;
            return (
              <Pressable
                key={c.code}
                onPress={() => setCurrency(c.code)}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {c.symbol} {c.code}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <Pressable
        style={styles.primary}
        onPress={() => onNext({ budget, startDay, currency })}
      >
        <Text style={styles.primaryText}>Continue</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: space.screen, paddingBottom: 16 },
  content: { paddingTop: 24, paddingBottom: 24 },
  title: { color: colors.textPrimary, fontSize: 30, fontWeight: '600', marginBottom: 28 },
  question: { color: colors.textSecondary, fontSize: 14, marginTop: 20, marginBottom: 10 },
  input: {
    color: colors.textPrimary,
    fontSize: 32,
    fontWeight: '500',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: 24,
    padding: 8,
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { color: colors.textPrimary, fontSize: 22 },
  stepValue: { color: colors.textPrimary, fontSize: 16, fontWeight: '500' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.control,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.textPrimary },
  chipText: { color: colors.textPrimary, fontSize: 14 },
  chipTextSelected: { color: colors.textOnLight, fontWeight: '600' },
  primary: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: colors.textOnLight, fontSize: 16, fontWeight: '600' },
});
