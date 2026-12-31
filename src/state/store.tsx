import { useColorScheme } from 'react-native';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getDb } from '../data/db';
import { getSettings, loadSnapshot, runAutoLinks, saveSettings, type Snapshot } from '../data/repository';
import { DEFAULT_HOME_SECTIONS } from '../domain/homeSections';
import type { Settings } from '../domain/types';

// App-wide state: settings and a snapshot of all local data. Screens call refresh() after writes.

interface StoreValue {
  ready: boolean;
  error: string | null;
  settings: Settings;
  themePref: Settings['theme'];
  snap: Snapshot;
  refresh: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
}

const EMPTY_SNAP: Snapshot = {
  accounts: [],
  categories: [],
  friends: [],
  transactions: [],
  splits: [],
  repayments: [],
  friendPayments: [],
  budgets: [],
  planned: [],
  plannedSplits: [],
  holdings: [],
  tags: [],
  transactionTags: [],
  groups: [],
};
const DEFAULT_SETTINGS: Settings = { name: '', currency: 'INR', theme: 'black', onboarded: false, avatar: '', includeInvestments: false, homeSections: DEFAULT_HOME_SECTIONS.map((s) => ({ ...s })), postOn: 'today', holdingsFile: '', holdingsImportedAt: '', backupDir: '', aiEnabled: false, aiDetail: 'totals', aiProvider: 'gemini', aiBaseUrl: '', aiModel: '', aiKeyLast4: {}, remindersEnabled: false, reminderDays: 1, appLock: false };

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [snap, setSnap] = useState<Snapshot>(EMPTY_SNAP);

  const refresh = useCallback(async () => {
    const [s, first] = await Promise.all([getSettings(), loadSnapshot()]);
    let data = first;
    try {
      // Links bills to matching transactions on load and after every save. Never blocks the refresh.
      if ((await runAutoLinks()) > 0) data = await loadSnapshot();
    } catch {
      // A failed auto-link leaves everything as it was.
    }
    setSettings(s);
    setSnap(data);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await getDb();
        await refresh();
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Could not open the local database.');
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [refresh]);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      await saveSettings(patch);
      await refresh();
    },
    [refresh],
  );

  const scheme = useColorScheme();
  // 'system' resolves to light or pure black; consumers always see a concrete theme name.
  const resolved = useMemo<Settings>(
    () => (settings.theme === 'system' ? { ...settings, theme: scheme === 'light' ? 'light' : 'black' } : settings),
    [settings, scheme],
  );
  const value = useMemo(
    () => ({ ready, error, settings: resolved, themePref: settings.theme, snap, refresh, updateSettings }),
    [ready, error, resolved, settings.theme, snap, refresh, updateSettings],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}
