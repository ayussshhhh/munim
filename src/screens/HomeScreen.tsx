import React, { useMemo, type ReactNode } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../components/Text';
import { PressFeedback } from '../components/Press';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Amount, Button, Caption, IconBox, IconButton, ListRow, ProfileAvatar, SectionLabel, type IconName } from '../components/ui';
import { BudgetCard } from '../components/BudgetCard';
import { holdingsTotal } from '../domain/holdings';
import { accountBalances, netWorth, friendBalances, friendTotals, netWorthAt, periodTotals } from '../domain/ledger';
import { budgetProgress } from '../domain/budgets';
import { sumPlanned, upcomingSplit } from '../domain/planned';
import { navClearance, useScrollNav } from '../components/FloatingNav';
import { addDaysIso, longDate, monthEndIso, monthStartIso, todayIso } from '../domain/dates';
import { initialsOf } from '../domain/lookup';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { formatMoney } from '../domain/money';
import AmbientGlow from '../components/AmbientGlow';
import { radius, space, type } from '../theme/tokens';
import type { HomeSectionKey } from '../domain/types';

export function HomeScreen({
  onOpenSettings,
  onOpenAccount,
  onOpenNotifications,
  onEditAccount,
  onOpenAccountDetail,
  onOpenAnalysis,
  onOpenNetWorth,
  onOpenBudgets,
  onOpenBudget,
  onNewBudget,
  onOpenUpcoming,
  onOpenPeople,
  onOpenTransaction,
  onScrollDirection,
}: {
  onOpenSettings: () => void;
  onOpenAccount: () => void;
  onOpenNotifications: () => void;
  onEditAccount: (id: string) => void;
  onOpenAccountDetail: (id: string) => void;
  onOpenAnalysis: () => void;
  onOpenNetWorth: () => void;
  onOpenBudgets: () => void;
  onOpenBudget: (id: string) => void;
  onNewBudget: () => void;
  onOpenUpcoming: () => void;
  onOpenPeople: () => void;
  onOpenTransaction: (id: string) => void;
  onScrollDirection?: (dir: 'down' | 'up') => void;
}) {
  const c = useColors();
  const { scrollProps } = useScrollNav(onScrollDirection);
  const insets = useSafeAreaInsets();
  const { snap, settings, updateSettings } = useStore();
  const today = todayIso();

  const balances = useMemo(
    () => accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments),
    [snap],
  );
  // Uploaded holdings count toward net worth only when the toggle is on. No upload means 0.
  const investmentsMinor = settings.includeInvestments ? holdingsTotal(snap.holdings) : 0;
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

  // Every active budget shows its current period's spend against the limit, in creation order.
  const activeBudgets = useMemo(
    () =>
      snap.budgets
        .filter((b) => !b.archived)
        .map((b) => ({ b, progress: budgetProgress(b, snap.transactions, snap.categories, today) })),
    [snap, today],
  );
  const showNetWorth = settings.homeSections.find((s) => s.key === 'netWorth')?.visible !== false;
  const planning = useMemo(() => upcomingSplit(snap.planned, today, 7), [snap.planned, today]);
  const dueSoon = useMemo(() => sumPlanned(planning.upcoming, settings.currency), [planning.upcoming, settings.currency]);
  const overdueSum = useMemo(() => sumPlanned(planning.overdue, settings.currency), [planning.overdue, settings.currency]);
  const hasActiveBudgets = activeBudgets.length > 0;
  const totals = useMemo(
    () => friendTotals(friendBalances(snap.friends, snap.splits, snap.repayments, snap.transactions, snap.friendPayments)),
    [snap],
  );
  const recent = useMemo(() => snap.transactions.slice(0, 5), [snap.transactions]);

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

  // Each Home section, keyed so the order and visibility come from settings.homeSections.
  const sectionNodes: Record<HomeSectionKey, ReactNode> = {
    netWorth: null, // The net worth card above is fixed; the figure block is toggled separately.
    owed: (
      <View style={{ marginTop: space.s4 }}>
        <Pressable accessibilityRole="button" onPress={onOpenPeople} hitSlop={{ top: space.s2, bottom: space.s2 }} style={styles.secHead}>
          <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>Owed</SectionLabel>
          <Text style={[type.label, { color: c.text, fontWeight: '500', textDecorationLine: 'underline' }]}>See all</Text>
        </Pressable>
        <View style={styles.tiles}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Owed to you"
            onPress={onOpenPeople}
            style={[styles.tile, { backgroundColor: c.cardFill, borderWidth: 1, borderColor: c.rimTop }]}
          >
            <Caption>Owed to you</Caption>
            <Text style={[type.title, { color: totals.owedToYouMinor > 0 ? c.accent : c.text, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
              {formatMoney(totals.owedToYouMinor, settings.currency)}
            </Text>
            <Caption>{totals.people === 0 ? 'All settled' : `${totals.people} ${totals.people === 1 ? 'person' : 'people'}`}</Caption>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="You owe"
            onPress={onOpenPeople}
            style={[styles.tile, { backgroundColor: c.cardFill, borderWidth: 1, borderColor: c.rimTop }]}
          >
            <Caption>You owe</Caption>
            <Text style={[type.title, { color: totals.youOweMinor > 0 ? c.negative : c.text, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
              {formatMoney(totals.youOweMinor, settings.currency)}
            </Text>
            <Caption>{totals.people === 0 ? 'All settled' : `${totals.people} ${totals.people === 1 ? 'person' : 'people'}`}</Caption>
          </Pressable>
        </View>
      </View>
    ),
    recent: (
      <View style={{ marginTop: space.s4 }}>
        <View style={styles.secHead}>
          <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>Recent</SectionLabel>
        </View>
        {recent.length === 0 ? (
          <View style={styles.summaryLine}>
            <Caption>Nothing recorded yet.</Caption>
          </View>
        ) : (
          recent.map((tx, i) => {
            const cat = snap.categories.find((k) => k.id === tx.categoryId);
            const acc = snap.accounts.find((a) => a.id === tx.accountId);
            const sign = tx.type === 'income' ? 1 : tx.type === 'expense' ? -1 : 0;
            return (
              <ListRow
                key={tx.id}
                first={i === 0}
                onPress={() => onOpenTransaction(tx.id)}
                leading={<IconBox icon={(cat?.icon as IconName) || 'circle'} />}
                title={tx.title || cat?.name || (tx.type === 'transfer' ? 'Transfer' : 'Payment')}
                caption={[cat?.name, acc?.name].filter(Boolean).join(' · ')}
                end={<Amount minor={sign * tx.amountMinor} currency={tx.currency} signed tone={sign > 0 ? 'pos' : 'default'} />}
              />
            );
          })
        )}
      </View>
    ),
    month: (
      <View style={{ marginTop: space.s4 }}>
        <Pressable accessibilityRole="button" onPress={onOpenAnalysis} hitSlop={{ top: space.s2, bottom: space.s2 }} style={styles.secHead}>
          <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>This month</SectionLabel>
          <Text style={[type.label, { color: c.text, fontWeight: '500', textDecorationLine: 'underline' }]}>See all</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Monthly analysis"
          onPress={onOpenAnalysis}
          style={[styles.monthCard, { backgroundColor: c.cardFill, borderWidth: 1, borderColor: c.rimTop }]}
        >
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
      </View>
    ),
    budgets: (
        <View style={{ marginTop: space.s4 }}>
          <Pressable
            accessibilityRole="button"
            onPress={onOpenBudgets}
            hitSlop={{ top: space.s2, bottom: space.s2 }}
            style={styles.secHead}
          >
            <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>Budgets</SectionLabel>
            <Text style={[type.label, { color: c.text, fontWeight: '500', textDecorationLine: 'underline' }]}>See all</Text>
          </Pressable>
          {!hasActiveBudgets ? (
            <View style={styles.block}>
              <Caption>Set a limit for groceries, eating out or anything else.</Caption>
              <Button label="Create budget" wide icon="plus" onPress={onNewBudget} />
            </View>
          ) : (
            <View style={styles.budgetStack}>
              {activeBudgets.map(({ b, progress }) =>
                progress ? (
                  <BudgetCard
                    key={b.id}
                    name={b.name}
                    progress={progress}
                    currency={settings.currency}
                    compact
                    onPress={() => onOpenBudget(b.id)}
                  />
                ) : (
                  <ListRow
                    key={b.id}
                    first
                    onPress={() => onOpenBudget(b.id)}
                    title={b.name}
                    caption={`Starts ${longDate(b.anchorOn)}`}
                  />
                ),
              )}
            </View>
          )}
        </View>
    ),
    upcoming: (
        <View style={{ marginTop: space.s4 }}>
          <Pressable accessibilityRole="button" onPress={onOpenUpcoming} hitSlop={{ top: space.s2, bottom: space.s2 }} style={styles.secHead}>
            <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>Upcoming</SectionLabel>
            <Text style={[type.label, { color: c.text, fontWeight: '500', textDecorationLine: 'underline' }]}>See all</Text>
          </Pressable>
          <View style={styles.tiles}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Upcoming, next 7 days"
              onPress={onOpenUpcoming}
              style={[styles.tile, { backgroundColor: c.cardFill, borderWidth: 1, borderColor: c.rimTop }]}
            >
              <Caption>Upcoming</Caption>
              <Text style={[type.title, { color: c.text, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
                {formatMoney(dueSoon.totalMinor, settings.currency)}
              </Text>
              <Caption>{`${dueSoon.count} due in 7 days`}</Caption>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Overdue items"
              onPress={onOpenUpcoming}
              style={[styles.tile, { backgroundColor: c.cardFill, borderWidth: 1, borderColor: c.rimTop }]}
            >
              <Caption>Overdue</Caption>
              <Text style={[type.title, { color: overdueSum.count > 0 ? c.warning : c.text, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
                {formatMoney(overdueSum.totalMinor, settings.currency)}
              </Text>
              <Caption>{`${overdueSum.count} overdue`}</Caption>
            </Pressable>
          </View>
        </View>
    ),
    accounts: (
        <View style={{ marginTop: space.s4 }}>
          <View style={styles.secHead}>
            <SectionLabel style={{ paddingHorizontal: 0, marginBottom: 0 }}>Accounts</SectionLabel>
            <Caption>This device</Caption>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.screen, gap: space.s1, paddingTop: space.s2 }}
          >
            {snap.accounts.map((a) => (
              <PressFeedback
                key={a.id}
                accessibilityRole="button"
                accessibilityHint="Long press to edit"
                onPress={() => onOpenAccountDetail(a.id)}
                onLongPress={() => onEditAccount(a.id)}
                delayLongPress={350}
                style={[styles.acard, { backgroundColor: c.cardFill, borderWidth: 1, borderColor: c.rimTop }]}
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
    ),
  };

  return (
    <View style={{ flex: 1 }}>
      {/* The net worth card flows up through the header: avatar and bell sit on it, and it hangs down with rounded bottom corners. Pull down on it to open the full overview. */}
      <View style={{ position: 'relative' }}>
      <AmbientGlow />
      <View
        style={[styles.netCard, { backgroundColor: c.surfaceRaised, borderWidth: 1, borderColor: c.rimTop, paddingTop: insets.top + space.s2 }]}
        {...pull.panHandlers}
      >
        <View style={styles.topbar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Open settings" onPress={onOpenSettings} hitSlop={4}>
            <ProfileAvatar avatar={settings.avatar} initials={initialsOf(settings.name)} />
          </Pressable>
          <View>
            <IconButton icon="bell" label="Notifications" onPress={onOpenNotifications} />
            {planning.overdue.length > 0 ? <View pointerEvents="none" style={[styles.bellDot, { backgroundColor: c.warning }]} /> : null}
          </View>
        </View>
        {/* The figure gets the full width on its own line, so a longer value never pushes the other details. */}
        {showNetWorth ? (
        <View style={styles.figureBlock}>
          <SectionLabel style={{ paddingHorizontal: 0, marginBottom: space.s1 }}>Net worth</SectionLabel>
          <Amount minor={total} currency={settings.currency} size={figureSize} numberOfLines={1} />
        </View>
        ) : null}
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
      </View>

      <ScrollView {...scrollProps} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: navClearance(insets.bottom, settings.aiEnabled) }}>
      {settings.homeSections.filter((s) => s.visible && s.key !== 'netWorth').map((s) => (
        <View key={s.key}>
          {sectionNodes[s.key]}
        </View>
      ))}

      </ScrollView>

    </View>
  );
}

const styles = StyleSheet.create({
  bellDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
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
    marginTop: space.s1,
    padding: space.s2,
    borderRadius: radius.xl,
    gap: space.s2,
  },
  monthStats: {
    flexDirection: 'row',
    gap: space.s2,
  },
  monthStat: {
    flex: 1,
    gap: space.s1,
  },
  deltaPill: {
    paddingHorizontal: space.s1,
    height: space.s4,
    justifyContent: 'center',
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
  summaryLine: {
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
  },
  block: {
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
    gap: space.s2,
  },
  budgetStack: {
    paddingTop: space.s2,
    gap: space.s1,
  },
  tiles: {
    flexDirection: 'row',
    gap: space.s2,
    marginHorizontal: space.screen,
    marginTop: space.s2,
  },
  tile: {
    flex: 1,
    padding: space.s2,
    borderRadius: radius.xl,
    gap: space.s1,
  },
  acard: {
    width: 168,
    padding: space.s2,
    borderRadius: radius.xl,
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
