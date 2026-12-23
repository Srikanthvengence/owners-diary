import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'otp',
  'code',
  'token',
  'secret',
  'aadhaar',
  'aadhaarencrypted',
  'authorization',
  'cookie',
  'set-cookie',
]);

function redactValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redactValue);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v);
      }
    }
    return out;
  }
  return value;
}

export function generateRequestId(): string {
  return crypto.randomBytes(6).toString('hex');
}

export function logServerEvent(
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>,
  requestId?: string
): string {
  const reqId = requestId || generateRequestId();
  const entry = {
    ts: new Date().toISOString(),
    level,
    requestId: reqId,
    message,
    ...(meta ? { meta: redactValue(meta) } : {}),
  };

  const line = JSON.stringify(entry);
  if (level === 'ERROR') {
    console.error(line);
  } else if (level === 'WARN') {
    console.warn(line);
  } else if (process.env.NODE_ENV !== 'test') {
    console.log(line);
  }

  try {
    const logDir = path.join(process.cwd(), 'logs');
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    fs.appendFileSync(path.join(logDir, 'app.log'), line + '\n', 'utf8');
  } catch {
    // Ignore file logging errors in read-only or edge environments
  }

  return reqId;
}
