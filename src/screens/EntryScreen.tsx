import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, space } from '../theme/tokens';

type Props = { onContinueLocally: () => void };

export function EntryScreen({ onContinueLocally }: Props) {
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.center}>
        <Text style={styles.title}>Let's get you in</Text>
        <Text style={styles.body}>
          Sign in to sync your data across devices later, or keep everything on this phone.
        </Text>
      </View>

      <View style={styles.actions}>
        <Pressable style={[styles.secondary, styles.disabled]} disabled>
          <Text style={styles.secondaryText}>Log in with Google</Text>
          <Text style={styles.comingSoon}>Coming soon</Text>
        </Pressable>
        <Pressable style={styles.primary} onPress={onContinueLocally}>
          <Text style={styles.primaryText}>Continue locally</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: space.screen, paddingBottom: 16 },
  center: { flex: 1, justifyContent: 'center' },
  title: { color: colors.textPrimary, fontSize: 30, fontWeight: '600' },
  body: { color: colors.textSecondary, fontSize: 15, marginTop: 12, lineHeight: 22 },
  actions: { gap: 12 },
  primary: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: colors.textOnLight, fontSize: 16, fontWeight: '600' },
  secondary: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.control,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  secondaryText: { color: colors.textPrimary, fontSize: 16, fontWeight: '500' },
  disabled: { opacity: 0.5 },
  comingSoon: { color: colors.textSecondary, fontSize: 12 },
});
