import React, { useMemo } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../components/Text';
import { PressFeedback } from '../components/Press';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Amount, Caption, EmptyState, IconBox, IconButton, ListRow, ProfileAvatar, SectionLabel, type IconName } from '../components/ui';
import { SAMPLE_HOLDINGS, sampleTotal } from '../data/sampleInvestments';
import { accountBalances, netWorth, netWorthAt, periodTotals } from '../domain/ledger';
import { navClearance } from '../components/FloatingNav';
import { addDaysIso, dayLabel, monthEndIso, monthStartIso, todayIso } from '../domain/dates';
import { byId, initialsOf, viewOf } from '../domain/lookup';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { formatMoney } from '../domain/money';
import { radius, space, type } from '../theme/tokens';


const ICON_FALLBACK: IconName = 'circle';

export function HomeScreen({
  onOpenSettings,
  onOpenTx,
  onOpenAccount,
  onOpenNotifications,
  onEditAccount,
  onSeeAll,
  onOpenAnalysis,
  onOpenNetWorth,
}: {
  onOpenSettings: () => void;
  onOpenTx: (id: string) => void;
  onOpenAccount: () => void;
  onOpenNotifications: () => void;
  onEditAccount: (id: string) => void;
  onSeeAll: () => void;
  onOpenAnalysis: () => void;
  onOpenNetWorth: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { snap, settings, updateSettings } = useStore();
  const today = todayIso();

  const balances = useMemo(
    () => accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments),
    [snap],
  );
  // Investments are sample data for now. They count toward net worth only when the toggle is on.
  const investmentsMinor = settings.includeInvestments ? sampleTotal(SAMPLE_HOLDINGS) : 0;
  // Net worth counts only what has happened up to today; future-dated payments are left out.
  const total =
    netWorthAt(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments, `${today}T23:59`) + investmentsMinor;
  // A long value steps down a size so it stays on one line. The figure is otherwise a fixed size.
  const figureSize = formatMoney(total, settings.currency).length > 13 ? 'title' : 'figure';
  // Change since the start of the month, measured from the end of the previous day so a payment at 00:00 on the 1st is not in the start value. Null when there was nothing at the start.
  const startTotal =
    netWorthAt(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments, `${addDaysIso(monthStartIso(today), -1)}T23:59`) +
    investmentsMinor;
  const monthPct = startTotal === 0 ? null : ((total - startTotal) / Math.abs(startTotal)) * 100;
  const month = useMemo(() => {
    const today = todayIso();
    return periodTotals(snap.transactions, monthStartIso(today), monthEndIso(today));
  }, [snap.transactions]);

  const maps = useMemo(
    () => ({
      categories: byId(snap.categories),
      accounts: byId(snap.accounts),
      friends: byId(snap.friends),
      splitByTx: new Map(snap.splits.map((s) => [s.transactionId, s])),
    }),
    [snap],
  );
  const recent = snap.transactions.slice(0, 5);

  // Opens net worth on a downward drag. Capture phase, so it wins over the chips and the scroll view.
  const pull = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          if (g.dy > 40) onOpenNetWorth();
        },
      }),
    [],
  );

  return (
    <View style={{ flex: 1 }}>
      {/* The net worth card flows up through the header: avatar and bell sit on it, and it hangs down with rounded bottom corners. Pull down on it to open the full overview. */}
      <View
        style={[styles.netCard, { backgroundColor: c.surfaceRaised, paddingTop: insets.top + space.s2 }]}
        {...pull.panHandlers}
      >
        <View style={styles.topbar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Open settings" onPress={onOpenSettings}>
            <ProfileAvatar avatar={settings.avatar} initials={initialsOf(settings.name)} />
          </Pressable>
          <IconButton icon="bell" label="Notifications" onPress={onOpenNotifications} />
        </View>
        {/* The figure gets the full width on its own line, so a longer value never pushes the other details. */}
        <View style={styles.figureBlock}>
          <SectionLabel style={{ paddingHorizontal: 0, marginBottom: space.half }}>Net worth</SectionLabel>
          <Amount minor={total} currency={settings.currency} size={figureSize} numberOfLines={1} />
        </View>
        {/* Companion details sit on a row of their own, below the figure. */}
        <View style={styles.netMeta}>
          {monthPct === null ? (
            <View style={[styles.deltaPill, { backgroundColor: c.chip, flexShrink: 1 }]}>
              <Text style={[type.caption, { color: c.text2 }]} numberOfLines={1}>Nothing to compare yet</Text>
            </View>
          ) : (
            <View style={[styles.deltaPill, { backgroundColor: monthPct >= 0 ? c.accentTint : c.chip, flexShrink: 1 }]}>
              <Text style={[type.caption, { color: monthPct >= 0 ? c.accent : c.negative }]} numberOfLines={1}>
                {`${monthPct >= 0 ? '+' : '−'}${Math.abs(monthPct).toFixed(1)}% this month`}
              </Text>
            </View>
          )}
          <View style={styles.investRow}>
            <Caption>Include investments</Caption>
            <Switch
              accessibilityLabel="Include investments in net worth"
              value={settings.includeInvestments}
              onValueChange={(v) => updateSettings({ includeInvestments: v })}
              trackColor={{ false: c.chip, true: c.accentTint }}
              thumbColor={settings.includeInvestments ? c.accent : c.text3}
            />
          </View>
        </View>
        <View style={[styles.grab, { backgroundColor: c.text2, marginTop: space.s2 }]} />
      </View>

      <ScrollView contentContainerStyle={{ paddingTop: space.s3, paddingBottom: navClearance(insets.bottom) }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Monthly analysis"
          onPress={onOpenAnalysis}
          style={[styles.monthCard, { backgroundColor: c.surface }]}
        >
          <View style={styles.monthHead}>
            <Caption>This month</Caption>
            <Feather name="chevron-right" size={18} color={c.text2} />
          </View>
          <View style={styles.monthStats}>
            <View style={styles.monthStat}>
              <Caption>Income</Caption>
              <Amount minor={month.incomeMinor} currency={settings.currency} tone="pos" />
            </View>
            <View style={styles.monthStat}>
              <Caption>Spending</Caption>
              <Amount minor={month.spendingMinor} currency={settings.currency} />
            </View>
          </View>
        </Pressable>

        <View style={{ marginTop: space.s4 }}>
          <View style={styles.secHead}>
            <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>Accounts</SectionLabel>
            <Caption>This device</Caption>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.screen, gap: space.s1, paddingTop: space.s1 }}
          >
            {snap.accounts.map((a) => (
              <PressFeedback
                key={a.id}
                accessibilityRole="button"
                accessibilityHint="Long press to edit"
                onLongPress={() => onEditAccount(a.id)}
                delayLongPress={350}
                style={[styles.acard, { backgroundColor: c.surface }]}
              >
                <Text style={[type.caption, { color: c.text2 }]} numberOfLines={1}>
                  {a.name}
                </Text>
                <Amount minor={balances.get(a.id) ?? 0} currency={a.currency} size="title" numberOfLines={1} />
              </PressFeedback>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add account"
              onPress={onOpenAccount}
              style={[styles.acard, styles.acardAdd, { borderColor: c.text3 }]}
            >
              <Feather name="plus" size={20} color={c.text2} />
              <Text style={[type.caption, { color: c.text2 }]}>Add account</Text>
            </Pressable>
          </ScrollView>
        </View>

        <View style={{ marginTop: space.s4 }}>
          <View style={styles.secHead}>
            <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>Recent</SectionLabel>
            <Pressable onPress={onSeeAll} accessibilityRole="button">
              <Text style={[type.label, { color: c.text, fontWeight: '500', textDecorationLine: 'underline' }]}>See all</Text>
            </Pressable>
          </View>
          {recent.length === 0 ? (
            <View style={{ paddingHorizontal: space.screen, paddingTop: space.s2 }}>
              <EmptyState title="No payments yet" body="Tap Add to record your first one." />
            </View>
          ) : (
            recent.map((tx, i) => {
              const v = viewOf(tx, maps);
              const sign = tx.type === 'income' ? 1 : tx.type === 'expense' ? -1 : 0;
              return (
                <ListRow
                  key={tx.id}
                  first={i === 0}
                  onPress={() => onOpenTx(tx.id)}
                  leading={<IconBox icon={(v.category?.icon as IconName) || ICON_FALLBACK} />}
                  title={tx.title || v.category?.name || 'Payment'}
                  caption={`${dayLabel(tx.occurredOn, today)} · ${v.account?.name ?? ''}`}
                  end={
                    <Amount
                      minor={sign === 0 ? tx.amountMinor : sign * tx.amountMinor}
                      currency={tx.currency}
                      signed={sign !== 0}
                      tone={sign > 0 ? 'pos' : 'default'}
                    />
                  }
                />
              );
            })
          )}
        </View>
      </ScrollView>

    </View>
  );
}

const styles = StyleSheet.create({
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 48,
    marginBottom: space.s3, // room between the avatar row and the figure
  },
  figureBlock: {
    alignSelf: 'stretch',
  },
  // The month pill on the left, the investments switch on the right. Fixed height so the row never jumps.
  netMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.s2,
    marginTop: space.s1,
    height: 32,
  },
  investRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s1,
    height: 32,
  },
  grab: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.sm,
    opacity: 0.6,
  },
  chips: {
    flexDirection: 'row',
    gap: space.s1,
    marginTop: space.s2,
  },
  chip: {
    height: 36,
    paddingHorizontal: space.s2,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Hangs down from the header like a pull-down tab: flush at the top, rounded only at the bottom.
  monthCard: {
    marginHorizontal: space.screen,
    marginTop: space.s3,
    padding: space.s2,
    borderRadius: radius.xl,
    gap: space.s2,
  },
  monthHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthStats: {
    flexDirection: 'row',
    gap: space.s2,
  },
  monthStat: {
    flex: 1,
    gap: space.half,
  },
  deltaPill: {
    paddingHorizontal: space.s1,
    paddingVertical: space.half,
    borderRadius: radius.pill,
  },
  netCard: {
    paddingHorizontal: space.screen,
    paddingBottom: space.s3,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  secHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.screen,
  },
  acard: {
    width: 168,
    padding: space.s2,
    borderRadius: radius.lg,
    gap: space.s1,
  },
  acardAdd: {
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'flex-start',
    justifyContent: 'center',
    height: 96,
  },
});
