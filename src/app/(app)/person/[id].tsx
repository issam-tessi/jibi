import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { CategoryPicker } from '@/components/category-picker';
import { DateStepper } from '@/components/entry-form';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Input, Segmented } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { allBrands, brandById } from '@/lib/cigarettes';
import { confirmAction } from '@/lib/confirm';
import { formatDay, today } from '@/lib/dates';
import { amountPlaceholder, formatMoney, parseAmount, toAmountInput } from '@/lib/money';
import { PEOPLE_EMOJIS, standing } from '@/lib/people';
import { potIcon, potLabel } from '@/lib/pots';
import { useCigarettes } from '@/providers/cigarette-provider';
import { displayCategory, useFinance, type Pot } from '@/providers/finance-provider';
import { usePeople, type Person, type PersonItem } from '@/providers/people-provider';
import { useMoneyFormat } from '@/providers/privacy-provider';

type Kind = 'money' | 'cigarettes';
type Direction = 'gave' | 'got';
type Where = Pot | 'none';
type Preset = { kind: Kind; direction: Direction; amount: number; n: number };

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { people, items, loading } = usePeople();
  const person = people.find((p) => p.id === id);
  // Settle-up buttons refill the form; bumping the key resets it with those values.
  const [preset, setPreset] = useState<Preset & { key: number }>({ kind: 'money', direction: 'gave', amount: 0, n: 0, key: 0 });

  if (!person)
    return (
      <Sheet title="Person">
        {!loading && <ThemedText themeColor="textSecondary">This person no longer exists.</ThemedText>}
      </Sheet>
    );

  const theirs = items.filter((i) => i.person_id === person.id);
  return (
    <Sheet title={person.name} closeLabel="Done">
      <Header person={person} onSettle={(p) => setPreset((x) => ({ ...p, key: x.key + 1 }))} />
      <RecordForm key={preset.key} person={person} preset={preset} />
      <History items={theirs} />
      <EditPerson person={person} />
    </Sheet>
  );
}

// ---- Where you stand ------------------------------------------------------------------------------

function Header({ person, onSettle }: { person: Person; onSettle: (p: Preset) => void }) {
  const theme = useTheme();
  const { balances } = useFinance();
  const fmt = useMoneyFormat(balances.currency);
  const color = (v: number) => (v > 0 ? theme.income : v < 0 ? theme.expense : theme.textSecondary);
  const settle: { label: string; preset: Preset }[] = [];
  if (person.money > 0) settle.push({ label: `💵 They paid me back`, preset: { kind: 'money', direction: 'got', amount: person.money, n: 0 } });
  if (person.money < 0) settle.push({ label: `💵 I paid them back`, preset: { kind: 'money', direction: 'gave', amount: -person.money, n: 0 } });
  if (person.cigarettes > 0)
    settle.push({ label: `🚬 They gave them back`, preset: { kind: 'cigarettes', direction: 'got', amount: 0, n: person.cigarettes } });
  if (person.cigarettes < 0)
    settle.push({ label: `🚬 I gave them back`, preset: { kind: 'cigarettes', direction: 'gave', amount: 0, n: -person.cigarettes } });

  return (
    <View style={styles.header}>
      <ThemedText style={styles.bigEmoji}>{person.emoji}</ThemedText>
      <View style={styles.standing}>
        {standing(person, fmt).map((l) => (
          <ThemedText
            key={l}
            type="title3"
            style={{ color: l.includes('owes you') ? theme.income : l.includes('you owe') ? theme.expense : color(0) }}>
            {l.charAt(0).toUpperCase() + l.slice(1)}
          </ThemedText>
        ))}
      </View>
      {settle.length > 0 && (
        <View style={styles.chips}>
          {settle.map((s) => (
            <Chip key={s.label} label={s.label} selected={false} onPress={() => onSettle(s.preset)} />
          ))}
        </View>
      )}
    </View>
  );
}

// ---- Log something --------------------------------------------------------------------------------

function RecordForm({ person, preset }: { person: Person; preset: Preset }) {
  const theme = useTheme();
  const { balances, categories } = useFinance();
  const { stock } = useCigarettes();
  const { record } = usePeople();
  const currency = balances.currency;

  const [direction, setDirection] = useState<Direction>(preset.direction);
  const [kind, setKind] = useState<Kind>(preset.kind);
  const [amount, setAmount] = useState(preset.amount ? toAmountInput(preset.amount, currency) : '');
  const [where, setWhere] = useState<Where>('cash');
  const [gift, setGift] = useState(false);
  const [count, setCount] = useState(preset.n || 1);
  const inStock = Object.entries(stock).filter(([, n]) => n > 0).map(([b]) => b);
  const [brand, setBrand] = useState<string | null>(inStock[0] ?? null);
  const [toStash, setToStash] = useState(true);
  // "They were paying for something and you helped them finish": what they were buying.
  const [helping, setHelping] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const minor = parseAmount(amount, currency) ?? 0;
  const left = brand ? (stock[brand] ?? 0) : 0;
  const name = person.name;
  const money = (v: number) => formatMoney(v, currency);
  const cigs = (n: number) => `${n} cigarette${n > 1 ? 's' : ''}`;
  const helpingNow = kind === 'money' && direction === 'gave' && helping;
  const category = helpingNow ? displayCategory(categories, categoryId) : null;
  const what = category ? `${category.icon} ${category.name}` : 'something';

  const title =
    kind === 'money'
      ? direction === 'gave'
        ? helpingNow
          ? `${gift ? 'Treat' : 'Help'} ${name} · ${money(minor)}${category ? ` for ${category.name}` : ''}`
          : gift
            ? `Give ${name} ${money(minor)}`
            : `Lend ${name} ${money(minor)}`
        : gift
          ? `${name} gave me ${money(minor)}`
          : `${name} lent me ${money(minor)}`
      : direction === 'gave'
        ? `Give ${name} ${cigs(count)}`
        : `${name} gave me ${cigs(count)}`;
  const explain = helpingNow
    ? gift
      ? `You paid part of ${name}’s ${what} as a gift: not owed back, counted as your spending${category ? ` in ${category.name}` : ''}.`
      : `${name} was paying for ${what} and you put in the rest. They owe it back; not counted as your spending.`
    : kind === 'money'
      ? gift
        ? direction === 'gave'
          ? 'A gift: not owed back, counted as spending.'
          : 'A gift: not owed back, counted as money added.'
        : direction === 'gave'
          ? `${name} owes you this (or it pays back what you owed). Not counted as spending.`
          : `You owe ${name} this (or it pays back what they owed). Not counted as income.`
      : gift
        ? 'A gift: not owed back.'
        : direction === 'gave'
          ? `${name} owes you ${cigs(count)} (or it pays back what you owed). They leave your stash but don’t count as smoked.`
          : `You owe ${name} ${cigs(count)} (or it pays back what they owed).`;

  async function save() {
    setMessage(null);
    if (kind === 'money' && !minor) return setMessage(`Enter an amount, e.g. ${amountPlaceholder(currency).replace('0,', '5,')}`);
    if (helpingNow && !categoryId) return setMessage(`Pick what ${name} was buying.`);
    if (kind === 'cigarettes' && direction === 'gave') {
      if (!brand) return setMessage('Pick which cigarettes you gave.');
      if (count > left) return setMessage(`You only have ${left} ${brandById(brand).name} left.`);
    }
    if (kind === 'cigarettes' && direction === 'got' && toStash && !brand) return setMessage('Pick the brand, or don’t put them in your stash.');
    setBusy(true);
    const err = await record({
      personId: person.id,
      kind,
      direction,
      amount: kind === 'money' ? minor : count,
      gift,
      pot: kind === 'money' && where !== 'none' ? where : null,
      brand: kind === 'cigarettes' ? brand : null,
      toStash: direction === 'got' && toStash,
      categoryId: helpingNow ? categoryId : null,
      note,
      date,
    });
    setBusy(false);
    if (err) return setMessage(err);
    setAmount('');
    setNote('');
    setCount(1);
    setGift(false);
    setHelping(false);
    setCategoryId(null);
    setMessage(`✓ ${title}`);
  }

  return (
    <Card style={styles.form}>
      <Segmented
        options={[
          { value: 'gave', label: `I gave ${name}` },
          { value: 'got', label: `${name} gave me` },
        ]}
        value={direction}
        onChange={(d) => {
          setDirection(d);
          setMessage(null);
          if (d === 'gave' && kind === 'cigarettes' && (!brand || !stock[brand])) setBrand(inStock[0] ?? null);
        }}
      />
      <Segmented
        options={[
          { value: 'money', label: '💵 Money' },
          { value: 'cigarettes', label: '🚬 Cigarettes' },
        ]}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setMessage(null);
        }}
      />

      {kind === 'money' ? (
        <>
          <View style={styles.amountRow}>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              placeholder={amountPlaceholder(currency)}
              placeholderTextColor={theme.textMuted}
              keyboardType="decimal-pad"
              style={[styles.amount, { color: theme.text }]}
              accessibilityLabel="Amount"
            />
            <ThemedText themeColor="textSecondary">DT</ThemedText>
          </View>
          {direction === 'gave' && (
            <>
              <View style={styles.chips}>
                <Chip label="💸 Just lending" selected={!helping} onPress={() => setHelping(false)} />
                <Chip label="🛒 Helping them pay for something" selected={helping} onPress={() => setHelping(true)} />
              </View>
              {helping && (
                <>
                  <ThemedText type="smallBold">What were they buying?</ThemedText>
                  <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} />
                </>
              )}
            </>
          )}
          <ThemedText type="smallBold">{direction === 'gave' ? 'Paid from' : 'Put in'}</ThemedText>
          <View style={styles.chips}>
            {(['cash', 'card'] as const).map((p) => (
              <Chip key={p} label={`${potIcon(p)} ${potLabel(p)}`} selected={where === p} onPress={() => setWhere(p)} />
            ))}
            <Chip
              label={direction === 'gave' ? 'Not from my pots' : 'Not into my pots'}
              selected={where === 'none'}
              onPress={() => setWhere('none')}
            />
          </View>
          {where === 'none' && (
            <ThemedText type="small" themeColor="textSecondary">
              {direction === 'gave'
                ? 'Your balances don’t change (e.g. it was already logged, or someone else’s money).'
                : `Your balances don’t change (e.g. ${name} paid something for you directly).`}
            </ThemedText>
          )}
        </>
      ) : (
        <>
          <View style={styles.countRow}>
            <ThemedText type="smallBold" style={styles.flex}>
              How many
            </ThemedText>
            <Stepper value={count} onChange={setCount} max={direction === 'gave' && brand ? Math.max(1, left) : 400} />
          </View>
          {direction === 'gave' ? (
            <>
              <ThemedText type="smallBold">From your stash</ThemedText>
              {inStock.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Your stash is empty.
                </ThemedText>
              ) : (
                <View style={styles.chips}>
                  {inStock.map((b) => (
                    <Chip key={b} label={`${brandById(b).name} · ${stock[b]}`} selected={brand === b} onPress={() => setBrand(b)} />
                  ))}
                </View>
              )}
            </>
          ) : (
            <>
              <View style={styles.chips}>
                <Chip label="📦 Put them in my stash" selected={toStash} onPress={() => setToStash(!toStash)} />
              </View>
              {toStash && (
                <View style={styles.chips}>
                  {allBrands(Object.keys(stock)).map((b) => (
                    <Chip key={b.id} label={b.name} selected={brand === b.id} onPress={() => setBrand(b.id)} />
                  ))}
                </View>
              )}
            </>
          )}
        </>
      )}

      <View style={styles.chips}>
        <Chip label="🎁 It’s a gift (not owed)" selected={gift} onPress={() => setGift(!gift)} />
      </View>
      <DateStepper value={date} onChange={setDate} />
      <Input placeholder={helpingNow ? 'What did they buy? (optional)' : 'What for? (optional)'} value={note} onChangeText={setNote} maxLength={280} />
      <ThemedText type="small" themeColor="textSecondary">
        {explain}
      </ThemedText>
      {message && (
        <ThemedText type="smallBold" style={{ color: message.startsWith('✓') ? theme.income : theme.expense }}>
          {message}
        </ThemedText>
      )}
      <Button title={busy ? 'Saving…' : title} disabled={busy} onPress={save} />
    </Card>
  );
}

function Stepper({ value, onChange, max }: { value: number; onChange: (n: number) => void; max: number }) {
  const theme = useTheme();
  const clamp = (n: number) => Math.max(1, Math.min(max, n));
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => onChange(clamp(value - 1))} hitSlop={6} style={[styles.stepBtn, { backgroundColor: theme.backgroundElement }]} accessibilityLabel="Fewer">
        <ThemedText type="headline">−</ThemedText>
      </Pressable>
      <TextInput
        value={String(value)}
        onChangeText={(t) => {
          const n = parseInt(t.replace(/\D/g, ''), 10);
          if (!Number.isNaN(n)) onChange(clamp(n));
        }}
        keyboardType="number-pad"
        selectTextOnFocus
        style={[styles.stepValue, { color: theme.text }]}
        accessibilityLabel="How many"
      />
      <Pressable onPress={() => onChange(clamp(value + 1))} hitSlop={6} style={[styles.stepBtn, { backgroundColor: theme.backgroundElement }]} accessibilityLabel="More">
        <ThemedText type="headline">＋</ThemedText>
      </Pressable>
    </View>
  );
}

// ---- What happened --------------------------------------------------------------------------------

function History({ items }: { items: PersonItem[] }) {
  const theme = useTheme();
  const { balances, categories } = useFinance();
  const { deleteItem } = usePeople();
  const fmt = useMoneyFormat(balances.currency, { spending: true });
  if (!items.length) return null;

  async function remove(item: PersonItem, label: string) {
    if (!(await confirmAction('Delete this?', `${label}\n\nAny money it moved in your pots (or cigarettes in your stash) is put back.`, 'Delete'))) return;
    await deleteItem(item);
  }

  return (
    <Card style={styles.history}>
      <ThemedText type="headline">History</ThemedText>
      {items.map((i) => {
        const gave = i.amount > 0;
        const what = i.kind === 'money' ? fmt(Math.abs(i.amount)) : `${Math.abs(i.amount)} 🚬${i.brand ? ` ${brandById(i.brand).name}` : ''}`;
        const label = `${i.gift ? '🎁 ' : ''}${gave ? 'You gave' : 'They gave you'} ${what}`;
        const cat = displayCategory(categories, i.category_id);
        const sub = [formatDay(i.occurred_on), i.paid_for && 'toward a payment', cat && `helped pay for ${cat.name}`, i.note]
          .filter(Boolean)
          .join(' · ');
        return (
          <Pressable key={i.id} onLongPress={() => remove(i, label)} onPress={() => remove(i, label)} style={styles.item} accessibilityRole="button">
            <ThemedText style={styles.itemIcon}>{cat ? cat.icon : i.kind === 'money' ? (gave ? '📤' : '📥') : '🚬'}</ThemedText>
            <View style={styles.flex}>
              <ThemedText type="smallBold" numberOfLines={1}>
                {label}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                {sub}
              </ThemedText>
            </View>
            <ThemedText type="small" style={{ color: i.gift ? theme.textSecondary : gave ? theme.income : theme.expense }}>
              {i.gift ? 'gift' : gave ? 'owes you' : 'you owe'}
            </ThemedText>
          </Pressable>
        );
      })}
      <ThemedText type="small" themeColor="textMuted">
        Tap a line to delete it.
      </ThemedText>
    </Card>
  );
}

// ---- Name, emoji, delete --------------------------------------------------------------------------

function EditPerson({ person }: { person: Person }) {
  const theme = useTheme();
  const { updatePerson, deletePerson } = usePeople();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(person.name);
  const [emoji, setEmoji] = useState(person.emoji);
  const [error, setError] = useState<string | null>(null);

  if (!open)
    return (
      <Pressable onPress={() => setOpen(true)} hitSlop={6} style={styles.center} accessibilityRole="button">
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          ✏️ Edit {person.name}
        </ThemedText>
      </Pressable>
    );

  return (
    <Card style={styles.form}>
      <Input value={name} onChangeText={setName} maxLength={40} placeholder="Name" />
      <View style={styles.chips}>
        {PEOPLE_EMOJIS.map((e) => (
          <Pressable
            key={e}
            onPress={() => setEmoji(e)}
            style={[styles.emojiBtn, { backgroundColor: emoji === e ? theme.accent + '33' : theme.backgroundElement }]}
            accessibilityRole="button"
            accessibilityState={{ selected: emoji === e }}>
            <ThemedText style={styles.emojiText}>{e}</ThemedText>
          </Pressable>
        ))}
      </View>
      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button
        title="Save"
        disabled={!name.trim()}
        onPress={async () => {
          const err = await updatePerson(person.id, name, emoji);
          if (err) return setError(err);
          setOpen(false);
        }}
      />
      <Button
        title={`Delete ${person.name}`}
        variant="danger"
        onPress={async () => {
          const ok = await confirmAction(
            `Delete ${person.name}?`,
            'Everything logged with them goes too, and money that moved in your pots because of it is put back.',
            'Delete'
          );
          if (!ok) return;
          const err = await deletePerson(person.id);
          if (err) return setError(err);
          router.back();
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two },
  bigEmoji: { fontSize: 48, lineHeight: 58 },
  standing: { alignItems: 'center', gap: Spacing.half },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  form: { gap: Spacing.three },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  amount: { fontSize: 40, fontWeight: 700, width: 180, textAlign: 'center', fontVariant: ['tabular-nums'] },
  countRow: { flexDirection: 'row', alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepBtn: { width: 40, height: 40, borderRadius: Radius.small, alignItems: 'center', justifyContent: 'center' },
  stepValue: { width: 56, fontSize: 20, fontWeight: 700, textAlign: 'center', fontVariant: ['tabular-nums'] },
  history: { gap: Spacing.two },
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.one },
  itemIcon: { fontSize: 22, lineHeight: 28 },
  center: { alignItems: 'center', paddingVertical: Spacing.two },
  emojiBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 22, lineHeight: 28 },
  flex: { flex: 1 },
});
