import React, { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { BlurTargetView } from 'expo-blur';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TAB_MS } from './src/theme/motion';
import { StyleSheet, View } from 'react-native';
import { Text } from './src/components/Text';
import { AskBar, FloatingNav, type TabKey } from './src/components/FloatingNav';
import { AddFab, AddMenu } from './src/components/AddMenu';
import { SpeakScreen } from './src/screens/SpeakScreen';
import { ToastProvider } from './src/components/Toast';
import { StoreProvider, useStore } from './src/state/store';
import { useColors } from './src/theme/useColors';
import { space, type } from './src/theme/tokens';
import { HomeScreen } from './src/screens/HomeScreen';
import { TransactionsScreen } from './src/screens/TransactionsScreen';
import { PlanScreen } from './src/screens/PlanScreen';
import { GrowScreen } from './src/screens/GrowScreen';
import { PayBackScreen } from './src/screens/PayBackScreen';
import { AnalysisScreen } from './src/screens/AnalysisScreen';
import { PeopleScreen } from './src/screens/PeopleScreen';
import { AddTransactionScreen, type EntryPrefill } from './src/screens/AddTransactionScreen';
import { AddAccountScreen } from './src/screens/AddAccountScreen';
import { AccountDetailScreen } from './src/screens/AccountDetailScreen';
import { AssistantScreen } from './src/screens/AssistantScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { GroupsScreen } from './src/screens/GroupsScreen';
import { AppLockGate } from './src/components/AppLockGate';
import { ReminderBridge } from './src/components/ReminderBridge';
import { TransactionDetailScreen } from './src/screens/TransactionDetailScreen';
import { PersonDetailScreen } from './src/screens/PersonDetailScreen';
import { RepaymentScreen } from './src/screens/RepaymentScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { BudgetsScreen, type Mode as BudgetMode } from './src/screens/BudgetsScreen';
import { UpcomingScreen, type Mode as PlannedMode } from './src/screens/UpcomingScreen';
import { NetWorthSheet } from './src/components/NetWorthSheet';
import { holdingsTotal } from './src/domain/holdings';
import { todayIso } from './src/domain/dates';
import type { AiMode } from './src/domain/aiModes';

// Pages pushed over the tabs. The top of the stack is shown; back pops it.
type Page =
  | { kind: 'add'; editId?: string; prefill?: EntryPrefill; startSplit?: boolean; billPayment?: { plannedId: string; remainingMinor: number } }
  | { kind: 'speak' }
  | { kind: 'assistant'; startMode?: AiMode; origin?: string }
  | { kind: 'account'; id?: string }
  | { kind: 'accountDetail'; id: string }
  | { kind: 'notifications' }
  | { kind: 'settings' }
  | { kind: 'groups' }
  | { kind: 'tx'; id: string }
  | { kind: 'person'; id: string }
  | { kind: 'repay'; splitId: string }
  | { kind: 'payback'; friendId: string }
  | { kind: 'analysis' }
  | { kind: 'budgets'; start?: BudgetMode }
  | { kind: 'upcoming'; start?: PlannedMode };

// The topic Munim AI starts in, by the tab it is opened from.
function assistantFor(tab: TabKey): Page {
  switch (tab) {
    case 'transactions':
      return { kind: 'assistant', startMode: 'spending', origin: 'Transactions' };
    case 'plan':
      return { kind: 'assistant', startMode: 'bills', origin: 'Plan' };
    case 'people':
      return { kind: 'assistant', startMode: 'friends', origin: 'People' };
    case 'grow':
      return { kind: 'assistant', startMode: 'investments', origin: 'Grow' };
    default:
      return { kind: 'assistant', startMode: 'everything', origin: 'Home' };
  }
}

export default function App() {
  const [fontsLoaded] = useFonts({
    'AvenirLTStd-Roman': require('./assets/fonts/AvenirLTStd-Roman.otf'),
    'AvenirLTStd-Black': require('./assets/fonts/AvenirLTStd-Black.otf'),
  });
  // Render nothing until the fonts are ready, so text never flashes in the system face.
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <ToastProvider>
          <Root />
        </ToastProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

function Root() {
  const { ready, error, settings } = useStore();
  const c = useColors();

  if (!ready) return <View style={{ flex: 1, backgroundColor: c.canvas }} />;

  if (error) {
    return (
      <View style={[styles.center, { backgroundColor: c.canvas }]}>
        <Text style={[type.title, { color: c.text, textAlign: 'center' }]}>Munim could not open its data.</Text>
        <Text style={[type.body, { color: c.text2, textAlign: 'center', marginTop: space.s1 }]}>{error}</Text>
      </View>
    );
  }

  return (
    <>
      <StatusBar style={settings.theme === 'light' ? 'dark' : 'light'} />
      <AppLockGate>
        {settings.onboarded ? (
          <>
            <Main />
            <ReminderBridge />
          </>
        ) : (
          <OnboardingScreen />
        )}
      </AppLockGate>
    </>
  );
}

// A visited tab stays mounted. Fade-through: the outgoing tab fades out first (80 ms), then the incoming one
// fades in (140 ms), so the two together take TAB_MS and never overlap.
const TAB_OUT_MS = 80;
const TAB_IN_MS = TAB_MS - TAB_OUT_MS;
function TabLayer({ active, children }: { active: boolean; children: React.ReactNode }) {
  const o = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    o.value = active
      ? withTiming(1, { duration: TAB_IN_MS, easing: Easing.out(Easing.cubic) })
      : withTiming(0, { duration: TAB_OUT_MS, easing: Easing.out(Easing.cubic) });
  }, [active, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View
      pointerEvents={active ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, style]}
    >
      {children}
    </Animated.View>
  );
}

function Main() {
  const c = useColors();
  const { snap, settings } = useStore();
  const [tab, setTab] = useState<TabKey>('home');
  const [visited, setVisited] = useState<Set<TabKey>>(() => new Set<TabKey>(['home']));
  const [stack, setStack] = useState<Page[]>([]);
  const [navCompact, setNavCompact] = useState(false);
  const changeTab = (t: TabKey) => {
    setNavCompact(false);
    setVisited((v) => (v.has(t) ? v : new Set(v).add(t)));
    setTab(t);
  };
  const onScrollDirection = (d: 'down' | 'up') => setNavCompact(d === 'down');
  const top = stack[stack.length - 1];
  const push = (p: Page) => setStack((s) => [...s, p]);
  const pop = () => setStack((s) => s.slice(0, -1));
  // Budgets open as a page over the current screen; upcoming items live on the Plan tab.
  const openPlan = (view: 'budgets' | 'upcoming') => {
    if (view === 'budgets') return push({ kind: 'budgets' });
    setStack([]);
    changeTab('plan');
  };
  const [menuOpen, setMenuOpen] = useState(false);
  const [netOpen, setNetOpen] = useState(false);
  const [rangeIdx, setRangeIdx] = useState(0);
  // The add button is hidden on the People, Grow and Plan tabs (Plan has its own add buttons).
  const addVisible = tab !== 'people' && tab !== 'grow' && tab !== 'plan';
  // Screens are the blur source for the nav bar, so the glass shows what is behind it.
  const blurRef = useRef<View>(null);

  const renderTab = (t: TabKey): React.ReactNode => {
    let screen: React.ReactNode = null;
    switch (t) {
    case 'home':
      screen = (
        <HomeScreen
          onOpenSettings={() => push({ kind: 'settings' })}
          onOpenAccount={() => push({ kind: 'account' })}
          onEditAccount={(id) => push({ kind: 'account', id })}
          onOpenAccountDetail={(id) => push({ kind: 'accountDetail', id })}
          onOpenNotifications={() => push({ kind: 'notifications' })}
          onOpenAnalysis={() => push({ kind: 'analysis' })}
          onOpenNetWorth={() => setNetOpen(true)}
          onOpenBudgets={() => push({ kind: 'budgets' })}
          onOpenBudget={(id) => push({ kind: 'budgets', start: { kind: 'detail', id } })}
          onNewBudget={() => push({ kind: 'budgets', start: { kind: 'edit' } })}
          onOpenUpcoming={() => openPlan('upcoming')}
          onOpenPeople={() => changeTab('people')}
          onOpenTransaction={(id) => push({ kind: 'tx', id })}
          onScrollDirection={onScrollDirection}
        />
      );
      break;
    case 'transactions':
      screen = (
        <TransactionsScreen
          onOpenTx={(id) => push({ kind: 'tx', id })}
          onAdd={() => push({ kind: 'add' })}
          onScrollDirection={onScrollDirection}
        />
      );
      break;
    case 'plan':
      screen = (
        <PlanScreen
          onOpenBudgets={() => push({ kind: 'budgets' })}
          onPlannedMode={(m) => push({ kind: 'upcoming', start: m })}
          onOpenAddPayment={(plannedId, remainingMinor) => push({ kind: 'add', billPayment: { plannedId, remainingMinor } })}
          onScrollDirection={onScrollDirection}
        />
      );
      break;
    case 'grow':
      screen = <GrowScreen onScrollDirection={onScrollDirection} />;
      break;
    case 'people':
      screen = (
        <PeopleScreen
          onOpenPerson={(id) => push({ kind: 'person', id })}
          onOpenTx={(id) => push({ kind: 'tx', id })}
          onOpenGroups={() => push({ kind: 'groups' })}
          onScrollDirection={onScrollDirection}
        />
      );
      break;
  }
    return screen;
  };

  // Every page in the stack stays mounted, so the one underneath is intact when the top one is popped.
  const renderPage = (p: Page, i: number) => {
    const key = `${i}-${p.kind}`;
    return (
      <React.Fragment key={key}>
        {p.kind === 'speak' ? (
          <SpeakScreen
            onClose={pop}
            onFill={(prefill) => setStack((s) => [...s.slice(0, -1), { kind: 'add', prefill }])}
          />
        ) : null}
        {p.kind === 'assistant' ? (
          <AssistantScreen
            onClose={pop}
            startMode={p.startMode}
            origin={p.origin}
            onOpenSettings={() => setStack((s) => [...s.slice(0, -1), { kind: 'settings' }])}
          />
        ) : null}
        {p.kind === 'add' ? (
          <AddTransactionScreen key={p.editId ?? 'new'} editId={p.editId} prefill={p.prefill} startSplit={p.startSplit} billPayment={p.billPayment} onClose={pop} />
        ) : null}
        {p.kind === 'account' ? <AddAccountScreen editId={p.id} onClose={pop} /> : null}
        {p.kind === 'accountDetail' ? (
          <AccountDetailScreen
            id={p.id}
            onClose={pop}
            onEdit={(id) => push({ kind: 'account', id })}
            onOpenTx={(id) => push({ kind: 'tx', id })}
          />
        ) : null}
        {p.kind === 'notifications' ? <NotificationsScreen onClose={pop} /> : null}
        {p.kind === 'settings' ? (
          <SettingsScreen
            onClose={pop}
            onAddAccount={() => push({ kind: 'account' })}
            onEditAccount={(id) => push({ kind: 'account', id })}
            onOpenPlan={openPlan}
            onOpenGroups={() => push({ kind: 'groups' })}
          />
        ) : null}
        {p.kind === 'groups' ? <GroupsScreen onClose={pop} /> : null}
        {p.kind === 'tx' ? (
          <TransactionDetailScreen
            id={p.id}
            onClose={pop}
            onRepay={(splitId) => push({ kind: 'repay', splitId })}
            onEdit={() => push({ kind: 'add', editId: p.id })}
            onAddAgain={(prefill) => push({ kind: 'add', prefill })}
          />
        ) : null}
        {p.kind === 'person' ? (
          <PersonDetailScreen
            id={p.id}
            onClose={pop}
            onRepay={(splitId) => push({ kind: 'repay', splitId })}
            onPayBack={(friendId) => push({ kind: 'payback', friendId })}
            onOpenTx={(id) => push({ kind: 'tx', id })}
          />
        ) : null}
        {p.kind === 'repay' ? <RepaymentScreen splitId={p.splitId} onClose={pop} /> : null}
        {p.kind === 'payback' ? <PayBackScreen friendId={p.friendId} onClose={pop} /> : null}
        {p.kind === 'analysis' ? <AnalysisScreen onClose={pop} onOpenTx={(id) => push({ kind: 'tx', id })} /> : null}
        {p.kind === 'budgets' ? (
          <BudgetsScreen onClose={pop} start={p.start} onOpenTx={(id) => push({ kind: 'tx', id })} />
        ) : null}
        {p.kind === 'upcoming' ? <UpcomingScreen onClose={pop} start={p.start} /> : null}
      </React.Fragment>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <BlurTargetView ref={blurRef} style={StyleSheet.absoluteFill}>
        {Array.from(visited).map((t) => (
          <TabLayer key={t} active={t === tab}>
            {renderTab(t)}
          </TabLayer>
        ))}
      </BlurTargetView>
      <FloatingNav active={tab} onChange={changeTab} blurTarget={blurRef} addVisible={addVisible} compact={navCompact} />
      {settings.aiEnabled && !top && !menuOpen && !(tab === 'grow' && snap.holdings.length === 0) ? (
        <AskBar onPress={() => push(assistantFor(tab))} blurTarget={blurRef} addVisible={addVisible} compact={navCompact} />
      ) : null}
      <AddFab visible={addVisible} onPress={() => setMenuOpen(true)} />
      {menuOpen ? (
        <AddMenu
          onClose={() => setMenuOpen(false)}
          onSpeak={() => push({ kind: 'speak' })}
          onAddTransaction={() => push({ kind: 'add' })}
          onSplitBill={() => push({ kind: 'add', startSplit: true })}
        />
      ) : null}

      {/* Net worth is outside the screens' BlurTargetView, so its blur layer can sample the screens behind it. */}
      {netOpen ? (
        <NetWorthSheet
          onClose={() => setNetOpen(false)}
          snap={snap}
          currency={settings.currency}
          rangeIdx={rangeIdx}
          onRangeChange={setRangeIdx}
          today={todayIso()}
          investmentsMinor={settings.includeInvestments ? holdingsTotal(snap.holdings) : 0}
          blurTarget={blurRef}
        />
      ) : null}

      {stack.map((p, i) => renderPage(p, i))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.screen,
  },
});
