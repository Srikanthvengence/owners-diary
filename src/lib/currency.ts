/**
 * Currency utilities for Indian Rupees (INR)
 * All financial amounts are stored internally as integer paise (1 INR = 100 paise).
 */

/**
 * Converts integer paise to Indian Rupee formatted string with ₹ symbol.
 * Example: 12345678 -> "₹1,23,456.78" or "₹1,23,456" (if omitDecimalsIfZero and paise % 100 === 0)
 */
export function formatPaise(
  paise: number | bigint | null | undefined,
  options: {
    showSymbol?: boolean;
    omitDecimalsIfZero?: boolean;
  } = {}
): string {
  if (paise === null || paise === undefined) return '₹0';

  const amountPaise = typeof paise === 'bigint' ? Number(paise) : paise;
  const isNegative = amountPaise < 0;
  const absPaise = Math.abs(amountPaise);
  const rupees = Math.floor(absPaise / 100);
  const fraction = absPaise % 100;

  const showSymbol = options.showSymbol !== false;
  const omitDecimalsIfZero = options.omitDecimalsIfZero ?? true;

  // Format integer rupees into Indian numbering system: 12,34,567
  const rupeesStr = rupees.toString();
  let formattedRupees = '';

  if (rupeesStr.length <= 3) {
    formattedRupees = rupeesStr;
  } else {
    const lastThree = rupeesStr.substring(rupeesStr.length - 3);
    const otherDigits = rupeesStr.substring(0, rupeesStr.length - 3);
    // Group remaining digits by 2
    const groupedOthers = otherDigits.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedRupees = `${groupedOthers},${lastThree}`;
  }

  let result = '';
  if (fraction === 0 && omitDecimalsIfZero) {
    result = formattedRupees;
  } else {
    result = `${formattedRupees}.${fraction.toString().padStart(2, '0')}`;
  }

  const prefix = isNegative ? '- ' : '';
  const symbol = showSymbol ? '₹' : '';

  return `${prefix}${symbol}${result}`;
}

/**
 * Converts rupees (number or string) to integer paise using exact decimal-string parsing.
 * Rejects empty strings, negative numbers, non-numeric input, and >2 decimal places.
 * Examples: "1.1" -> 110, "19.99" -> 1999, "0.07" -> 7, "₹ 25,000" -> 2500000
 */
export function rupeesToPaise(rupees: number | string): number {
  let raw: string;
  if (typeof rupees === 'number') {
    if (!Number.isFinite(rupees) || rupees < 0) {
      throw new Error('Amount must be a valid non-negative number');
    }
    // Handle IEEE-754 float noise like 0.1 + 0.2 = 0.30000000000000004
    const rounded = Math.round(rupees * 1e6) / 1e6;
    raw = rounded.toString();
  } else {
    raw = rupees.replace(/₹/g, '').replace(/,/g, '').trim();
  }

  if (!raw) {
    throw new Error('Amount is required');
  }
  if (raw.startsWith('-')) {
    throw new Error('Amount cannot be negative');
  }

  const match = raw.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) {
    throw new Error('Amount must be a valid number');
  }

  const wholePart = match[1];
  const fracPart = match[2] ?? '';
  if (fracPart.length > 2) {
    throw new Error('Amount cannot have more than 2 decimal places');
  }

  const wholePaise = parseInt(wholePart, 10) * 100;
  const fracPaise = parseInt(fracPart.padEnd(2, '0'), 10);
  return wholePaise + fracPaise;
}

/**
 * Safe variant for live UI preview while typing; returns 0 if input is incomplete/invalid.
 */
export function safeRupeesToPaise(rupees: number | string): number {
  try {
    return rupeesToPaise(rupees);
  } catch {
    return 0;
  }
}

/**
 * Converts integer paise to rupees as float (used only for inputs or display components).
 */
export function paiseToRupees(paise: number | bigint): number {
  const num = typeof paise === 'bigint' ? Number(paise) : paise;
  return num / 100;
}
