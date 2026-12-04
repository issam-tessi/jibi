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

/** e.g. 1234500 millimes -> "1 234,500 DT"; whole amounts drop the decimals -> "1 234 DT". */
export function formatMoney(minor: number, currency = DEFAULT_CURRENCY) {
  const digits = minorDigits(currency);
  const factor = 10 ** digits;
  const whole = minor % factor === 0;
  // fr-TN groups thousands with a narrow no-break space (U+202F), which several fonts draw with zero width
  // ("1500 DT" next to "1 500 DT"). Use a regular no-break space so grouping always shows.
  return formatter(currency, whole ? 0 : digits)
    .format(minor / factor)
    .replace(/ /g, ' ');
}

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
