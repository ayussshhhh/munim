import React, { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { Button, Caption } from './ui';
import { authenticate, lockSupport, NO_LOCK_MESSAGE } from '../data/appLock';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';

// Covers the app until the owner unlocks it, on launch and after the app has been in the background.
// The screens underneath stay mounted, so nothing is lost; they are just hidden.

const LockedContext = createContext(false);

// True while the lock screen is up. Anything that acts on its own (like notification buttons) waits for false.
export const useAppLocked = () => useContext(LockedContext);

export function AppLockGate({ children }: { children: ReactNode }) {
  const c = useColors();
  const { settings, updateSettings } = useStore();
  const enabled = settings.appLock;
  const [locked, setLocked] = useState(enabled);
  const [message, setMessage] = useState<string | null>(null);
  const [noLock, setNoLock] = useState(false);
  const busy = useRef(false);

  const unlock = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setMessage(null);
    try {
      const support = await lockSupport();
      setNoLock(!support.available);
      if (!support.available) return setMessage(NO_LOCK_MESSAGE);
      const r = await authenticate('Unlock Munim');
      if (r.ok) setLocked(false);
      else if (r.message) setMessage(r.message);
    } catch {
      setMessage('Could not unlock. Try again.');
    } finally {
      busy.current = false;
    }
  }, []);

  // Turning the lock on from Settings is already authenticated, so it does not lock the screen at once.
  useEffect(() => {
    if (!enabled) setLocked(false);
  }, [enabled]);

  // Lock when the app goes to the background; ask again when it comes back.
  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') setLocked(true);
      if (state === 'active') void unlock();
    });
    return () => sub.remove();
  }, [enabled, unlock]);

  // Ask on launch.
  useEffect(() => {
    if (enabled && locked) void unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <LockedContext.Provider value={locked}>
      {children}
      {locked ? (
        <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: c.canvas }]} accessibilityViewIsModal>
          <Text style={[type.title, { color: c.text, textAlign: 'center' }]}>Munim is locked</Text>
          <Caption>Use your fingerprint, face or phone PIN to continue.</Caption>
          {message ? <Caption tone="neg">{message}</Caption> : null}
          <View style={{ gap: space.s1, alignSelf: 'stretch' }}>
            <Button label="Unlock" wide onPress={() => void unlock()} />
            {noLock ? (
              <Button
                label="Turn off app lock"
                variant="secondary"
                wide
                onPress={() => {
                  setLocked(false);
                  void updateSettings({ appLock: false });
                }}
              />
            ) : null}
          </View>
        </View>
      ) : null}
    </LockedContext.Provider>
  );
}

const styles = StyleSheet.create({
  cover: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s2,
    padding: space.screen,
    zIndex: 1000,
    elevation: 1000,
  },
});
