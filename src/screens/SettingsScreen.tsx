import React, { useCallback, useEffect, useState } from 'react';
import { useConfirm } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { listHistory, redoLast, undoLast, type HistoryEntry } from '../data/history';
import { longDate } from '../domain/dates';
import { toIsoDate } from '../domain/ledger';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/Text';
import * as ImagePicker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import { Feather } from '@expo/vector-icons';
import {
  Amount,
  Button,
  Caption,
  Dropdown,
  Field,
  ListRow,
  Overlay,
  ProfileAvatar,
  Segmented,
  SectionLabel,
  type IconName,
} from '../components/ui';
import { AI_PROVIDERS, clearAiKey, createCategory, deleteCategory, getAiKey, saveAiSettings, setAccountsCurrency, setAiKey, updateCategory, type AiProvider } from '../data/repository';
import { normalizeBaseUrl, PROVIDERS, testChat, testConnection } from '../data/aiProvider';
import { authenticate, lockSupport, NO_LOCK_MESSAGE } from '../data/appLock';
import { getRateStatus, refreshRatesIfDue } from '../data/fxRates';
import { isStale } from '../domain/fx';
import { requestReminderPermission } from '../data/notifications';
import { ABOUT_APP, ABOUT_DEV, DEV_AVATAR, DEV_NAME, DEV_GITHUB, DEV_SITE } from '../domain/about';
import { SupportSheet } from '../components/SupportSheet';
import { buildCsv, buildFriendActivityCsv } from '../data/exportCsv';
import { buildBackupJson, currentCounts, parseBackup, restoreBackup } from '../data/backup';
import { chooseFolder, pickTextFile, saveTextFile, savePrivateFile, stamp } from '../data/fileIo';
import { accountBalances } from '../domain/ledger';
import { initialsOf } from '../domain/lookup';
import { CURRENCY_CODES, CURRENCY_INFO } from '../domain/money';
import { moveHomeSectionTo, toggleHomeSection } from '../domain/homeSections';
import type { Settings, Category, CategoryKind, CurrencyCode, HomeSectionKey, PostOn } from '../domain/types';
import { ImportCsvScreen } from './ImportCsvScreen';
import { IconPicker } from '../components/IconPicker';
import { ReorderList } from '../components/ReorderList';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, type } from '../theme/tokens';

type Section = 'main' | 'profile' | 'preferences' | 'accounts' | 'categories' | 'home' | 'data' | 'history' | 'experimental' | 'munimAi' | 'about';
// Which category is open in the categories page: an id, 'new' for a new one, or null for the list.
type CategoryEdit = string | 'new' | null;

const EMOJIS = ['🙂', '😎', '🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🌵', '🚀', '🎯', '💼', '🏠', '🌟', '🍀', '🎨', '📚', '☕', '🍕', '⚡', '🌊', '🔥', '🌈', '🪴'];

const TITLES: Record<Section, string> = {
  main: 'Settings',
  profile: 'Profile',
  preferences: 'Preferences',
  accounts: 'Accounts',
  categories: 'Categories',
  home: 'Home sections',
  data: 'Data',
  history: 'Edit details',
  experimental: 'Experimental',
  munimAi: 'Munim AI',
  about: 'About Us',
};

// Settings is a short list of categories. Each opens its own page, so the top level stays calm.
export function SettingsScreen({
  onClose,
  onAddAccount,
  onEditAccount,
  onOpenPlan,
  onOpenGroups,
}: {
  onClose: () => void;
  onAddAccount: () => void;
  onEditAccount: (id: string) => void;
  onOpenPlan: (view: 'budgets' | 'upcoming') => void;
  onOpenGroups: () => void;
}) {
  const c = useColors();
  const toast = useToast();
  const { snap, settings, themePref, updateSettings } = useStore();
  const [section, setSection] = useState<Section>('main');
  const [catEdit, setCatEdit] = useState<CategoryEdit>(null);
  const [dragging, setDragging] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const balances = accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments);
  // Back closes an open category first, then steps back to the Settings list.
  const back = () => {
    if (section === 'categories' && catEdit !== null) return setCatEdit(null);
    if (section === 'main') return onClose();
    if (section === 'munimAi') return setSection('experimental');
    setSection('main');
  };

  return (
    <Overlay title={TITLES[section]} onClose={back} instantBack={section !== 'main'}>
      <ScrollView scrollEnabled={!dragging} contentContainerStyle={{ paddingBottom: space.s6 }}>
        {section === 'main' ? (
          <MainList onOpen={setSection} onOpenPlan={onOpenPlan} onOpenGroups={onOpenGroups} onSupport={() => setSupportOpen(true)} name={settings.name} avatar={settings.avatar} />
        ) : null}

        {section === 'categories' ? <CategoriesPage editing={catEdit} onEdit={setCatEdit} /> : null}

        {section === 'profile' ? (
          <ProfilePage
            name={settings.name}
            avatar={settings.avatar}
            onName={(name) => updateSettings({ name: name.trim() })}
            onAvatar={(avatar) => updateSettings({ avatar })}
          />
        ) : null}

        {section === 'preferences' ? (
          <View style={styles.page}>
            <SectionLabel style={{ paddingHorizontal: 0 }}>Appearance</SectionLabel>
            <Segmented<Settings['theme']>
              options={[
                { value: 'system', label: 'System' },
                { value: 'black', label: 'Black' },
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
              value={themePref}
              onChange={(t) => updateSettings({ theme: t })}
            />
            <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s4 }}>Currency</SectionLabel>
            <CurrencyPage
              current={settings.currency}
              locked={snap.transactions.length > 0}
              onChange={async (code) => {
                if (snap.transactions.length > 0) {
                  toast.show('Currency is locked after your first payment.', 'error');
                  return;
                }
                await setAccountsCurrency(code);
                await updateSettings({ currency: code });
              }}
            />
            <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s4 }}>Upcoming</SectionLabel>
            <Segmented<PostOn>
              options={[
                { value: 'today', label: 'Today' },
                { value: 'due', label: 'Due date' },
              ]}
              value={settings.postOn}
              onChange={(postOn) => updateSettings({ postOn })}
            />
            <ReminderAndLockSettings />
          </View>
        ) : null}

        {section === 'accounts' ? (
          <View>
            {snap.accounts.map((a, i) => (
              <ListRow
                key={a.id}
                first={i === 0}
                onPress={() => onEditAccount(a.id)}
                title={a.name}
                caption={a.isPrimary ? 'Primary' : a.currency}
                end={<Amount minor={balances.get(a.id) ?? a.openingMinor} currency={a.currency} />}
              />
            ))}
            <View style={styles.page}>
              <Button label="Add account" variant="secondary" wide icon="plus" onPress={onAddAccount} />
              <Caption>Tap an account to edit its name or current balance.</Caption>
            </View>
          </View>
        ) : null}

        {section === 'home' ? <HomeSectionsPage onDragChange={setDragging} /> : null}
        {section === 'data' ? <DataPage onOpenHistory={() => setSection('history')} /> : null}
        {section === 'history' ? <HistoryPage /> : null}
        {section === 'experimental' ? <ExperimentalPage onOpen={setSection} /> : null}
        {section === 'munimAi' ? <MunimAiPage /> : null}
        {section === 'about' ? <AboutPage /> : null}
      </ScrollView>
      {supportOpen ? <SupportSheet onClose={() => setSupportOpen(false)} /> : null}
    </Overlay>
  );
}

// Planned-payment reminders and the app lock. Both are device settings: they are not part of a backup.
const REMINDER_DAY_OPTIONS = [
  { value: '0', label: 'On the day' },
  { value: '1', label: '1 day' },
  { value: '2', label: '2 days' },
  { value: '3', label: '3 days' },
  { value: '7', label: '1 week' },
];

function ExchangeRatesSettings() {
  const c = useColors();
  const [status, setStatus] = useState<{ fetchedAt: string | null; rateOn: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getRateStatus().then(setStatus).catch(() => {});
  }, []);

  const refresh = async () => {
    setBusy(true);
    setFailed(false);
    const before = status?.fetchedAt ?? null;
    try {
      await refreshRatesIfDue(true);
    } catch {
      // handled below by comparing the status
    }
    try {
      const next = await getRateStatus();
      setStatus(next);
      const old = !next.fetchedAt || isStale(next.fetchedAt, new Date().toISOString());
      if (next.fetchedAt === before && old) setFailed(true);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  const fetchedAt = status?.fetchedAt ?? null;
  const stale = fetchedAt ? isStale(fetchedAt, new Date().toISOString()) : false;
  const rowStyle = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.s2 };
  const when = fetchedAt
    ? new Date(fetchedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : 'Never';

  return (
    <View style={{ gap: space.s1 }}>
      <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s4 }}>Exchange rates</SectionLabel>
      <Caption>Rates from Frankfurter (central bank reference rates). Only currency codes are sent.</Caption>
      <View style={rowStyle}>
        <Text style={[type.row, { color: c.text, flex: 1 }]}>Last checked</Text>
        <Text style={[type.row, { color: c.text2 }]}>{when}</Text>
      </View>
      <View style={rowStyle}>
        <Text style={[type.row, { color: c.text, flex: 1 }]}>Rates dated</Text>
        <Text style={[type.row, { color: c.text2 }]}>{status?.rateOn ?? '—'}</Text>
      </View>
      {stale ? <Caption tone="neg">Rates are more than 48 hours old. Refresh before recording foreign-currency entries.</Caption> : null}
      {failed ? <Caption tone="neg">Couldn't reach the rate service. Try again later.</Caption> : null}
      <Button label={busy ? 'Refreshing...' : 'Refresh now'} variant="secondary" wide disabled={busy} onPress={() => void refresh()} />
    </View>
  );
}

function ReminderAndLockSettings() {
  const c = useColors();
  const toast = useToast();
  const { settings, updateSettings } = useStore();
  const { ask, dialog } = useConfirm();

  const turnOnReminders = () =>
    ask({
      title: 'Allow reminders?',
      body: 'Munim will ask your phone for permission to show notifications, so it can remind you before a planned payment is due. Reminders are made on this phone and nothing is sent anywhere.',
      confirmLabel: 'Continue',
      onConfirm: async () => {
        try {
          if (await requestReminderPermission()) await updateSettings({ remindersEnabled: true });
          else toast.show('Notifications are off for Munim. Allow them in your phone settings to get reminders.', 'error');
        } catch {
          toast.show('Could not turn on reminders.', 'error');
        }
      },
    });

  const toggleLock = async (on: boolean) => {
    try {
      const support = await lockSupport();
      if (!support.available) return toast.show(NO_LOCK_MESSAGE, 'error');
      // Turning the lock on or off needs the owner to prove who they are first.
      const r = await authenticate(on ? 'Turn on app lock' : 'Turn off app lock');
      if (!r.ok) {
        if (!r.cancelled && r.message) toast.show(r.message, 'error');
        return;
      }
      await updateSettings({ appLock: on });
    } catch {
      toast.show('Could not change the app lock.', 'error');
    }
  };

  return (
    <View style={{ gap: space.s1 }}>
      {dialog}
      <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s4 }}>Reminders</SectionLabel>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
        <Text style={[type.row, { color: c.text, flex: 1 }]}>Default for bills</Text>
        <Switch
          accessibilityLabel="Default for bills"
          value={settings.remindersEnabled}
          onValueChange={(on) => (on ? turnOnReminders() : void updateSettings({ remindersEnabled: false }))}
          trackColor={{ false: c.chip, true: c.accentTint }}
          thumbColor={settings.remindersEnabled ? c.accent : c.text3}
        />
      </View>
      {settings.remindersEnabled ? (
        <>
          <Caption>Remind me</Caption>
          <Segmented<string>
            options={REMINDER_DAY_OPTIONS}
            value={String(settings.reminderDays)}
            onChange={(v) => updateSettings({ reminderDays: Number(v) })}
          />
          <Caption>Each reminder has Pay and Skip buttons, and arrives at 9:00.</Caption>
        </>
      ) : null}
      <ExchangeRatesSettings />
      <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s4 }}>Security</SectionLabel>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
        <Text style={[type.row, { color: c.text, flex: 1 }]}>App lock</Text>
        <Switch
          accessibilityLabel="App lock"
          value={settings.appLock}
          onValueChange={(on) => void toggleLock(on)}
          trackColor={{ false: c.chip, true: c.accentTint }}
          thumbColor={settings.appLock ? c.accent : c.text3}
        />
      </View>
      <Caption>Ask for your fingerprint, face or phone PIN when Munim opens and when you return to it.</Caption>
    </View>
  );
}

// Categories: list, then edit one (name, type, icon) or add one. Every change asks first.
function CategoriesPage({ editing, onEdit }: { editing: CategoryEdit; onEdit: (e: CategoryEdit) => void }) {
  const c = useColors();
  const { snap } = useStore();
  if (editing !== null) {
    const existing = editing === 'new' ? undefined : snap.categories.find((k) => k.id === editing);
    return <CategoryForm key={editing} existing={existing} onDone={() => onEdit(null)} />;
  }
  return (
    <View>
      {snap.categories.map((k, i) => (
        <ListRow
          key={k.id}
          first={i === 0}
          onPress={() => onEdit(k.id)}
          leading={
            <View style={[styles.iconBox, { backgroundColor: c.chip }]}>
              <Feather name={k.icon as IconName} size={18} color={c.text} />
            </View>
          }
          title={k.name}
          caption={k.kind === 'expense' ? 'Expense' : 'Income'}
          end={<Feather name="chevron-right" size={18} color={c.text2} />}
        />
      ))}
      <View style={styles.page}>
        <Button label="Add category" variant="secondary" wide icon="plus" onPress={() => onEdit('new')} />
        <Caption>Tap a category to change its name, type or icon.</Caption>
      </View>
    </View>
  );
}

function CategoryForm({ existing, onDone }: { existing?: Category; onDone: () => void }) {
  const { snap, refresh } = useStore();
  const { ask, dialog } = useConfirm();
  const [name, setName] = useState(existing?.name ?? '');
  const [kind, setKind] = useState<CategoryKind>(existing?.kind ?? 'expense');
  const [icon, setIcon] = useState<string>(existing?.icon ?? 'more-horizontal');
  const [error, setError] = useState<string | null>(null);
  const usedBy = existing ? snap.transactions.filter((t) => t.categoryId === existing.id).length : 0;

  const save = () => {
    setError(null);
    if (!name.trim()) return setError('Give the category a name.');
    const apply = async () => {
      if (existing) await updateCategory(existing.id, { name: name.trim(), kind, icon });
      else await createCategory({ name: name.trim(), kind, icon, parentId: null });
      await refresh();
      onDone();
    };
    ask({
      title: existing ? 'Save changes to this category?' : 'Add this category?',
      body: existing
        ? `${usedBy} payment${usedBy === 1 ? '' : 's'} use this category and will show the new name and icon.`
        : 'It will appear when you add a payment.',
      confirmLabel: 'Save',
      onConfirm: () => void apply(),
    });
  };

  const remove = () => {
    if (!existing) return;
    ask({
      title: `Delete "${existing.name}"?`,
      body: `${usedBy} payment${usedBy === 1 ? '' : 's'} will become uncategorised. You can undo this from Settings › Data › Edit details.`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteCategory(existing.id);
        await refresh();
        onDone();
      },
    });
  };

  return (
    <View style={styles.page}>
      {dialog}
      <Field label="Name" value={name} onChangeText={setName} accessibilityLabel="Category name" />
      <Segmented<CategoryKind>
        options={[
          { value: 'expense', label: 'Expense' },
          { value: 'income', label: 'Income' },
        ]}
        value={kind}
        onChange={setKind}
      />
      <SectionLabel style={{ paddingHorizontal: 0 }}>Icon</SectionLabel>
      <IconPicker value={icon} onChange={setIcon} />
      {error ? <Caption tone="neg">{error}</Caption> : null}
      <Button label={existing ? 'Save changes' : 'Add category'} wide onPress={save} />
      {existing ? <Button label="Delete category" variant="ghost" wide onPress={remove} /> : null}
    </View>
  );
}

// Home sections: show or hide each card and change the order. Net worth stays first.
function HomeSectionsPage({ onDragChange }: { onDragChange: (dragging: boolean) => void }) {
  const c = useColors();
  const { settings, updateSettings } = useStore();
  const labels: Record<HomeSectionKey, string> = {
    netWorth: 'Net worth',
    budgets: 'Budgets',
    upcoming: 'Upcoming',
    owed: 'Owed to you / You owe',
    month: 'Month',
    accounts: 'Accounts',
    recent: 'Recent',
  };
  const list = settings.homeSections;
  return (
    <View style={styles.page}>
      <Caption>Net worth is always first.</Caption>
      <View style={{ marginTop: space.s2 }}>
        <ReorderList
          items={list}
          keyOf={(s) => s.key}
          labelOf={(s) => labels[s.key]}
          onDragChange={onDragChange}
          onReorder={(key, to) => updateSettings({ homeSections: moveHomeSectionTo(list, key as HomeSectionKey, to) })}
          renderItem={(s) => (
            <>
              <Text style={[type.row, { color: c.text, flex: 1 }]} numberOfLines={1}>
                {labels[s.key]}
              </Text>
              <Switch
                accessibilityLabel={`Show ${labels[s.key]} on Home`}
                value={s.visible}
                onValueChange={() => updateSettings({ homeSections: toggleHomeSection(list, s.key) })}
                trackColor={{ false: c.chip, true: c.accentTint }}
                thumbColor={s.visible ? c.accent : c.text3}
              />
            </>
          )}
        />
      </View>
    </View>
  );
}

function MainList({
  onOpen,
  onOpenGroups,
  onSupport,
  name,
  avatar,
}: {
  onOpen: (s: Section) => void;
  onOpenPlan: (view: 'budgets' | 'upcoming') => void;
  onOpenGroups: () => void;
  onSupport: () => void;
  name: string;
  avatar: string;
}) {
  const c = useColors();
  const { settings, themePref } = useStore();
  const rows: { key: Section | 'groups'; icon: IconName; title: string; caption: string }[] = [
    {
      key: 'preferences',
      icon: 'sliders',
      title: 'Preferences',
      caption: `${themePref === 'system' ? 'System' : settings.theme === 'black' ? 'Black' : settings.theme === 'light' ? 'Light' : 'Dark'} · ${settings.currency}`,
    },
    { key: 'accounts', icon: 'credit-card', title: 'Accounts', caption: 'Wallets and current balances' },
    { key: 'categories', icon: 'grid', title: 'Categories', caption: 'Names, types and icons' },
    { key: 'groups', icon: 'users', title: 'Groups', caption: 'Saved sets of friends to split with' },
    { key: 'home', icon: 'home', title: 'Home sections', caption: 'Which cards show on Home, and in what order' },
    { key: 'data', icon: 'database', title: 'Data', caption: 'Export and intro' },
    { key: 'experimental', icon: 'zap', title: 'Experimental', caption: `Munim AI · ${settings.aiEnabled ? 'On' : 'Off'}` },
  ];
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        onPress={() => onOpen('profile')}
        style={[styles.profileCard, { backgroundColor: c.surface }]}
      >
        <ProfileAvatar avatar={avatar} initials={initialsOf(name)} size={56} />
        <View style={{ flex: 1 }}>
          <Text style={[type.title, { color: c.text }]} numberOfLines={1}>
            {name || 'Your name'}
          </Text>
          <Caption>Profile and avatar</Caption>
        </View>
        <Feather name="chevron-right" size={18} color={c.text2} />
      </Pressable>

      <View style={{ marginTop: space.s3 }}>
        {rows.map((r, i) => (
          <ListRow
            key={r.key}
            first={i === 0}
            onPress={() => (r.key === 'groups' ? onOpenGroups() : onOpen(r.key))}
            leading={
              <View style={[styles.iconBox, { backgroundColor: c.chip }]}>
                <Feather name={r.icon} size={18} color={c.text} />
              </View>
            }
            title={r.title}
            caption={r.caption}
            end={<Feather name="chevron-right" size={18} color={c.text2} />}
          />
        ))}
      </View>

      <SectionLabel style={{ marginTop: space.s4 }}>About</SectionLabel>
      <ListRow
        first
        onPress={() => onOpen('about')}
        leading={
          <View style={[styles.iconBox, { backgroundColor: c.chip }]}>
            <Feather name="user" size={18} color={c.text} />
          </View>
        }
        title="About Us"
        end={<Feather name="chevron-right" size={18} color={c.text2} />}
      />
      <ListRow
        onPress={onSupport}
        leading={
          <View style={[styles.iconBox, { backgroundColor: c.chip }]}>
            <Feather name="coffee" size={18} color={c.text} />
          </View>
        }
        title="Support Munim"
        caption="Buy the developer a coffee"
        end={<Feather name="chevron-right" size={18} color={c.text2} />}
      />
    </View>
  );
}

// Experimental: a short list of early features. Each opens its own page.
function ExperimentalPage({ onOpen }: { onOpen: (s: Section) => void }) {
  const c = useColors();
  const { settings } = useStore();
  return (
    <View>
      <View style={styles.page}>
        <Caption>Early features. They may change or go away.</Caption>
      </View>
      <ListRow
        first
        onPress={() => onOpen('munimAi')}
        leading={
          <View style={[styles.iconBox, { backgroundColor: c.chip }]}>
            <Feather name="zap" size={18} color={c.text} />
          </View>
        }
        title="Munim AI"
        caption={`Ask about your money · ${settings.aiEnabled ? 'On' : 'Off'}`}
        end={<Feather name="chevron-right" size={18} color={c.text2} />}
      />
    </View>
  );
}

// Munim AI setup: provider, key, connection, model, what is shared, then activate.
function MunimAiPage() {
  const c = useColors();
  const { settings, refresh } = useStore();
  const { ask, dialog } = useConfirm();
  const provider = settings.aiProvider;
  const info = PROVIDERS[provider];
  const last4 = settings.aiKeyLast4[provider] ?? null;
  const hasKey = !!last4;
  const [draft, setDraft] = useState('');
  const [baseUrl, setBaseUrl] = useState(settings.aiBaseUrl);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [chatTesting, setChatTesting] = useState(false);
  const [chatStatus, setChatStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [providerNote, setProviderNote] = useState(false);
  const model = settings.aiModel;

  const switchProvider = async (p: AiProvider) => {
    if (p === provider) return;
    setProviderNote(settings.aiEnabled);
    setModels([]);
    setDraft('');
    setError(null);
    setStatus(null);
    setChatStatus(null);
    setBaseUrl('');
    await saveAiSettings({ aiProvider: p, aiModel: '', aiBaseUrl: '', ...(settings.aiEnabled ? { aiEnabled: false } : {}) });
    await refresh();
  };
  const saveBaseUrl = async () => {
    const v = normalizeBaseUrl(baseUrl);
    setBaseUrl(v);
    await saveAiSettings({ aiBaseUrl: v, ...(v !== settings.aiBaseUrl ? { aiEnabled: false } : {}) });
    await refresh();
  };
  const saveKey = async () => {
    setError(null);
    try {
      await setAiKey(provider, draft);
      setDraft('');
      setModels([]);
      setStatus(null);
      setChatStatus(null);
      await saveAiSettings({ aiEnabled: false });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the key.');
    }
  };
  const removeKey = () =>
    ask({
      title: 'Remove the API key?',
      body: 'Munim AI will turn off until you add a key again.',
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: async () => {
        await clearAiKey(provider);
        setModels([]);
        setStatus(null);
        setChatStatus(null);
        await saveAiSettings({ aiModel: '', aiEnabled: false });
        await refresh();
      },
    });
  const runTest = async () => {
    setTesting(true);
    setStatus(null);
    setChatStatus(null);
    try {
      if (info.editableBaseUrl) await saveBaseUrl();
      const key = (await getAiKey(provider)) ?? draft;
      const res = await testConnection(provider, key, info.editableBaseUrl ? normalizeBaseUrl(baseUrl) : undefined);
      if (res.ok) {
        setModels(res.models);
        setStatus({ ok: true, text: `Connected. ${res.models.length} models found.` });
        if (res.models.length && !res.models.includes(model)) {
          const pick = res.models.find((m) => m.toLowerCase().includes('flash')) ?? res.models[0];
          await saveAiSettings({ aiModel: pick });
          await refresh();
        }
      } else {
        setModels([]);
        setStatus({ ok: false, text: res.message });
      }
    } catch {
      setStatus({ ok: false, text: "Couldn't save the setting. Try again." });
    } finally {
      setTesting(false);
    }
  };
  const runChat = async () => {
    setChatTesting(true);
    setChatStatus(null);
    try {
      const key = (await getAiKey(provider)) ?? draft;
      const res = await testChat(provider, key, model, info.editableBaseUrl ? normalizeBaseUrl(baseUrl) : undefined);
      setChatStatus({ ok: res.ok, text: res.ok ? 'Chat works. The model replied.' : res.message });
    } finally {
      setChatTesting(false);
    }
  };
  const setEnabled = async (v: boolean) => {
    await saveAiSettings({ aiEnabled: v });
    await refresh();
  };
  const detailRows: { value: 'totals' | 'names'; title: string; caption: string }[] = [
    { value: 'totals', title: 'Totals only', caption: 'Sums by category, account and month. No names or notes.' },
    { value: 'names', title: 'Include payment names', caption: 'Also payment titles, notes, tags, friend and holding names.' },
  ];
  const canActivate = hasKey && !!model && (!info.editableBaseUrl || !!normalizeBaseUrl(baseUrl));

  return (
    <View style={styles.page}>
      {dialog}
      <Text style={[type.row, { color: c.text }]}>Munim AI</Text>
      <Caption>{settings.aiEnabled ? 'Active' : 'Off'}</Caption>

      <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s3 }}>Provider</SectionLabel>
      <Dropdown<AiProvider>
        label="Provider"
        value={provider}
        options={AI_PROVIDERS.map((p) => ({ value: p, label: PROVIDERS[p].label }))}
        onChange={(p) => void switchProvider(p)}
      />
      {providerNote ? <Caption>Activate again to use the new provider.</Caption> : null}
      {info.keyLink ? <Caption>{`Get a key: ${info.keyLink}`}</Caption> : null}

      {info.editableBaseUrl ? (
        <>
          <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s3 }}>Base URL</SectionLabel>
          <Field
            label="Base URL"
            value={baseUrl}
            onChangeText={setBaseUrl}
            onEndEditing={() => void saveBaseUrl()}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Base URL"
          />
        </>
      ) : null}

      <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s3 }}>API key</SectionLabel>
      {hasKey ? (
        <>
          <ListRow first title={`Key saved · ••••${last4}`} />
          <Button label="Remove key" variant="ghost" wide onPress={removeKey} />
        </>
      ) : (
        <>
          <Field
            label="API key"
            value={draft}
            onChangeText={setDraft}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="API key"
          />
          {error ? <Caption tone="neg">{error}</Caption> : null}
          <Button label="Save key" wide onPress={saveKey} disabled={!draft.trim()} />
        </>
      )}

      <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s3 }}>Connection</SectionLabel>
      <Button label={testing ? 'Testing...' : 'Test connection'} variant="secondary" wide onPress={() => void runTest()} disabled={testing || (!hasKey && !draft.trim())} />
      {status ? <Caption tone={status.ok ? 'pos' : 'neg'}>{status.text}</Caption> : null}

      <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s3 }}>Model</SectionLabel>
      {models.length ? (
        <Dropdown<string>
          label="Model"
          value={model || null}
          options={models.map((m) => ({ value: m, label: m }))}
          onChange={async (aiModel) => {
            setChatStatus(null);
            await saveAiSettings({ aiModel });
            await refresh();
          }}
        />
      ) : (
        <>
          <Caption>Test the connection to load models.</Caption>
          {model ? <ListRow first title={`Model · ${model}`} /> : null}
        </>
      )}
      {model ? (
        <>
          <Button label={chatTesting ? 'Testing...' : 'Test chat'} variant="secondary" wide onPress={() => void runChat()} disabled={chatTesting || !hasKey} />
          {chatStatus ? <Caption tone={chatStatus.ok ? 'pos' : 'neg'}>{chatStatus.text}</Caption> : null}
        </>
      ) : null}

      <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s3 }}>What Munim AI can share</SectionLabel>
      {detailRows.map((r) => {
        const selected = settings.aiDetail === r.value;
        return (
          <Pressable
            key={r.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={async () => {
              await saveAiSettings({ aiDetail: r.value });
              await refresh();
            }}
            style={[styles.detailRow, selected ? { backgroundColor: c.accentTint } : null]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[type.row, { color: c.text }]}>{r.title}</Text>
              <Text style={[type.caption, { color: c.text2 }]}>{r.caption}</Text>
            </View>
            {selected ? <Feather name="check" size={18} color={c.accent} /> : null}
          </Pressable>
        );
      })}

      <Text style={[type.caption, { color: c.text2, marginTop: space.s3 }]}>Munim AI sends your question and what you choose above to your provider, using your own key.</Text>
      <Text style={[type.caption, { color: c.text2 }]}>Only when you ask. Nothing is sent until you activate.</Text>
      <Text style={[type.caption, { color: c.text2 }]}>Your provider's terms apply.</Text>

      <View style={{ marginTop: space.s3, gap: space.s1 }}>
        {settings.aiEnabled ? (
          <Button label="Turn off" variant="ghost" wide onPress={() => void setEnabled(false)} />
        ) : (
          <>
            <Button label="Activate Munim AI" wide onPress={() => void setEnabled(true)} disabled={!canActivate} />
            {!canActivate ? <Caption>Save a key and choose a model first.</Caption> : null}
          </>
        )}
      </View>
    </View>
  );
}

function AboutPage() {
  const c = useColors();
  const [avatarFailed, setAvatarFailed] = useState(false);
  return (
    <View>
      <View style={[styles.page, { alignItems: 'center' }]}>
        <Image
          source={require('../../assets/icon/Master/option-d-coin-character.png')}
          style={{ width: 80, height: 80, borderRadius: radius.xl }}
        />
        <Text style={[type.title, { color: c.text, marginTop: space.s2 }]}>Munim</Text>
      </View>
      <View style={styles.page}>
        <SectionLabel style={{ paddingHorizontal: 0 }}>About Munim</SectionLabel>
        <Caption>{ABOUT_APP}</Caption>
        <SectionLabel style={{ paddingHorizontal: 0, marginTop: space.s4 }}>About Me</SectionLabel>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
          {avatarFailed ? (
            <ProfileAvatar avatar="" initials={initialsOf(DEV_NAME)} size={56} />
          ) : (
            <Image
              source={{ uri: DEV_AVATAR }}
              onError={() => setAvatarFailed(true)}
              style={{ width: 56, height: 56, borderRadius: radius.pill, backgroundColor: c.chip }}
            />
          )}
          <Text style={[type.body, { color: c.text, flex: 1 }]}>{ABOUT_DEV}</Text>
        </View>
      </View>
      <ListRow first title="Website" caption={DEV_SITE} onPress={() => Linking.openURL(DEV_SITE).catch(() => {})} end={<Feather name="external-link" size={18} color={c.text2} />} />
      <ListRow title="GitHub" caption={DEV_GITHUB} onPress={() => Linking.openURL(DEV_GITHUB).catch(() => {})} end={<Feather name="external-link" size={18} color={c.text2} />} />
    </View>
  );
}

function ProfilePage({
  name,
  avatar,
  onName,
  onAvatar,
}: {
  name: string;
  avatar: string;
  onName: (n: string) => void;
  onAvatar: (a: string) => void;
}) {
  const c = useColors();
  const toast = useToast();
  const { width } = useWindowDimensions();
  // Six equal columns across the page width, with 8pt gaps, so the grid fills the row.
  const emojiCell = (width - space.screen * 2 - space.s1 * 5) / 6;
  const [draft, setDraft] = useState(name);

  const pickPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (res.canceled || !res.assets[0]) return;
    try {
      // Copy the picked file into app storage so it survives the picker's temporary cache.
      const src = new File(res.assets[0].uri);
      const dest = new File(Paths.document, `avatar-${Date.now()}.jpg`);
      src.copy(dest);
      onAvatar(`photo:${dest.uri}`);
    } catch {
      toast.show('Could not save photo. Try another picture.', 'error');
    }
  };

  return (
    <View style={styles.page}>
      <View style={styles.previewWrap}>
        <ProfileAvatar avatar={avatar} initials={initialsOf(draft)} size={96} />
      </View>

      <SectionLabel style={{ paddingHorizontal: 0 }}>Choose an emoji</SectionLabel>
      <View style={styles.emojiGrid}>
        {EMOJIS.map((e) => {
          const on = avatar === `emoji:${e}`;
          return (
            <Pressable
              key={e}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onAvatar(`emoji:${e}`)}
              style={[styles.emojiCell, { width: emojiCell, height: emojiCell, backgroundColor: on ? c.accentTint : c.surface, borderColor: on ? c.accent : 'transparent' }]}
            >
              <Text style={{ fontSize: 24 }}>{e}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: space.s1, marginTop: space.s3 }}>
        <Button label="Choose a photo" variant="secondary" wide icon="image" onPress={pickPhoto} />
        {avatar ? <Button label="Use initials" variant="ghost" wide onPress={() => onAvatar('')} /> : null}
      </View>

      <View style={{ marginTop: space.s4, gap: space.s1 }}>
        <Field
          label="Name"
          placeholder="Your name"
          accessibilityLabel="Your name"
          value={draft}
          onChangeText={setDraft}
          onEndEditing={() => onName(draft)}
          returnKeyType="done"
        />
        <Caption>Stored on this device only.</Caption>
      </View>
    </View>
  );
}

function CurrencyPage({
  current,
  locked,
  onChange,
}: {
  current: CurrencyCode;
  locked: boolean;
  onChange: (c: CurrencyCode) => void;
}) {
  // Inside the Preferences page, so it has no page padding of its own.
  return (
    <View>
      <Dropdown<CurrencyCode>
        label="Currency"
        value={current}
        options={CURRENCY_CODES.map((code) => ({
          value: code,
          label: `${CURRENCY_INFO[code].symbol}  ${code} · ${CURRENCY_INFO[code].name}`,
        }))}
        onChange={onChange}
      />
      <Caption>{locked ? 'Locked after your first payment.' : 'You can change this until you add your first payment.'}</Caption>
    </View>
  );
}

function DataPage({ onOpenHistory }: { onOpenHistory: () => void }) {
  const { snap, settings, updateSettings, refresh } = useStore();
  const toast = useToast();
  const { ask, dialog } = useConfirm();
  const [csvText, setCsvText] = useState<string | null>(null);

  const exportCsv = async () => {
    if (snap.transactions.length === 0) {
      toast.show('Nothing to export. Add a payment first.');
      return;
    }
    try {
      const t = stamp();
      const name = await saveTextFile(`munim-transactions-${t}.csv`, 'text/csv', buildCsv(snap));
      if (!name) return;
      const hasFriends = snap.splits.length + snap.repayments.length + snap.friendPayments.length > 0;
      if (hasFriends) await saveTextFile(`munim-friend-activity-${t}.csv`, 'text/csv', buildFriendActivityCsv(snap));
      toast.show(hasFriends ? 'Saved payments and friend activity CSV files.' : `Saved ${name}.`);
    } catch {
      toast.show('Export failed. Could not write the file.', 'error');
    }
  };

  const exportBackup = async () => {
    try {
      const name = await saveTextFile(`munim-backup-${stamp()}.json`, 'application/json', await buildBackupJson());
      if (name) toast.show(`Backup saved as ${name}.`);
    } catch {
      toast.show('Backup failed. Could not write the file.', 'error');
    }
  };

  const changeFolder = async () => {
    const dir = await chooseFolder();
    if (dir) {
      await updateSettings({ backupDir: dir.uri });
      toast.show('Save folder updated.');
    }
  };

  const importBackup = async () => {
    try {
      const picked = await pickTextFile();
      if (!picked) return;
      if ('error' in picked) {
        toast.show(picked.error, 'error');
        return;
      }
      const backup = await parseBackup(picked.text);
      const cur = await currentCounts();
      const label: Record<string, string> = {
        accounts: 'accounts', categories: 'categories', friends: 'friends', transactions: 'transactions', splits: 'splits',
        repayments: 'repayments', friend_payments: 'friend payments', budgets: 'budgets', budget_categories: 'budget categories',
        planned_items: 'planned items', planned_splits: 'planned splits', tags: 'tags', transaction_tags: 'tag links', holdings: 'holdings',
      };
      const names = Object.keys(label).filter((k) => (backup.counts[k] ?? 0) > 0 || (cur[k] ?? 0) > 0);
      const list = (counts: Record<string, number>) => names.map((k) => `${counts[k] ?? 0} ${label[k]}`).join(', ');
      ask({
        title: 'Replaces all current data',
        body:
          `Backup from ${longDate(toIsoDate(new Date(backup.createdAt)))}, Munim ${backup.appVersion}, schema ${backup.schemaVersion}.\n\n` +
          `Backup: ${list(backup.counts)}\n\nCurrent: ${list(cur)}\n\nA safety copy of your current data is saved first. Undo history is not restored.`,
        confirmLabel: 'Replace all data',
        destructive: true,
        onConfirm: async () => {
          try {
            await restoreBackup(backup, (json) => savePrivateFile(`munim-before-restore-${stamp()}.json`, json));
            await refresh();
            toast.show('Backup restored.');
          } catch (e) {
            toast.show(e instanceof Error ? e.message : 'Restore failed. Nothing was changed.', 'error');
          }
        },
      });
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not read this backup.', 'error');
    }
  };

  const importCsv = async () => {
    const picked = await pickTextFile();
    if (!picked) return;
    if ('error' in picked) toast.show(picked.error, 'error');
    else setCsvText(picked.text);
  };

  const replayIntro = () => {
    ask({
      title: 'Replay the intro?',
      body: 'Your data stays on this device.',
      confirmLabel: 'Replay',
      onConfirm: () => updateSettings({ onboarded: false }),
    });
  };

  return (
    <View style={styles.page}>
      {dialog}
      {csvText !== null ? <ImportCsvScreen text={csvText} onClose={() => setCsvText(null)} /> : null}
      <Button label="Export CSV" variant="secondary" wide icon="download" onPress={exportCsv} />
      <Button label="Import CSV" variant="secondary" wide icon="upload" onPress={importCsv} />
      <Button label="Export backup" variant="secondary" wide icon="download" onPress={exportBackup} />
      <Button label="Import backup" variant="secondary" wide icon="upload" onPress={importBackup} />
      <Button label={settings.backupDir ? 'Change save folder' : 'Choose save folder'} variant="ghost" wide icon="folder" onPress={changeFolder} />
      <Button label="Edit details" variant="secondary" wide icon="clock" onPress={onOpenHistory} />
      <Button label="Replay intro" variant="ghost" wide onPress={replayIntro} />
      <Caption>CSV and backup files are saved to the folder you pick. Nothing is uploaded.</Caption>
    </View>
  );
}

// Undo and redo for data changes. Each step asks first, because it rewrites what the app shows.
function HistoryPage() {
  const c = useColors();
  const { refresh } = useStore();
  const { ask, dialog } = useConfirm();
  const [entries, setEntries] = useState<{ undo: HistoryEntry[]; redo: HistoryEntry[] }>({ undo: [], redo: [] });

  const load = useCallback(async () => setEntries(await listHistory()), []);
  useEffect(() => {
    load();
  }, [load]);

  const step = (kind: 'undo' | 'redo') => {
    const target = kind === 'undo' ? entries.undo[0] : entries.redo[0];
    if (!target) return;
    ask({
      title: kind === 'undo' ? `Undo "${target.label}"?` : `Redo "${target.label}"?`,
      body: 'Balances, net worth, splits and people will update to match. Settings are not affected.',
      confirmLabel: kind === 'undo' ? 'Undo' : 'Redo',
      onConfirm: async () => {
        if (kind === 'undo') await undoLast();
        else await redoLast();
        await refresh();
        await load();
      },
    });
  };

  const when = (iso: string) => {
    const d = new Date(iso);
    return `${longDate(toIsoDate(d))} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  return (
    <View>
      {dialog}
      <View style={styles.page}>
        <Caption>Undo brings back the last change to accounts, payments, splits and people. Settings are not included.</Caption>
        <View style={{ flexDirection: 'row', gap: space.s1 }}>
          <View style={{ flex: 1 }}>
            <Button label="Undo" variant="secondary" wide icon="corner-up-left" disabled={!entries.undo.length} onPress={() => step('undo')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Redo" variant="secondary" wide icon="corner-up-right" disabled={!entries.redo.length} onPress={() => step('redo')} />
          </View>
        </View>
      </View>

      <SectionLabel style={{ marginTop: space.s4 }}>Recent changes</SectionLabel>
      {entries.undo.length === 0 ? (
        <View style={styles.page}>
          <Caption>Nothing to undo yet.</Caption>
        </View>
      ) : null}
      {entries.undo.map((e, i) => (
        <ListRow key={e.id} first={i === 0} title={e.label} caption={when(e.createdAt)} />
      ))}

      {entries.redo.length > 0 ? (
        <View>
          <SectionLabel style={{ marginTop: space.s4 }}>Undone</SectionLabel>
          {entries.redo.map((e, i) => (
            <ListRow key={e.id} first={i === 0} title={e.label} caption={when(e.createdAt)} />
          ))}
        </View>
      ) : null}
      <View style={{ height: 1, backgroundColor: c.divider }} />
    </View>
  );
}

const styles = StyleSheet.create({
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    paddingVertical: space.s2,
    paddingHorizontal: space.s2,
    borderRadius: radius.md,
  },
  page: {
    paddingHorizontal: space.screen,
    paddingTop: space.s2,
    gap: space.s2,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    marginHorizontal: space.screen,
    marginTop: space.s2,
    padding: space.s2,
    borderRadius: radius.lg,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewWrap: {
    alignItems: 'center',
    paddingVertical: space.s2,
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s1,
  },
  emojiCell: {
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
