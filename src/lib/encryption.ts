import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96 bits recommended for GCM
const AUTH_TAG_LENGTH = 16;

/**
 * Derives a 32-byte Buffer from the AADHAAR_ENCRYPTION_KEY environment variable.
 */
function getEncryptionKey(): Buffer {
  const key = process.env.AADHAAR_ENCRYPTION_KEY;
  if (!key) {
    throw new Error('AADHAAR_ENCRYPTION_KEY environment variable is not configured');
  }

  // Key can be 64-char hex or 32-byte string
  if (key.length === 64 && /^[0-9a-fA-F]+$/.test(key)) {
    return Buffer.from(key, 'hex');
  }

  // Fallback: derive 32 bytes using SHA-256
  return crypto.createHash('sha256').update(key).digest();
}

/**
 * Encrypts sensitive text (e.g. 12-digit Aadhaar) using AES-256-GCM.
 * Output format: base64(iv + authTag + cipherText)
 */
export function encryptSensitive(plainText: string): string {
  if (!plainText) return '';

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Combined: IV (12) + AuthTag (16) + CipherText
  const combined = Buffer.concat([iv, authTag, encrypted]);
  return combined.toString('base64');
}

/**
 * Decrypts text encrypted with encryptSensitive.
 */
export function decryptSensitive(encryptedBase64: string): string {
  if (!encryptedBase64) return '';

  const key = getEncryptionKey();
  const buffer = Buffer.from(encryptedBase64, 'base64');

  if (buffer.length < IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error('Invalid encrypted payload length');
  }

  const iv = buffer.subarray(0, IV_LENGTH);
  const authTag = buffer.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const cipherText = buffer.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(cipherText), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Formats a 12-digit Aadhaar number with mask: "XXXX-XXXX-1234"
 */
export function maskAadhaar(last4Digits?: string | null): string {
  if (!last4Digits) return 'Not Provided';
  const last4 = last4Digits.slice(-4);
  return `XXXX-XXXX-${last4}`;
}
