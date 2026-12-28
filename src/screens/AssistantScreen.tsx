import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { colors, space } from '../theme/tokens';

type Props = { onClose: () => void };

// The assistant is UI only for now. Prompts and replies come with the AI layer.
export function AssistantScreen({ onClose }: Props) {
  return (
    <View style={styles.root}>
      <View style={styles.glowOuter} pointerEvents="none" />
      <View style={styles.glowInner} pointerEvents="none" />

      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.topBar}>
          <Pressable style={styles.iconButton} onPress={onClose} accessibilityLabel="Close assistant">
            <Ionicons name="chevron-down" size={20} color={colors.textPrimary} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.orbWrap}>
            <View style={styles.orb}>
              <Ionicons name="sparkles" size={36} color={colors.textPrimary} />
            </View>
            <Text style={styles.thinking}>Thinking…</Text>
          </View>

          <View style={styles.promptRow}>
            <View style={styles.promptCard}>
              <Text style={styles.promptTitle}>Where did I spend most this week?</Text>
            </View>
            <View style={styles.promptCard}>
              <Text style={styles.promptTitle}>Can I afford a trip in March?</Text>
            </View>
          </View>

          <View style={styles.questionCard}>
            <Text style={styles.questionText}>Which subscriptions am I using?</Text>
            <Text style={styles.questionTime}>14:30</Text>
          </View>
        </ScrollView>

        <View style={styles.inputBar}>
          <Pressable style={styles.plus} accessibilityLabel="Attach">
            <Ionicons name="add" size={20} color={colors.textPrimary} />
          </Pressable>
          <TextInput
            style={styles.input}
            placeholder="Ask about your money"
            placeholderTextColor={colors.textSecondary}
          />
          <Pressable style={styles.send} accessibilityLabel="Send">
            <Ionicons name="arrow-up" size={20} color={colors.textOnLight} />
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, overflow: 'hidden' },
  glowOuter: {
    position: 'absolute',
    top: -260,
    alignSelf: 'center',
    width: 760,
    height: 760,
    borderRadius: 380,
    backgroundColor: colors.accentAi,
    opacity: 0.22,
  },
  glowInner: {
    position: 'absolute',
    top: -170,
    alignSelf: 'center',
    width: 520,
    height: 520,
    borderRadius: 260,
    backgroundColor: colors.accentAi,
    opacity: 0.3,
  },
  safe: { flex: 1 },
  topBar: { paddingHorizontal: space.screen, paddingTop: 8, flexDirection: 'row', justifyContent: 'center' },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { paddingHorizontal: space.screen, paddingTop: 40, paddingBottom: 24 },
  orbWrap: { alignItems: 'center', marginTop: 40 },
  orb: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.accentAi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thinking: { color: colors.textSecondary, fontSize: 16, marginTop: 24 },
  promptRow: { flexDirection: 'row', gap: 12, marginTop: 180 },
  promptCard: {
    flex: 1,
    minHeight: 120,
    borderRadius: 28,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 18,
    justifyContent: 'space-between',
  },
  promptTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: '500' },
  questionCard: {
    marginTop: 12,
    borderRadius: 28,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 20,
  },
  questionText: { color: colors.textPrimary, fontSize: 16 },
  questionTime: { color: colors.textSecondary, fontSize: 12, marginTop: 8 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: space.screen,
    marginBottom: 100,
    padding: 8,
    borderRadius: 32,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  plus: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: { flex: 1, color: colors.textPrimary, fontSize: 15 },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.lightSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
