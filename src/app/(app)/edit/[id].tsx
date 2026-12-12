import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';

import { CategoryPicker } from '@/components/category-picker';
import { EntryForm } from '@/components/entry-form';
import { useEntryPresentation } from '@/components/entry-row';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatDay } from '@/lib/dates';
import { confirmAction } from '@/lib/confirm';
import { db } from '@/lib/db';
import { subcategoriesOf, useFinance, type Entry, type EntryRow } from '@/providers/finance-provider';
import { useMoneyFormat } from '@/providers/privacy-provider';

export default function EditEntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { activity, unsorted, withCategories } = useFinance();
  const cached = activity.find((e) => e.id === id) ?? unsorted.find((e) => e.id === id);
  // Older entries (opened from Day/Week/Month or Insights) aren't in the recent list: load them by id.
  const [fetched, setFetched] = useState<{ id: string; row: EntryRow | null } | null>(null);

  useEffect(() => {
    if (cached || !id) return;
    let live = true;
    db.from('entries')
      .select('*')
      .eq('id', id)
      .limit(1)
      .then(({ data }) => {
        if (live) setFetched({ id, row: data?.[0] ?? null });
      });
    return () => {
      live = false;
    };
  }, [cached, id]);

  const entry = cached ?? (fetched?.id === id && fetched.row ? withCategories([fetched.row])[0] : undefined);

  if (!entry && !cached && fetched?.id !== id) return <Sheet title="Entry">{null}</Sheet>;

  if (!entry) {
    return (
      <Sheet title="Entry">
        <ThemedText themeColor="textSecondary">This entry no longer exists.</ThemedText>
      </Sheet>
    );
  }

  // Money moved with a person is edited from their page; unsorted payments open in a quick "pick a category"
  // view; everything else opens the full editor.
  if (entry.person_id) return <PersonEntry entry={entry} />;
  return entry.kind === 'expense' && !entry.category ? <QuickSort entry={entry} /> : <FullEdit entry={entry} />;
}

function QuickSort({ entry }: { entry: Entry }) {
  const { categories, balances, categorize } = useFinance();
  const present = useEntryPresentation()(entry);
  const fmt = useMoneyFormat(balances.currency, { spending: true });
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (editing) return <FullEdit entry={entry} />;

  return (
    <Sheet title="Sort payment">
      <View style={styles.summary}>
        <ThemedText style={styles.icon}>{present.icon}</ThemedText>
        <ThemedText style={styles.amount}>−{fmt(-entry.amount_cents)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {formatDay(entry.occurred_on)}
          {entry.note ? ` · ${entry.note}` : ''}
        </ThemedText>
      </View>
      <ThemedText type="smallBold">What was it for?</ThemedText>
      <CategoryPicker
        categories={categories}
        value={picked}
        onChange={async (categoryId) => {
          // A category with subcategories opens its chips first; tapping one (or "All …") sorts it.
          const hasSubs = !!categoryId && subcategoriesOf(categories, categoryId).length > 0;
          if (hasSubs && picked !== categoryId) return setPicked(categoryId);
          const err = await categorize(entry.id, categoryId);
          if (err) setError(err);
          else router.back();
        }}
      />
      {error && <ThemedText type="small">{error}</ThemedText>}
      <Button title="Edit amount, date or note" variant="secondary" onPress={() => setEditing(true)} />
    </Sheet>
  );
}

function PersonEntry({ entry }: { entry: Entry }) {
  const { balances, deleteEntry } = useFinance();
  const present = useEntryPresentation()(entry);
  const fmt = useMoneyFormat(balances.currency, { spending: true });
  async function remove() {
    if (!(await confirmAction('Delete this entry?', `It comes off ${entry.person_name ?? 'their'}’s tab and your balance is updated.`, 'Delete'))) return;
    const err = await deleteEntry(entry);
    if (err) Alert.alert('Could not delete', err);
    else router.back();
  }
  return (
    <Sheet title={present.title}>
      <View style={styles.summary}>
        <ThemedText style={styles.icon}>{present.icon}</ThemedText>
        <ThemedText style={styles.amount}>
          {entry.kind === 'income' ? '+' : '−'}
          {fmt(Math.abs(entry.amount_cents))}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          {formatDay(entry.occurred_on)} · {present.where}
          {entry.note ? `\n${entry.note}` : ''}
        </ThemedText>
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        Money moved with a person isn’t counted as spending or income.
      </ThemedText>
      <Button
        title={`Open ${entry.person_name ?? 'person'}`}
        onPress={() => router.replace({ pathname: '/person/[id]', params: { id: entry.person_id! } })}
      />
      <Button title="Delete entry" variant="danger" onPress={remove} />
    </Sheet>
  );
}

function FullEdit({ entry }: { entry: Entry }) {
  const { saveEntry, deleteEntry } = useFinance();
  const title = entry.kind === 'income' ? 'Edit money added' : entry.kind === 'expense' ? 'Edit payment' : 'Edit move';

  async function remove() {
    const confirmed =
      Platform.OS === 'web'
        ? window.confirm('Delete this entry? Your balance will be updated.')
        : await new Promise<boolean>((resolve) =>
            Alert.alert('Delete this entry?', 'Your balance will be updated.', [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
            ])
          );
    if (!confirmed) return;
    const err = await deleteEntry(entry);
    if (err) Alert.alert('Could not delete', err);
    else router.back();
  }

  return (
    <Sheet title={title}>
      <EntryForm
        lockType
        initial={{
          type: entry.kind,
          minor: Math.abs(entry.amount_cents),
          categoryId: entry.category_id,
          pot: entry.account_kind,
          toPot: entry.to_account_kind ?? 'savings',
          note: entry.note ?? '',
          date: entry.occurred_on,
        }}
        submitLabel="Save changes"
        onSubmit={async (draft) => {
          const err = await saveEntry(draft, entry);
          if (!err) router.back();
          return err;
        }}
        footer={<Button title="Delete entry" variant="danger" onPress={remove} />}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  summary: { alignItems: 'center', gap: Spacing.one, paddingVertical: Spacing.three },
  icon: { fontSize: 40, lineHeight: 48 },
  center: { textAlign: 'center' },
  amount: { fontSize: 36, lineHeight: 44, fontWeight: 700, fontVariant: ['tabular-nums'] },
});
