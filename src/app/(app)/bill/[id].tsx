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
import { today } from '@/lib/dates';
import { keyOf, monthAt, shiftMonth } from '@/lib/periods';
import { ordinal, type Bill } from '@/lib/plan';
import { useFinance } from '@/providers/finance-provider';
import { usePlan } from '@/providers/plan-provider';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Monday = 0 … Sunday = 6. */
const weekday = (y: number, m0: number, d: number) => (new Date(y, m0, d).getDay() + 6) % 7;

/** Create (`/bill/new`) or edit a planned payment. */
export default function BillScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { bills } = usePlan();
  const bill = id === 'new' ? null : bills.find((b) => b.id === id);
  if (id !== 'new' && !bill) {
    return (
      <Sheet title="Payment">
        <ThemedText themeColor="textSecondary">This payment no longer exists.</ThemedText>
      </Sheet>
    );
  }
  return <BillForm key={bill?.id ?? 'new'} bill={bill ?? null} />;
}

function BillForm({ bill }: { bill: Bill | null }) {
  const theme = useTheme();
  const { categories, balances } = useFinance();
  const { saveBill, deleteBill, starts } = usePlan();
  const currency = balances.currency;

  const now = new Date();
  const current = monthAt(starts, today());
  const thisMonth = keyOf(current);
  const nextMonth = keyOf(shiftMonth(current, 1));
  const [name, setName] = useState(bill?.name ?? '');
  const [amount, setAmount] = useState(bill ? toAmountInput(bill.amount_cents, currency) : '');
  const [dueDay, setDueDay] = useState(bill?.due_day ?? now.getDate());
  // Card or cash is picked when the payment is finalized; keep what an older payment had.
  const pot = bill?.pot ?? 'card';
  const [categoryId, setCategoryId] = useState<string | null>(bill?.category_id ?? null);
  const [showCategory, setShowCategory] = useState(!!bill?.category_id);
  const [repeat, setRepeat] = useState<BillRepeat>(bill?.repeat ?? 'monthly');
  const [onceMonth, setOnceMonth] = useState(bill?.once_month ?? thisMonth);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const minor = parseAmount(amount, currency);
    if (!name.trim()) return setError('Add a short description, e.g. Rent.');
    if (!minor) return setError(`Enter the amount, e.g. ${amountPlaceholder(currency).replace('0,', '450,')}`);
    setSaving(true);
    setError(null);
    const err = await saveBill(
      { name, amount_cents: minor, due_day: repeat === 'once' ? shownDue : dueDay, pot, category_id: categoryId, repeat, once_month: repeat === 'once' ? onceMonth : null },
      bill?.id
    );
    setSaving(false);
    if (err) return setError(err);
    router.back();
  }

  async function remove() {
    if (!bill) return;
    if (!(await confirmAction(`Remove “${bill.name}”?`, 'It won’t be planned any more. What you already paid stays.', 'Remove'))) return;
    const err = await deleteBill(bill.id);
    if (err) return setError(err);
    router.back();
  }

  const label = (key: string) => {
    const [y, m] = key.split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  };

  // The calendar shows the month it's due in (just once) or this month (every month), with real weekdays.
  const shownMonth = repeat === 'once' && (onceMonth === thisMonth || onceMonth === nextMonth) ? onceMonth : thisMonth;
  const [calY, calM] = shownMonth.split('-').map(Number);
  const monthDays = new Date(calY, calM, 0).getDate();
  const dayCount = repeat === 'once' ? monthDays : 31;
  const lead = weekday(calY, calM - 1, 1);
  const shownDue = Math.min(dueDay, dayCount);
  const dueWeekday = WEEKDAYS_LONG[weekday(calY, calM - 1, Math.min(dueDay, monthDays))];
  const dueTitle =
    repeat === 'once' ? `Due on ${dueWeekday} the ${ordinal(shownDue)}` : `Due on the ${ordinal(dueDay)} · ${dueWeekday} in ${MONTHS[calM - 1]}`;

  return (
    <Sheet title={bill ? 'Edit payment' : 'New payment'}>
      <Input placeholder="Description, e.g. Rent, Internet" value={name} onChangeText={setName} maxLength={60} autoFocus={!bill} />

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
        <ThemedText type="smallBold">{dueTitle}</ThemedText>
        <View style={styles.days}>
          {WEEKDAYS.map((w) => (
            <View key={w} style={styles.cell}>
              <ThemedText type="small" themeColor="textSecondary">
                {w}
              </ThemedText>
            </View>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <View key={`pad${i}`} style={styles.cell} />
          ))}
          {Array.from({ length: dayCount }, (_, i) => i + 1).map((d) => {
            const selected = d === shownDue;
            return (
              <View key={d} style={styles.cell}>
                <Pressable
                  onPress={() => setDueDay(d)}
                  accessibilityRole="button"
                  accessibilityLabel={`Due on the ${ordinal(d)}`}
                  accessibilityState={{ selected }}
                  style={[styles.day, { backgroundColor: selected ? theme.accent : theme.backgroundElement }]}>
                  <ThemedText type="small" style={{ color: selected ? theme.onAccent : theme.text }}>
                    {d}
                  </ThemedText>
                </Pressable>
              </View>
            );
          })}
        </View>
        {repeat === 'monthly' && dueDay > 28 && (
          <ThemedText type="small" themeColor="textSecondary">
            In shorter months it’s due on the last day.
          </ThemedText>
        )}
      </View>

      {showCategory ? (
        <View style={styles.block}>
          <ThemedText type="smallBold">Category (optional)</ThemedText>
          <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} allowLater />
        </View>
      ) : (
        <Pressable onPress={() => setShowCategory(true)} accessibilityRole="button" hitSlop={8}>
          <ThemedText type="small" style={{ color: theme.accent }}>
            ＋ Add a category (optional)
          </ThemedText>
        </Pressable>
      )}

      <ThemedText type="small" themeColor="textSecondary">
        Nothing is taken out yet: it’s set aside in your month plan. When you actually pay it, tap Finalize in the plan
        to take the money out and sort it.
      </ThemedText>

      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title={saving ? 'Saving…' : bill ? 'Save' : 'Add payment'} disabled={saving} onPress={save} />
      {bill && <Button title="Remove payment" variant="danger" onPress={remove} />}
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
  days: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
