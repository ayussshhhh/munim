import React, { useCallback, useEffect, useState } from 'react';
import { useConfirm } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { listHistory, redoLast, undoLast, type HistoryEntry } from '../data/history';
import { longDate } from '../domain/dates';
import { toIsoDate } from '../domain/ledger';
import { Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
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
import { createCategory, deleteCategory, setAccountsCurrency, updateCategory } from '../data/repository';
import { buildCsv } from '../data/exportCsv';
import { accountBalances } from '../domain/ledger';
import { initialsOf } from '../domain/lookup';
import { CURRENCY_CODES, CURRENCY_INFO } from '../domain/money';
import type { Category, CategoryKind, CurrencyCode } from '../domain/types';
import { IconPicker } from '../components/IconPicker';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { radius, space, type ThemeName, type } from '../theme/tokens';

type Section = 'main' | 'profile' | 'preferences' | 'accounts' | 'categories' | 'data' | 'history';
// Which category is open in the categories page: an id, 'new' for a new one, or null for the list.
type CategoryEdit = string | 'new' | null;

const EMOJIS = ['🙂', '😎', '🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🌵', '🚀', '🎯', '💼', '🏠', '🌟', '🍀', '🎨', '📚', '☕', '🍕', '⚡', '🌊', '🔥', '🌈', '🪴'];

const TITLES: Record<Section, string> = {
  main: 'Settings',
  profile: 'Profile',
  preferences: 'Preferences',
  accounts: 'Accounts',
  categories: 'Categories',
  data: 'Data',
  history: 'Edit details',
};

// Settings is a short list of categories. Each opens its own page, so the top level stays calm.
export function SettingsScreen({
  onClose,
  onAddAccount,
  onEditAccount,
}: {
  onClose: () => void;
  onAddAccount: () => void;
  onEditAccount: (id: string) => void;
}) {
  const c = useColors();
  const toast = useToast();
  const { snap, settings, updateSettings } = useStore();
  const [section, setSection] = useState<Section>('main');
  const [catEdit, setCatEdit] = useState<CategoryEdit>(null);
  const balances = accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments);
  // Back closes an open category first, then steps back to the Settings list.
  const back = () => {
    if (section === 'categories' && catEdit !== null) return setCatEdit(null);
    if (section === 'main') return onClose();
    setSection('main');
  };

  return (
    <Overlay title={TITLES[section]} onClose={back} instantBack={section !== 'main'}>
      <ScrollView contentContainerStyle={{ paddingBottom: space.s6 }}>
        {section === 'main' ? (
          <MainList onOpen={setSection} name={settings.name} avatar={settings.avatar} />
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
            <Segmented<ThemeName>
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
                { value: 'black', label: 'Black' },
              ]}
              value={settings.theme}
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

        {section === 'data' ? <DataPage onOpenHistory={() => setSection('history')} /> : null}
        {section === 'history' ? <HistoryPage /> : null}
      </ScrollView>
    </Overlay>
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

function MainList({
  onOpen,
  name,
  avatar,
}: {
  onOpen: (s: Section) => void;
  name: string;
  avatar: string;
}) {
  const c = useColors();
  const { settings } = useStore();
  const rows: { key: Section; icon: IconName; title: string; caption: string }[] = [
    {
      key: 'preferences',
      icon: 'sliders',
      title: 'Preferences',
      caption: `${settings.theme === 'black' ? 'Black' : settings.theme === 'light' ? 'Light' : 'Dark'} · ${settings.currency}`,
    },
    { key: 'accounts', icon: 'credit-card', title: 'Accounts', caption: 'Wallets and current balances' },
    { key: 'categories', icon: 'grid', title: 'Categories', caption: 'Names, types and icons' },
    { key: 'data', icon: 'database', title: 'Data', caption: 'Export and intro' },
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
            onPress={() => onOpen(r.key)}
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
  const { snap, settings, updateSettings } = useStore();
  const toast = useToast();
  const { ask, dialog } = useConfirm();

  const exportCsv = async () => {
    if (snap.transactions.length === 0) {
      toast.show('Nothing to export. Add a payment first.');
      return;
    }
    try {
      await Share.share({ message: buildCsv(snap), title: 'Munim export' });
    } catch {
      toast.show('Export failed. Could not open the share sheet.', 'error');
    }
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
      <Button label="Export CSV" variant="secondary" wide icon="download" onPress={exportCsv} />
      <Button label="Edit details" variant="secondary" wide icon="clock" onPress={onOpenHistory} />
      <Button label="Replay intro" variant="ghost" wide onPress={replayIntro} />
      <Caption>Export shares every payment as text. Nothing is uploaded.</Caption>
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
