// Money is stored as integer minor units of the account currency (amount_cents column):
// millimes for TND (1 DT = 1000), cents for EUR/USD (1 = 100). Formatting happens only at the edge.

export const DEFAULT_CURRENCY = 'TND';
const LOCALE = 'fr-TN';

// Intl.NumberFormat is expensive to build and formatMoney runs for every row on every render: cache per key.
const formatters = new Map<string, Intl.NumberFormat>();
function formatter(currency: string, fractionDigits?: number) {
  const key = `${currency}:${fractionDigits ?? ''}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(
      LOCALE,
      fractionDigits === undefined
        ? { style: 'currency', currency }
        : { style: 'currency', currency, minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }
    );
    formatters.set(key, f);
  }
  return f;
}

/** Number of decimal places the currency uses (TND -> 3, EUR -> 2). */
export function minorDigits(currency: string) {
  return formatter(currency).resolvedOptions().maximumFractionDigits ?? 2;
}

const SYMBOLS: Record<string, string> = { TND: 'DT', EUR: '€', USD: '$', GBP: '£', MAD: 'DH' };

/**
 * e.g. 1234500 millimes -> "1 234,500 DT"; whole amounts drop the decimals -> "1 234 DT".
 * Built by hand rather than with Intl: browsers disagree on French grouping (Safari can print "1,300 DT",
 * which reads as 1 dinar 300 millimes). Thousands are always split by a no-break space, decimals by a comma,
 * and the currency follows after a no-break space (ThemedText uses that to draw the decimals small).
 */
export function formatMoney(minor: number, currency = DEFAULT_CURRENCY) {
  const digits = minorDigits(currency);
  const factor = 10 ** digits;
  const abs = Math.abs(Math.round(minor));
  const units = String(Math.floor(abs / factor)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const fraction = abs % factor ? `,${String(abs % factor).padStart(digits, '0')}` : '';
  return `${minor < 0 ? '-' : ''}${units}${fraction}\u00a0${SYMBOLS[currency] ?? currency}`;
}

/** Splits "1 234,500 DT" style amounts inside a text so the decimals can be drawn smaller. */
export const MONEY_FRACTION = /(\d)(,\d+)(?=\u00a0[^\d\s])/g;

/** Parses user input like "12", "12.5", "12,750" into positive minor units. Returns null if invalid. */
export function parseAmount(input: string, currency = DEFAULT_CURRENCY): number | null {
  const digits = minorDigits(currency);
  const normalized = input.trim().replace(/\s/g, '').replace(',', '.');
  if (!new RegExp(`^\\d+(\\.\\d{1,${digits}})?$`).test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  const minor = Number(whole) * 10 ** digits + Number(fraction.padEnd(digits, '0'));
  return minor > 0 && Number.isSafeInteger(minor) ? minor : null;
}

/** Placeholder for amount inputs, e.g. "0,000" for TND. */
export function amountPlaceholder(currency = DEFAULT_CURRENCY) {
  return `0,${'0'.repeat(minorDigits(currency))}`;
}

/** Minor units back to editable text, e.g. 12500 millimes -> "12,5"; 12000 -> "12". */
export function toAmountInput(minor: number, currency = DEFAULT_CURRENCY) {
  const digits = minorDigits(currency);
  const whole = Math.floor(minor / 10 ** digits);
  const fraction = String(minor % 10 ** digits).padStart(digits, '0').replace(/0+$/, '');
  return fraction ? `${whole},${fraction}` : String(whole);
}

/** Rounds down to whole units of the currency (e.g. 51928 millimes -> 51000), for "per day" style figures. */
export function wholeUnits(minor: number, currency = DEFAULT_CURRENCY) {
  const unit = 10 ** minorDigits(currency);
  return Math.floor(minor / unit) * unit;
}
