import { useRef } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { formatAmount } from '../format';
import { sampleTransactions, SampleTransaction } from '../data/sampleTransactions';
import { colors, CurrencyCode, currencySymbol, ordinal, space } from '../theme/tokens';

type Props = {
  currency: CurrencyCode;
  startDay: number;
  onOpenAssistant: () => void;
};

export function HomeScreen({ currency, startDay, onOpenAssistant }: Props) {
  const symbol = currencySymbol(currency);

  // Pulling the black panel down opens the assistant, like the reference.
  const pull = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 10 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 80) onOpenAssistant();
      },
    }),
  ).current;

  const groups: { label: string; items: SampleTransaction[] }[] = [
    { label: 'Today', items: sampleTransactions.filter((t) => t.day === 'Today') },
    { label: 'Yesterday', items: sampleTransactions.filter((t) => t.day === 'Yesterday') },
  ];

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero} {...pull.panHandlers}>
          <View style={styles.header}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>M</Text>
            </View>
            <Text style={styles.headerTitle}>Your Wallet</Text>
            <Pressable style={styles.iconButton} accessibilityLabel="Notifications">
              <Ionicons name="notifications-outline" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.currencyChip}>
            <Text style={styles.currencyText}>{currency}</Text>
            <Ionicons name="chevron-down" size={14} color={colors.textPrimary} />
          </View>

          <Text style={styles.balanceLabel}>Balance</Text>
          <Text style={styles.balance}>
            <Text style={styles.balanceSymbol}>{symbol}</Text>0.00
          </Text>
          <Text style={styles.meta}>Month starts on the {ordinal(startDay)}</Text>

          <View style={styles.controls}>
            <View style={styles.transferPill}>
              <Pressable style={styles.transferHalf} accessibilityLabel="Send">
                <Ionicons name="arrow-up-outline" size={20} color={colors.textPrimary} />
              </Pressable>
              <View style={styles.divider} />
              <Pressable style={styles.transferHalf} accessibilityLabel="Receive">
                <Ionicons name="arrow-down-outline" size={20} color={colors.textPrimary} />
              </Pressable>
            </View>
            <Pressable style={styles.addButton} accessibilityLabel="Add transaction">
              <Ionicons name="add" size={24} color={colors.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.link}>Add account</Text>

          <Pressable style={styles.handleWrap} onPress={onOpenAssistant} accessibilityLabel="Open assistant">
            <View style={styles.handle} />
          </Pressable>
        </View>

        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Transactions</Text>
            <Text style={styles.linkDark}>See all</Text>
          </View>

          {groups.map((group) => (
            <View key={group.label} style={styles.group}>
              <View style={styles.groupHeader}>
                <Text style={styles.groupLabel}>{group.label}</Text>
                <Text style={styles.groupCount}>{group.items.length} transactions</Text>
              </View>
              {group.items.map((t, index) => (
                <TransactionCard key={t.id} transaction={t} light={index % 2 === 1} symbol={symbol} />
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function TransactionCard({
  transaction,
  light,
  symbol,
}: {
  transaction: SampleTransaction;
  light: boolean;
  symbol: string;
}) {
  const fg = light ? colors.textOnLight : colors.textPrimary;
  const sub = light ? colors.lightText : colors.textSecondary;
  const amountColor = transaction.amount > 0 ? colors.moneyIn : fg;

  return (
    <View style={[styles.card, light ? styles.cardLight : styles.cardDark]}>
      <View style={[styles.cardIcon, light ? styles.cardIconLight : styles.cardIconDark]}>
        <Ionicons name={transaction.icon} size={20} color={colors.textPrimary} />
      </View>
      <View style={styles.cardText}>
        <Text style={[styles.cardTitle, { color: fg }]}>{transaction.title}</Text>
        <Text style={[styles.cardSub, { color: sub }]}>{transaction.subtitle}</Text>
      </View>
      <Text style={[styles.cardAmount, { color: amountColor }]}>
        {formatAmount(transaction.amount, symbol)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  scroll: { paddingBottom: 140 },
  hero: { paddingHorizontal: space.screen, paddingTop: 8, paddingBottom: 56 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentAi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.textPrimary, fontSize: 16, fontWeight: '600' },
  headerTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: '600' },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyChip: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 24,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  currencyText: { color: colors.textPrimary, fontSize: 14 },
  balanceLabel: { color: colors.textSecondary, fontSize: 16, textAlign: 'center', marginTop: 20 },
  balance: { color: colors.textPrimary, fontSize: 52, fontWeight: '500', textAlign: 'center', marginTop: 4 },
  balanceSymbol: { fontSize: 32, color: colors.textSecondary },
  meta: { color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 6 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 24 },
  transferPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.control,
    paddingHorizontal: 4,
  },
  transferHalf: { width: 60, height: 44, alignItems: 'center', justifyContent: 'center' },
  divider: { width: 1, height: 18, backgroundColor: colors.handle },
  addButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    textDecorationLine: 'underline',
    marginTop: 18,
  },
  handleWrap: { alignItems: 'center', paddingTop: 22 },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.handle },

  sheet: {
    backgroundColor: colors.lightSurface,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    marginTop: -32,
    minHeight: 640,
    paddingHorizontal: space.screen,
    paddingTop: 26,
  },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  sheetTitle: { color: colors.textOnLight, fontSize: 22, fontWeight: '500' },
  linkDark: { color: colors.lightText, fontSize: 14, textDecorationLine: 'underline' },
  group: { marginBottom: 18 },
  groupHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  groupLabel: { color: colors.textOnLight, fontSize: 15, fontWeight: '600' },
  groupCount: { color: colors.lightText, fontSize: 13 },

  card: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 76,
    borderRadius: 28,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  cardDark: { backgroundColor: colors.canvas },
  cardLight: { backgroundColor: colors.lightMuted },
  cardIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  cardIconDark: { backgroundColor: colors.control },
  cardIconLight: { backgroundColor: colors.textOnLight },
  cardText: { flex: 1, marginLeft: 12 },
  cardTitle: { fontSize: 15, fontWeight: '500' },
  cardSub: { fontSize: 12, marginTop: 2 },
  cardAmount: { fontSize: 15, fontWeight: '500' },
});
