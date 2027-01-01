import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Line, Polyline } from 'react-native-svg';

import { MonthStartAsk, MonthStartRow } from '@/components/month-start';
import { ThemedText } from '@/components/themed-text';
import { Card, SectionTitle } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addDays, formatDay, shortDay } from '@/lib/dates';
import { wholeUnits } from '@/lib/money';
import { ordinal, type BillStatus, type MonthPlan } from '@/lib/plan';
import { useFinance } from '@/providers/finance-provider';
import { usePlan } from '@/providers/plan-provider';
import { useMoneyFormat } from '@/providers/privacy-provider';

/** This month at a glance: what's free to spend, the spending pace and the bills still due. */
export function PlanView() {
  const { plan } = usePlan();
  const { balances } = useFinance();
  const fmt = useMoneyFormat(balances.currency);
  if (!plan) return null;

  return (
    <>
      <MonthStartAsk />
      <Outlook plan={plan} fmt={fmt} />
      <Pace plan={plan} fmt={fmt} />
      <Bills plan={plan} fmt={fmt} />
    </>
  );
}

type Fmt = (minor: number) => string;

/** Opens Insights on the Plan view (works whether or not Insights is already open). */
export const openPlan = () => router.navigate({ pathname: '/insights', params: { view: 'plan', at: String(Date.now()) } });

/** One-line month outlook for the Money screen; tap for the full plan. */
export function PlanSummary() {
  const theme = useTheme();
  const { plan } = usePlan();
  const { balances } = useFinance();
  const fmt = useMoneyFormat(balances.currency);
  if (!plan) return null;

  const unpaid = plan.bills.filter((b) => b.state !== 'paid');
  const late = unpaid.filter((b) => b.state === 'late').length;
  const soon = unpaid.filter((b) => b.state === 'due' && b.due <= addDays(plan.today, 3)).length;
  const short = plan.freeToSpend < 0 || plan.projectedEnd < 0;
  const billsLine = late
    ? `${late} ${late === 1 ? 'payment is' : 'payments are'} late`
    : soon
      ? `${soon} ${soon === 1 ? 'payment' : 'payments'} due in the next 3 days`
      : unpaid.length
        ? `${unpaid.length} ${unpaid.length === 1 ? 'payment' : 'payments'} still to pay · ${fmt(plan.billsDue)}`
        : plan.bills.length
          ? 'All payments made ✓'
          : 'Plan your payments';

  return (
    <Pressable
      onPress={openPlan}
      accessibilityRole="button"
      accessibilityLabel={`Free to spend this month ${fmt(plan.freeToSpend)}, ${fmt(wholeUnits(plan.perDay, balances.currency))} a day. ${billsLine}. Open plan`}
      style={({ pressed }) => [pressed && styles.pressed]}>
      <Card style={styles.summary}>
        <View style={styles.flex}>
          <ThemedText type="small" themeColor="textSecondary">
            Free to spend this month
          </ThemedText>
          <ThemedText type="headline" style={short ? { color: theme.expense } : undefined} numberOfLines={1}>
            {fmt(plan.freeToSpend)}
            {plan.freeToSpend > 0 && (
              <ThemedText type="small" themeColor="textSecondary">
                {'  '}
                {fmt(wholeUnits(plan.perDay, balances.currency))}/day
              </ThemedText>
            )}
          </ThemedText>
          <ThemedText type="small" style={{ color: late ? theme.expense : theme.textSecondary }} numberOfLines={1}>
            {billsLine}
          </ThemedText>
        </View>
        <ThemedText themeColor="textSecondary">›</ThemedText>
      </Card>
    </Pressable>
  );
}

function Outlook({ plan, fmt }: { plan: MonthPlan; fmt: Fmt }) {
  const { balances } = useFinance();
  const theme = useTheme();
  const short = plan.freeToSpend < 0;
  return (
    <Card style={styles.card}>
      <ThemedText type="small" themeColor="textSecondary">
        Free to spend until the end of the month
      </ThemedText>
      <ThemedText style={[styles.big, { color: short ? theme.expense : theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {fmt(plan.freeToSpend)}
      </ThemedText>
      <ThemedText type="smallBold" style={{ color: short ? theme.expense : theme.income }}>
        {short
          ? `Your payments need ${fmt(-plan.freeToSpend)} more than you have`
          : `${fmt(wholeUnits(plan.perDay, balances.currency))} a day for the next ${plan.daysLeft} ${plan.daysLeft === 1 ? 'day' : 'days'}`}
      </ThemedText>
      <View style={[styles.sum, { borderColor: theme.border }]}>
        <Row label="💳💰 Card + cash now" value={fmt(plan.available)} />
        <Row label="🧾 Payments still due" value={plan.billsDue ? `−${fmt(plan.billsDue)}` : fmt(0)} />
        <Row label="Free to spend" value={fmt(plan.freeToSpend)} bold />
      </View>
      <MonthStartRow />
    </Card>
  );
}

function Pace({ plan, fmt }: { plan: MonthPlan; fmt: Fmt }) {
  const { balances } = useFinance();
  const theme = useTheme();
  const over = plan.perDay > 0 && plan.dailyAverage > plan.perDay;
  const endShort = plan.projectedEnd < 0;
  const tone = endShort ? theme.expense : over ? theme.accent : theme.income;

  let advice: string;
  if (plan.spent === 0) advice = 'No everyday spending yet this month.';
  else if (endShort)
    advice = `At this pace you run out before the ${ordinal(Number(plan.last.slice(8)))}. Keep it under ${fmt(wholeUnits(plan.perDay, balances.currency))} a day to finish at 0.`;
  else if (over) advice = `You’re spending more than ${fmt(wholeUnits(plan.perDay, balances.currency))} a day, but you should still finish above 0.`;
  else advice = `You’re on track. At this pace about ${fmt(plan.projectedEnd)} is left on the ${ordinal(Number(plan.last.slice(8)))}.`;

  return (
    <>
      <SectionTitle title="Your pace" />
      <Card style={styles.card}>
        <View style={styles.tiles}>
          <Tile label="Spent so far" value={fmt(plan.spent)} />
          <Tile label="A day on average" value={fmt(wholeUnits(Math.round(plan.dailyAverage), balances.currency))} />
          <Tile label={`Left on the ${ordinal(Number(plan.last.slice(8)))}`} value={fmt(plan.projectedEnd)} color={endShort ? theme.expense : undefined} />
        </View>
        <BalanceChart plan={plan} fmt={fmt} />
        <ThemedText type="small" style={{ color: tone }}>
          {advice}
        </ThemedText>
        {plan.bigSpent > 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            {fmt(plan.bigSpent)} of it went on big one-off payments. They’re left out of the daily average.
          </ThemedText>
        )}
        <ThemedText type="small" themeColor="textMuted">
          Everyday spending only: planned payments and moves between pots aren’t counted in the pace. Money you’ll receive later isn’t
          known yet.
        </ThemedText>
      </Card>
    </>
  );
}

/** Card + cash through the month: solid so far, dashed for the projection. */
function BalanceChart({ plan, fmt }: { plan: MonthPlan; fmt: Fmt }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const height = 120;
  const values = plan.balanceByDay.map((p) => p.value);
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pad = 4;
  const x = (i: number) => pad + (i / Math.max(1, values.length - 1)) * (width - pad * 2);
  const y = (v: number) => pad + (1 - (v - min) / (max - min || 1)) * (height - pad * 2);
  const pts = (from: number, to: number) =>
    values
      .slice(from, to + 1)
      .map((v, i) => `${x(from + i)},${y(v)}`)
      .join(' ');
  const todayIdx = plan.day - 1;

  return (
    <View accessible accessibilityLabel={`Balance now ${fmt(plan.available)}, projected ${fmt(plan.projectedEnd)} at month end`}>
      <View style={styles.chartLabels}>
        <ThemedText type="small" themeColor="textMuted">
          {fmt(max)}
        </ThemedText>
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height}>
            <Line x1={x(todayIdx)} x2={x(todayIdx)} y1={0} y2={height} stroke={theme.border} strokeWidth={1} />
            {min < 0 && <Line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke={theme.expense} strokeWidth={1} strokeDasharray="2 4" />}
            <Polyline points={pts(0, todayIdx)} fill="none" stroke={theme.accent} strokeWidth={2.5} strokeLinejoin="round" />
            {todayIdx < values.length - 1 && (
              <Polyline
                points={pts(todayIdx, values.length - 1)}
                fill="none"
                stroke={theme.textSecondary}
                strokeWidth={2}
                strokeDasharray="5 5"
              />
            )}
          </Svg>
        )}
      </View>
      <View style={styles.chartLabels}>
        <ThemedText type="small" themeColor="textMuted">
          {shortDay(plan.from)}
        </ThemedText>
        <ThemedText type="small" themeColor="textMuted">
          {shortDay(plan.last)}
        </ThemedText>
        {width > 0 && (
          <ThemedText
            type="small"
            style={[styles.todayLabel, { color: theme.accent, left: Math.min(Math.max(x(todayIdx) - 20, 52), width - 92) }]}>
            today
          </ThemedText>
        )}
      </View>
    </View>
  );
}

function Bills({ plan, fmt }: { plan: MonthPlan; fmt: Fmt }) {
  const theme = useTheme();
  return (
    <>
      <SectionTitle
        title="Payments this month"
        right={
          <Pressable onPress={() => router.push('/bill/new')} accessibilityRole="button" hitSlop={8} style={styles.add}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              ＋ Add
            </ThemedText>
          </Pressable>
        }
      />
      <Card style={styles.list}>
        {plan.bills.length === 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            Add the payments you know are coming (rent, internet, phone…). They’re set aside from what’s free to spend.
          </ThemedText>
        )}
        {plan.bills.map((s) => (
          <BillRow key={`${s.bill.id}-${s.due}`} status={s} fmt={fmt} />
        ))}
      </Card>
    </>
  );
}

function BillRow({ status, fmt }: { status: BillStatus; fmt: Fmt }) {
  const theme = useTheme();
  const { bill, state, due, paid } = status;
  const color = state === 'paid' ? theme.income : state === 'late' ? theme.expense : theme.textSecondary;
  const when = state === 'paid' ? 'Paid ✓' : state === 'late' ? `Late · was due ${formatDay(due)}` : `Due ${formatDay(due)}`;
  const partly = state !== 'paid' && paid > 0 ? ` · ${fmt(paid)} paid` : '';

  return (
    <View style={styles.billRow}>
      <Pressable
        onPress={() => router.push({ pathname: '/bill/[id]', params: { id: bill.id } })}
        accessibilityRole="button"
        accessibilityLabel={`${bill.name}, ${fmt(bill.amount_cents)}, ${when}. Edit`}
        style={({ pressed }) => [styles.billInfo, pressed && styles.pressed]}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {bill.name}
          {bill.repeat === 'once' ? (
            <ThemedText type="small" themeColor="textMuted">
              {'  '}once
            </ThemedText>
          ) : null}
        </ThemedText>
        <ThemedText type="small" style={{ color }} numberOfLines={1}>
          {when}
          {partly}
        </ThemedText>
      </Pressable>
      <ThemedText type="smallBold" style={[styles.billAmount, state === 'paid' && { color: theme.textSecondary }]}>
        {fmt(bill.amount_cents)}
      </ThemedText>
      {state !== 'paid' && (
        <Pressable
          onPress={() => router.push({ pathname: '/entry', params: { bill: bill.id } })}
          accessibilityRole="button"
          accessibilityLabel={`Finalize ${bill.name}`}
          style={({ pressed }) => [styles.pay, { backgroundColor: theme.accent }, pressed && styles.pressed]}>
          <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
            Finalize
          </ThemedText>
        </Pressable>
      )}
    </View>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.row}>
      <ThemedText type={bold ? 'smallBold' : 'small'} themeColor={bold ? undefined : 'textSecondary'} style={styles.flex}>
        {label}
      </ThemedText>
      <ThemedText type={bold ? 'smallBold' : 'small'}>{value}</ThemedText>
    </View>
  );
}

function Tile({ label, value, color }: { label: string; value: string; color?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="smallBold" style={color && { color }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: Spacing.two },
  big: { fontSize: 34, lineHeight: 42, fontWeight: 700, fontVariant: ['tabular-nums'] },
  sum: { gap: Spacing.one, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two, marginTop: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  tiles: { flexDirection: 'row', gap: Spacing.two },
  tile: { flex: 1, padding: Spacing.two, borderRadius: Radius.medium, gap: 2 },
  chartLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  todayLabel: { position: 'absolute', top: 0, width: 40, textAlign: 'center' },
  summary: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pressed: { opacity: 0.6 },
  list: { gap: Spacing.two },
  add: { minHeight: 44, justifyContent: 'center' },
  billRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48 },
  billInfo: { flex: 1, gap: 2 },
  billAmount: { fontVariant: ['tabular-nums'] },
  pay: { minHeight: 44, minWidth: 72, paddingHorizontal: Spacing.three, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
