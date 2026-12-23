import 'server-only';
import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 12;
const BCRYPT_PREFIX_REGEX = /^\$2[aby]\$\d{2}\$/;

/**
 * Returns true if the stored hash string is a valid bcrypt hash ($2a$, $2b$, or $2y$).
 */
export function isBcryptHash(hashStr: string | null | undefined): boolean {
  if (!hashStr || typeof hashStr !== 'string') return false;
  return BCRYPT_PREFIX_REGEX.test(hashStr);
}

/**
 * Hash a plaintext password using bcryptjs with cost factor 12.
 * Lives in a server-only module to prevent accidental inclusion in client bundles.
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/**
 * Verify a plaintext password against a stored bcrypt hash.
 * Safely returns false for non-bcrypt / legacy hashes without throwing.
 */
export async function verifyPassword(password: string, hashStr: string): Promise<boolean> {
  if (!isBcryptHash(hashStr)) {
    return false;
  }
  try {
    return await bcrypt.compare(password, hashStr);
  } catch {
    return false;
  }
}
