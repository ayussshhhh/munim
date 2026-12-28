import { useState } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FloatingNav, TabKey } from './src/components/FloatingNav';
import { ActivityScreen } from './src/screens/ActivityScreen';
import { AssistantScreen } from './src/screens/AssistantScreen';
import { EntryScreen } from './src/screens/EntryScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { PlaceholderScreen } from './src/screens/PlaceholderScreen';
import { SetupScreen, SetupValues } from './src/screens/SetupScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';

// Onboarding: welcome -> setup -> entry. Then the tabs: home, activity, profile, more,
// plus the assistant opened from the home panel or the AI button.
// Values are held in memory only. Persistence is added with the data layer.
type Onboarding = 'welcome' | 'setup' | 'entry';
type Screen = TabKey | 'assistant';

export default function App() {
  const [onboarding, setOnboarding] = useState<Onboarding | 'done'>('welcome');
  const [screen, setScreen] = useState<Screen>('home');
  const [setup, setSetup] = useState<SetupValues>({ budget: '', startDay: 1, currency: 'INR' });

  if (onboarding !== 'done') {
    let step;
    if (onboarding === 'welcome') {
      step = <WelcomeScreen onNext={() => setOnboarding('setup')} />;
    } else if (onboarding === 'setup') {
      step = (
        <SetupScreen
          initial={setup}
          onNext={(values) => {
            setSetup(values);
            setOnboarding('entry');
          }}
        />
      );
    } else {
      step = <EntryScreen onContinueLocally={() => setOnboarding('done')} />;
    }
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        {step}
      </SafeAreaProvider>
    );
  }

  let content;
  if (screen === 'home') {
    content = (
      <HomeScreen
        currency={setup.currency}
        startDay={setup.startDay}
        onOpenAssistant={() => setScreen('assistant')}
      />
    );
  } else if (screen === 'activity') {
    content = <ActivityScreen currency={setup.currency} />;
  } else if (screen === 'assistant') {
    content = <AssistantScreen onClose={() => setScreen('home')} />;
  } else if (screen === 'profile') {
    content = <PlaceholderScreen title="Profile" />;
  } else {
    content = <PlaceholderScreen title="More" />;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>
        {content}
        <FloatingNav
          active={screen === 'assistant' ? null : screen}
          onSelect={(tab) => setScreen(tab)}
          onAssistant={() => setScreen('assistant')}
        />
      </View>
    </SafeAreaProvider>
  );
}
