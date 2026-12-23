/**
 * Normalizes Indian and E.164 phone numbers consistently.
 * - "9876543210" -> "+919876543210"
 * - "09876543210" -> "+919876543210"
 * - "919876543210" -> "+919876543210"
 * - "+91 98765 43210" -> "+919876543210"
 */
export function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) {
    throw new Error('Phone number is required');
  }

  // Indian 10-digit mobile starting with 6-9
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }

  // Leading 0 + 10-digit Indian mobile
  if (/^0[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }

  // 91 + 10-digit Indian mobile without +
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }

  // +91 + 10-digit Indian mobile
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) {
    return cleaned;
  }

  // Generic E.164 fallback (+ and 10..15 digits)
  if (/^\+\d{10,15}$/.test(cleaned)) {
    return cleaned;
  }

  throw new Error('Please enter a valid 10-digit Indian mobile number (or +91XXXXXXXXXX)');
}

export function isValidPhone(raw: string): boolean {
  try {
    normalizePhone(raw);
    return true;
  } catch {
    return false;
  }
}
