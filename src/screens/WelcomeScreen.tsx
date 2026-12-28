import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, space } from '../theme/tokens';

type Props = { onNext: () => void };

export function WelcomeScreen({ onNext }: Props) {
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.center}>
        <Image source={require('../../assets/icon/Master/option-d-coin-character.png')} style={styles.logo} />
        <Text style={styles.title}>Welcome to Munim</Text>
        <Text style={styles.body}>
          Track your money and split shared expenses with friends, all in one place.
        </Text>
      </View>
      <Pressable style={styles.primary} onPress={onNext}>
        <Text style={styles.primaryText}>Get started</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: space.screen, paddingBottom: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 96, height: 96, borderRadius: 24, marginBottom: 28 },
  title: { color: colors.textPrimary, fontSize: 30, fontWeight: '600', textAlign: 'center' },
  body: { color: colors.textSecondary, fontSize: 15, textAlign: 'center', marginTop: 12, lineHeight: 22 },
  primary: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: colors.textOnLight, fontSize: 16, fontWeight: '600' },
});
