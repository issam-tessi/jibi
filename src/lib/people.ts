/**
 * Money that moved with a person (a loan, a chip-in, a repayment) changes your pots but is not spending
 * or income: these keep it out of the stats.
 */
type Moving = { kind: string; person_id?: string | null };
export const isSpending = (e: Moving) => e.kind === 'expense' && !e.person_id;
export const isIncome = (e: Moving) => e.kind === 'income' && !e.person_id;

export const PEOPLE_EMOJIS = ['🙂', '😎', '🧔', '👩', '👨', '🧑‍🦱', '👴', '👵', '👦', '👧', '🤝', '💼', '⚽', '🎮', '🏠', '❤️'];

/** "owes you 5 DT", "you owe 2 DT", "🚬 owes you 3"… or "all square". */
export function standing(p: { money: number; cigarettes: number }, fmt: (v: number) => string): string[] {
  const out: string[] = [];
  if (p.money > 0) out.push(`owes you ${fmt(p.money)}`);
  if (p.money < 0) out.push(`you owe ${fmt(-p.money)}`);
  if (p.cigarettes > 0) out.push(`🚬 owes you ${p.cigarettes}`);
  if (p.cigarettes < 0) out.push(`🚬 you owe ${-p.cigarettes}`);
  return out.length ? out : ['all square'];
}
