import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { CategoryPicker } from '@/components/category-picker';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Input, Segmented } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmAction } from '@/lib/confirm';
import type { BillRepeat } from '@/lib/database.types';
import { amountPlaceholder, parseAmount, toAmountInput } from '@/lib/money';
import { monthKey, ordinal, type Bill } from '@/lib/plan';
import { useFinance } from '@/providers/finance-provider';
import { usePlan } from '@/providers/plan-provider';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Create (`/bill/new`) or edit a planned payment. */
export default function BillScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { bills } = usePlan();
  const bill = id === 'new' ? null : bills.find((b) => b.id === id);
  if (id !== 'new' && !bill) {
    return (
      <Sheet title="Bill">
        <ThemedText themeColor="textSecondary">This bill no longer exists.</ThemedText>
      </Sheet>
    );
  }
  return <BillForm key={bill?.id ?? 'new'} bill={bill ?? null} />;
}

function BillForm({ bill }: { bill: Bill | null }) {
  const theme = useTheme();
  const { categories, balances } = useFinance();
  const { saveBill, deleteBill } = usePlan();
  const currency = balances.currency;

  const now = new Date();
  const thisMonth = monthKey(now);
  const nextMonth = monthKey(new Date(now.getFullYear(), now.getMonth() + 1, 1));
  const [name, setName] = useState(bill?.name ?? '');
  const [amount, setAmount] = useState(bill ? toAmountInput(bill.amount_cents, currency) : '');
  const [dueDay, setDueDay] = useState(bill?.due_day ?? now.getDate());
  const [pot, setPot] = useState<'card' | 'cash'>(bill?.pot ?? 'card');
  const [categoryId, setCategoryId] = useState<string | null>(bill?.category_id ?? null);
  const [repeat, setRepeat] = useState<BillRepeat>(bill?.repeat ?? 'monthly');
  const [onceMonth, setOnceMonth] = useState(bill?.once_month ?? thisMonth);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const minor = parseAmount(amount, currency);
    if (!name.trim()) return setError('Give it a name, e.g. Rent.');
    if (!minor) return setError(`Enter the amount, e.g. ${amountPlaceholder(currency).replace('0,', '450,')}`);
    setSaving(true);
    setError(null);
    const err = await saveBill(
      { name, amount_cents: minor, due_day: dueDay, pot, category_id: categoryId, repeat, once_month: repeat === 'once' ? onceMonth : null },
      bill?.id
    );
    setSaving(false);
    if (err) return setError(err);
    router.back();
  }

  async function remove() {
    if (!bill) return;
    if (!(await confirmAction(`Remove “${bill.name}”?`, 'It won’t be planned any more. Payments you already made stay.', 'Remove'))) return;
    const err = await deleteBill(bill.id);
    if (err) return setError(err);
    router.back();
  }

  const label = (key: string) => {
    const [y, m] = key.split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  };

  return (
    <Sheet title={bill ? 'Edit bill' : 'New bill'}>
      <Input placeholder="What is it? e.g. Rent, Internet" value={name} onChangeText={setName} maxLength={60} autoFocus={!bill} />

      <View style={styles.amountRow}>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          placeholder={amountPlaceholder(currency)}
          placeholderTextColor={theme.textMuted}
          keyboardType="decimal-pad"
          accessibilityLabel="Amount"
          style={[styles.amount, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        />
        <ThemedText themeColor="textSecondary">DT</ThemedText>
      </View>

      <Segmented
        options={[
          { value: 'monthly', label: 'Every month' },
          { value: 'once', label: 'Just once' },
        ]}
        value={repeat}
        onChange={setRepeat}
      />
      {repeat === 'once' && (
        <Segmented
          options={[
            { value: thisMonth, label: label(thisMonth) },
            { value: nextMonth, label: label(nextMonth) },
          ]}
          value={onceMonth === thisMonth || onceMonth === nextMonth ? onceMonth : thisMonth}
          onChange={setOnceMonth}
        />
      )}

      <View style={styles.block}>
        <ThemedText type="smallBold">Due on the {ordinal(dueDay)}</ThemedText>
        <View style={styles.days}>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
            const selected = d === dueDay;
            return (
              <Pressable
                key={d}
                onPress={() => setDueDay(d)}
                accessibilityRole="button"
                accessibilityLabel={`Due on the ${ordinal(d)}`}
                accessibilityState={{ selected }}
                style={[styles.day, { backgroundColor: selected ? theme.accent : theme.backgroundElement }]}>
                <ThemedText type="small" style={{ color: selected ? theme.onAccent : theme.text }}>
                  {d}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        {dueDay > 28 && (
          <ThemedText type="small" themeColor="textSecondary">
            In shorter months it’s due on the last day.
          </ThemedText>
        )}
      </View>

      <View style={styles.block}>
        <ThemedText type="smallBold">Paid with</ThemedText>
        <Segmented
          options={[
            { value: 'card', label: '💳 Card' },
            { value: 'cash', label: '💰 Cash' },
          ]}
          value={pot}
          onChange={setPot}
        />
      </View>

      <View style={styles.block}>
        <ThemedText type="smallBold">Category</ThemedText>
        <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} allowLater />
      </View>

      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title={saving ? 'Saving…' : bill ? 'Save' : 'Add bill'} disabled={saving} onPress={save} />
      {bill && <Button title="Remove bill" variant="danger" onPress={remove} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  amount: {
    flex: 1,
    minWidth: 0,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: 700,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.medium,
    fontVariant: ['tabular-nums'],
  },
  block: { gap: Spacing.two },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
