import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getDb } from '../data/db';
import { getSettings, loadSnapshot, saveSettings, type Snapshot } from '../data/repository';
import type { Settings } from '../domain/types';

// App-wide state: settings and a snapshot of all local data. Screens call refresh() after writes.

interface StoreValue {
  ready: boolean;
  error: string | null;
  settings: Settings;
  snap: Snapshot;
  refresh: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
}

const EMPTY_SNAP: Snapshot = { accounts: [], categories: [], friends: [], transactions: [], splits: [], repayments: [] };
const DEFAULT_SETTINGS: Settings = { name: '', currency: 'INR', theme: 'dark', onboarded: false, avatar: '', includeInvestments: false };

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [snap, setSnap] = useState<Snapshot>(EMPTY_SNAP);

  const refresh = useCallback(async () => {
    const [s, data] = await Promise.all([getSettings(), loadSnapshot()]);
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

  const value = useMemo(
    () => ({ ready, error, settings, snap, refresh, updateSettings }),
    [ready, error, settings, snap, refresh, updateSettings],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}
