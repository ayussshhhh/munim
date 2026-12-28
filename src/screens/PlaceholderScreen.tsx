import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, space } from '../theme/tokens';

// Stand-in for tabs that are not designed yet (Profile, More).
export function PlaceholderScreen({ title }: { title: string }) {
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
      </View>
      <View style={styles.center}>
        <Text style={styles.body}>Coming next.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: space.screen },
  header: { paddingTop: 8, paddingBottom: 12, alignItems: 'center' },
  title: { color: colors.textPrimary, fontSize: 17, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { color: colors.textSecondary, fontSize: 15 },
});
