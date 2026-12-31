import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Caption, Dropdown, Overlay, SectionLabel } from '../components/ui';
import { Text } from '../components/Text';
import { useToast } from '../components/Toast';
import { importTransactions, loadExistingForImport } from '../data/repository';
import {
  existingKeyCounts,
  parseCsv,
  parseTransactionsCsv,
  resolveRows,
  splitDuplicates,
  unknownNames,
  type ExistingTx,
  type Mapping,
} from '../domain/csvImport';
import { useStore } from '../state/store';
import { useColors } from '../theme/useColors';
import { space, type } from '../theme/tokens';

type Choice = string; // 'skip' | 'none' | 'drop' | 'create' | 'id:<id>'

const toMapping = (choices: Record<string, Choice>): Mapping => {
  const out: Mapping = {};
  for (const [name, c] of Object.entries(choices)) {
    out[name] = c.startsWith('id:') ? { id: c.slice(3) } : c === 'create' ? { create: true } : (c as 'none' | 'drop' | 'skip');
  }
  return out;
};

// Preview of a CSV import. Unknown accounts, categories and tags are mapped here; nothing is created unless chosen.
export function ImportCsvScreen({ text, onClose }: { text: string; onClose: () => void }) {
  const c = useColors();
  const toast = useToast();
  const { snap, settings, refresh } = useStore();
  const [existing, setExisting] = useState<ExistingTx[] | null>(null);
  const [accountChoice, setAccountChoice] = useState<Record<string, Choice>>({});
  const [categoryChoice, setCategoryChoice] = useState<Record<string, Choice>>({});
  const [tagChoice, setTagChoice] = useState<Record<string, Choice>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadExistingForImport().then(setExisting, () => setExisting([]));
  }, []);

  const parsed = useMemo(() => parseTransactionsCsv(parseCsv(text), settings.currency), [text, settings.currency]);
  const split = useMemo(
    () => (existing ? splitDuplicates(parsed.rows, existingKeyCounts(existing)) : null),
    [parsed.rows, existing],
  );
  const fresh = split?.fresh ?? [];
  const unknownAccounts = unknownNames(fresh.flatMap((r) => [r.account, r.toAccount]), snap.accounts);
  const unknownCategories = unknownNames(fresh.map((r) => r.category), snap.categories);
  const unknownTags = unknownNames(fresh.flatMap((r) => r.tags), snap.tags);

  const resolved = useMemo(
    () =>
      resolveRows(fresh, snap, {
        accounts: toMapping(accountChoice),
        categories: toMapping(categoryChoice),
        tags: toMapping(tagChoice),
      }),
    [fresh, snap, accountChoice, categoryChoice, tagChoice],
  );

  const run = async () => {
    setBusy(true);
    try {
      const n = await importTransactions(resolved.ready, settings.currency);
      await refresh();
      toast.show(`Imported ${n} transactions.`);
      onClose();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Import failed. Nothing was changed.', 'error');
      setBusy(false);
    }
  };

  const pick = (
    label: string,
    names: string[],
    choice: Record<string, Choice>,
    set: (v: Record<string, Choice>) => void,
    items: { id: string; name: string }[],
    fallback: { value: Choice; label: string }[],
  ) =>
    names.map((name) => (
      <Dropdown<string>
        key={`${label}:${name}`}
        label={`${label}: "${name}"`}
        value={choice[name] ?? fallback[0].value}
        options={[...fallback, ...items.map((i) => ({ value: `id:${i.id}`, label: i.name }))]}
        onChange={(v) => set({ ...choice, [name]: v })}
      />
    ));

  return (
    <Overlay
      title="Import CSV"
      onClose={onClose}
      footer={
        <View style={{ padding: space.s2 }}>
          <Button
            label={resolved.ready.length ? `Import ${resolved.ready.length} transactions` : 'Nothing to import'}
            wide
            disabled={busy || !existing || parsed.fatal !== null || resolved.ready.length === 0}
            onPress={run}
          />
        </View>
      }
    >
      <ScrollView contentContainerStyle={{ padding: space.screen, gap: space.s2, paddingBottom: space.s6 }}>
        {parsed.fatal ? (
          <Text style={[type.body, { color: c.negative }]}>{parsed.fatal}</Text>
        ) : (
          <>
            <Text style={[type.body, { color: c.text }]}>
              {fresh.length} new, {split?.duplicates.length ?? 0} duplicates skipped, {parsed.errors.length} rejected.
              Imported payments have no friend splits.
            </Text>
            {resolved.skipped.length > 0 ? <Caption>{resolved.skipped.length} rows will be skipped until their account is mapped.</Caption> : null}
            {unknownAccounts.length > 0 ? <SectionLabel style={{ paddingHorizontal: 0 }}>Unknown accounts</SectionLabel> : null}
            {pick('Account', unknownAccounts, accountChoice, setAccountChoice, snap.accounts, [{ value: 'skip', label: 'Skip these rows' }])}
            {unknownCategories.length > 0 ? <SectionLabel style={{ paddingHorizontal: 0 }}>Unknown categories</SectionLabel> : null}
            {pick('Category', unknownCategories, categoryChoice, setCategoryChoice, snap.categories, [{ value: 'none', label: 'No category' }])}
            {unknownTags.length > 0 ? <SectionLabel style={{ paddingHorizontal: 0 }}>Unknown tags</SectionLabel> : null}
            {pick('Tag', unknownTags, tagChoice, setTagChoice, snap.tags, [
              { value: 'drop', label: 'Leave this tag out' },
              { value: 'create', label: 'Create it as a new tag' },
            ])}
            {parsed.errors.length > 0 ? <SectionLabel style={{ paddingHorizontal: 0 }}>Rejected rows</SectionLabel> : null}
            {parsed.errors.slice(0, 20).map((e) => (
              <Caption key={e.line}>{`Line ${e.line}: ${e.message}`}</Caption>
            ))}
            {parsed.errors.length > 20 ? <Caption>{`and ${parsed.errors.length - 20} more.`}</Caption> : null}
          </>
        )}
      </ScrollView>
    </Overlay>
  );
}
