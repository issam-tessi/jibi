import { router, useLocalSearchParams } from 'expo-router';

import { EntryForm } from '@/components/entry-form';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { today } from '@/lib/dates';
import { useFinance, type EntryType } from '@/providers/finance-provider';
import { usePlan } from '@/providers/plan-provider';

const TYPES: EntryType[] = ['income', 'expense', 'transfer'];

/** New entry. `?bill=<id>` finalizes a planned payment: the form starts with its amount, category, pot and description. */
export default function NewEntryScreen() {
  const params = useLocalSearchParams<{ type?: EntryType; category?: string; date?: string; bill?: string }>();
  const { saveEntry } = useFinance();
  const { plan } = usePlan();
  const due = params.bill ? plan?.bills.find((b) => b.bill.id === params.bill) : undefined;
  const type = due ? 'expense' : params.type && TYPES.includes(params.type) ? params.type : 'expense';
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) && params.date <= today() ? params.date : today();

  return (
    <Sheet title={due ? `Finalize ${due.bill.name}` : 'New entry'}>
      <EntryForm
        key={due?.bill.id ?? 'plain'}
        initial={{
          type,
          minor: due ? Math.max(0, due.bill.amount_cents - due.paid) : 0,
          categoryId: due ? due.bill.category_id : (params.category ?? null),
          pot: due ? due.bill.pot : type === 'expense' ? 'cash' : 'card',
          toPot: 'savings',
          note: due ? due.bill.name : '',
          date,
        }}
        lockType={!!due}
        submitLabel={due ? 'Finalize · take it out' : 'Save'}
        onSubmit={async (draft) => {
          const err = await saveEntry({ ...draft, billId: due?.bill.id ?? null });
          if (!err) router.back();
          return err;
        }}
        footer={
          due ? (
            <ThemedText type="small" themeColor="textSecondary">
              The money leaves your card or cash now. Pick a category, or leave it on Sort later and sort it afterwards.
            </ThemedText>
          ) : undefined
        }
      />
    </Sheet>
  );
}
