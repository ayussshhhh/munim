import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { formatAmount } from '../format';
import { sampleTransactions, SampleTransaction } from '../data/sampleTransactions';
import { colors, CurrencyCode, currencySymbol, space } from '../theme/tokens';

type Props = { currency: CurrencyCode };

export function ActivityScreen({ currency }: Props) {
  const symbol = currencySymbol(currency);
  const spent = sampleTransactions
    .filter((t) => t.amount < 0)
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);

  const today = sampleTransactions.filter((t) => t.day === 'Today');
  const yesterday = sampleTransactions.filter((t) => t.day === 'Yesterday');
  const todayPairs = today.slice(0, 2);
  const todayFull = today.slice(2);

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerSpacer} />
        <Text style={styles.title}>Activity</Text>
        <Pressable style={styles.iconButton} accessibilityLabel="Search">
          <Ionicons name="search-outline" size={20} color={colors.textPrimary} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.summary}>
          <View style={styles.summaryText}>
            <Text style={styles.summaryLabel}>Spent this period</Text>
            <View style={styles.currencyChip}>
              <Text style={styles.currencyText}>{currency}</Text>
            </View>
            <Text style={styles.summaryAmount}>{formatAmount(-spent, symbol)}</Text>
          </View>
          <View style={styles.summaryGlow} />
        </View>

        <View style={styles.filterWrap}>
          <View style={styles.filter}>
            <Text style={styles.filterText}>All</Text>
            <Ionicons name="chevron-down" size={14} color={colors.textPrimary} />
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Today</Text>
          <Text style={styles.sectionLink}>{today.length} transactions</Text>
        </View>
        <View style={styles.pairRow}>
          {todayPairs.map((t) => (
            <GridCard key={t.id} transaction={t} symbol={symbol} />
          ))}
        </View>
        {todayFull.map((t) => (
          <RowCard key={t.id} transaction={t} symbol={symbol} />
        ))}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Yesterday</Text>
          <Text style={styles.sectionLink}>{yesterday.length} transactions</Text>
        </View>
        {yesterday.map((t) => (
          <RowCard key={t.id} transaction={t} symbol={symbol} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function GridCard({ transaction, symbol }: { transaction: SampleTransaction; symbol: string }) {
  return (
    <View style={styles.gridCard}>
      <View style={styles.cardIcon}>
        <Ionicons name={transaction.icon} size={18} color={colors.textPrimary} />
      </View>
      <Text style={styles.cardTitle}>{transaction.title}</Text>
      <Text style={styles.cardAmount}>{formatAmount(transaction.amount, symbol)}</Text>
    </View>
  );
}

function RowCard({ transaction, symbol }: { transaction: SampleTransaction; symbol: string }) {
  return (
    <View style={styles.rowCard}>
      <View style={styles.cardIcon}>
        <Ionicons name={transaction.icon} size={18} color={colors.textPrimary} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.cardTitle}>{transaction.title}</Text>
        <Text style={styles.cardSub}>{transaction.subtitle}</Text>
      </View>
      <Text style={styles.cardAmount}>{formatAmount(transaction.amount, symbol)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.screen,
    paddingTop: 8,
    paddingBottom: 12,
  },
  headerSpacer: { width: 44 },
  title: { color: colors.textPrimary, fontSize: 17, fontWeight: '600' },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { paddingHorizontal: space.screen, paddingBottom: 140 },
  summary: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 20,
    overflow: 'hidden',
    minHeight: 150,
  },
  summaryText: { flex: 1 },
  summaryLabel: { color: colors.textPrimary, fontSize: 16 },
  currencyChip: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingHorizontal: 10,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.hairline,
    justifyContent: 'center',
  },
  currencyText: { color: colors.textSecondary, fontSize: 11 },
  summaryAmount: { color: colors.textPrimary, fontSize: 34, fontWeight: '500', marginTop: 14 },
  summaryGlow: {
    position: 'absolute',
    right: -30,
    top: 20,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: colors.accentAi,
    opacity: 0.45,
  },
  filterWrap: { alignItems: 'center', marginVertical: 18 },
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 20,
    backgroundColor: colors.control,
  },
  filterText: { color: colors.textPrimary, fontSize: 14 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 12,
    marginBottom: 12,
  },
  sectionTitle: { color: colors.textPrimary, fontSize: 22, fontWeight: '500' },
  sectionLink: { color: colors.textSecondary, fontSize: 13, textDecorationLine: 'underline' },
  pairRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  gridCard: {
    flex: 1,
    height: 128,
    borderRadius: 28,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 16,
    justifyContent: 'space-between',
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 80,
    borderRadius: 28,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  rowText: { flex: 1, marginLeft: 12 },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: '500' },
  cardSub: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  cardAmount: { color: colors.textPrimary, fontSize: 15, fontWeight: '500' },
});
