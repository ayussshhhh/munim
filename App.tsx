import React, { useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { BlurTargetView } from 'expo-blur';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TAB_MS } from './src/theme/motion';
import { StyleSheet, View } from 'react-native';
import { Text } from './src/components/Text';
import { FloatingNav, type TabKey } from './src/components/FloatingNav';
import { AddFab, AddMenu } from './src/components/AddMenu';
import { SpeakScreen } from './src/screens/SpeakScreen';
import { ToastProvider } from './src/components/Toast';
import { StoreProvider, useStore } from './src/state/store';
import { useColors } from './src/theme/useColors';
import { space, type } from './src/theme/tokens';
import { HomeScreen } from './src/screens/HomeScreen';
import { TransactionsScreen } from './src/screens/TransactionsScreen';
import { GrowScreen } from './src/screens/GrowScreen';
import { PayBackScreen } from './src/screens/PayBackScreen';
import { AnalysisScreen } from './src/screens/AnalysisScreen';
import { PeopleScreen } from './src/screens/PeopleScreen';
import { AddTransactionScreen } from './src/screens/AddTransactionScreen';
import { AddAccountScreen } from './src/screens/AddAccountScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TransactionDetailScreen } from './src/screens/TransactionDetailScreen';
import { PersonDetailScreen } from './src/screens/PersonDetailScreen';
import { RepaymentScreen } from './src/screens/RepaymentScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { NetWorthSheet } from './src/components/NetWorthSheet';
import { SAMPLE_HOLDINGS, sampleTotal } from './src/data/sampleInvestments';
import { todayIso } from './src/domain/dates';

// Pages pushed over the tabs. The top of the stack is shown; back pops it.
type Page =
  | { kind: 'add'; editId?: string }
  | { kind: 'speak' }
  | { kind: 'account'; id?: string }
  | { kind: 'notifications' }
  | { kind: 'settings' }
  | { kind: 'tx'; id: string }
  | { kind: 'person'; id: string }
  | { kind: 'repay'; splitId: string }
  | { kind: 'payback'; friendId: string }
  | { kind: 'analysis' };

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
      {settings.onboarded ? <Main /> : <OnboardingScreen />}
    </>
  );
}

function Main() {
  const c = useColors();
  const { snap, settings } = useStore();
  const [tab, setTab] = useState<TabKey>('home');
  const [stack, setStack] = useState<Page[]>([]);
  const top = stack[stack.length - 1];
  const push = (p: Page) => setStack((s) => [...s, p]);
  const pop = () => setStack((s) => s.slice(0, -1));
  const [menuOpen, setMenuOpen] = useState(false);
  const [netOpen, setNetOpen] = useState(false);
  const [rangeIdx, setRangeIdx] = useState(0);
  // The add button is hidden on the People and Grow tabs (they have no add action) and while a page is open.
  const addVisible = !top && tab !== 'people' && tab !== 'grow';
  // Screens are the blur source for the nav bar, so the glass shows what is behind it.
  const blurRef = useRef<View>(null);

  let screen: React.ReactNode;
  switch (tab) {
    case 'home':
      screen = (
        <HomeScreen
          onOpenSettings={() => push({ kind: 'settings' })}
          onOpenTx={(id) => push({ kind: 'tx', id })}
          onOpenAccount={() => push({ kind: 'account' })}
          onEditAccount={(id) => push({ kind: 'account', id })}
          onOpenNotifications={() => push({ kind: 'notifications' })}
          onSeeAll={() => setTab('transactions')}
          onOpenAnalysis={() => push({ kind: 'analysis' })}
          onOpenNetWorth={() => setNetOpen(true)}
        />
      );
      break;
    case 'transactions':
      screen = <TransactionsScreen onOpenTx={(id) => push({ kind: 'tx', id })} onAdd={() => push({ kind: 'add' })} />;
      break;
    case 'grow':
      screen = <GrowScreen />;
      break;
    case 'people':
      screen = (
        <PeopleScreen
          onOpenPerson={(id) => push({ kind: 'person', id })}
          onOpenTx={(id) => push({ kind: 'tx', id })}
        />
      );
      break;
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <BlurTargetView ref={blurRef} style={StyleSheet.absoluteFill}>
        {/* Screens fade in on every tab change, so switching tabs reads as one motion. */}
        <Animated.View key={tab} entering={FadeIn.duration(TAB_MS)} style={{ flex: 1 }}>
          {screen}
        </Animated.View>
      </BlurTargetView>
      <FloatingNav active={tab} onChange={setTab} blurTarget={blurRef} addVisible={addVisible} />
      <AddFab visible={addVisible} onPress={() => setMenuOpen(true)} />
      {menuOpen ? (
        <AddMenu
          onClose={() => setMenuOpen(false)}
          onSpeak={() => push({ kind: 'speak' })}
          onAddTransaction={() => push({ kind: 'add' })}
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
          investmentsMinor={settings.includeInvestments ? sampleTotal(SAMPLE_HOLDINGS) : 0}
          blurTarget={blurRef}
        />
      ) : null}

      {top?.kind === 'speak' ? (
        <SpeakScreen onClose={pop} onAddTransaction={() => setStack((s) => [...s.slice(0, -1), { kind: 'add' }])} />
      ) : null}
      {top?.kind === 'add' ? <AddTransactionScreen key={top.editId ?? 'new'} editId={top.editId} onClose={pop} /> : null}
      {top?.kind === 'account' ? <AddAccountScreen editId={top.id} onClose={pop} /> : null}
      {top?.kind === 'notifications' ? <NotificationsScreen onClose={pop} /> : null}
      {top?.kind === 'settings' ? (
        <SettingsScreen
          onClose={pop}
          onAddAccount={() => push({ kind: 'account' })}
          onEditAccount={(id) => push({ kind: 'account', id })}
        />
      ) : null}
      {top?.kind === 'tx' ? (
        <TransactionDetailScreen
          id={top.id}
          onClose={pop}
          onRepay={(splitId) => push({ kind: 'repay', splitId })}
          onEdit={() => push({ kind: 'add', editId: top.id })}
        />
      ) : null}
      {top?.kind === 'person' ? (
        <PersonDetailScreen
          id={top.id}
          onClose={pop}
          onRepay={(splitId) => push({ kind: 'repay', splitId })}
          onPayBack={(friendId) => push({ kind: 'payback', friendId })}
          onOpenTx={(id) => push({ kind: 'tx', id })}
        />
      ) : null}
      {top?.kind === 'repay' ? <RepaymentScreen splitId={top.splitId} onClose={pop} /> : null}
      {top?.kind === 'payback' ? <PayBackScreen friendId={top.friendId} onClose={pop} /> : null}
      {top?.kind === 'analysis' ? <AnalysisScreen onClose={pop} /> : null}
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
