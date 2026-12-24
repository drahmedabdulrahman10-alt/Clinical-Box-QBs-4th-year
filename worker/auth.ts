import type { SqlDatabase } from './db.ts';
import {
  checkRateLimit,
  clearRateLimit,
  recordRateLimitFailure,
} from './store.ts';

export interface AuthEnv {
  ADMIN_PASSCODE_HASH?: string;
  ADMIN_API_TOKEN?: string;
  ADMIN_SESSION_SECRET?: string;
}

export const ADMIN_SESSION_COOKIE_NAME = 'cb_admin_session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours

const LOGIN_RATE_LIMIT = {
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  lockoutMs: 15 * 60 * 1000,
};

const API_RATE_LIMIT = {
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  lockoutMs: 15 * 60 * 1000,
};

const encoder = new TextEncoder();

export function normalizePasscodeInput(raw: string): string {
  return String(raw ?? '')
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64: string): Uint8Array | null {
  try {
    const padded = b64.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64.length / 4) * 4, '=');
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function constantTimeEqualString(a: string, b: string): boolean {
  const ba = encoder.encode(a);
  const bb = encoder.encode(b);
  const maxLen = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ba[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

async function sha256Bytes(text: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return new Uint8Array(digest);
}

async function pbkdf2Sha256(
  password: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBuf = new Uint8Array(salt);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

/**
 * Produces a salted PBKDF2-SHA256 hash string suitable for ADMIN_PASSCODE_HASH:
 * `pbkdf2$<iterations>$<saltHex>$<hashHex>`
 */
export async function hashPasscode(
  passcode: string,
  saltHex?: string,
  iterations: number = 100000
): Promise<string> {
  const normalized = normalizePasscodeInput(passcode);
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  if (!salt) throw new Error('Invalid salt hex');
  const derived = await pbkdf2Sha256(normalized, salt, iterations);
  return `pbkdf2$${iterations}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

/**
 * Verifies a user passcode against a stored server hash.
 * Supports:
 *  - `pbkdf2$<iterations>$<saltHex>$<hashHex>` (recommended)
 *  - `sha256$<hashHex>`
 *  - raw 64-char SHA-256 hex digest
 * Checks normalized input (and uppercase variant for passcodes like CB2026).
 */
export async function verifyPasscodeHash(input: string, storedHash: string): Promise<boolean> {
  const cleanInput = normalizePasscodeInput(input);
  const cleanHash = (storedHash || '').trim();
  if (!cleanInput || !cleanHash) return false;

  const candidates =
    cleanInput.toUpperCase() !== cleanInput
      ? [cleanInput, cleanInput.toUpperCase()]
      : [cleanInput];

  if (cleanHash.startsWith('pbkdf2$')) {
    const parts = cleanHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number.parseInt(parts[1], 10);
    const salt = hexToBytes(parts[2]);
    const expected = hexToBytes(parts[3]);
    if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 500000 || !salt || !expected) {
      return false;
    }
    let matched = false;
    for (const candidate of candidates) {
      const derived = await pbkdf2Sha256(candidate, salt, iterations);
      if (constantTimeEqualBytes(derived, expected)) matched = true;
    }
    return matched;
  }

  let shaHex = cleanHash;
  if (cleanHash.toLowerCase().startsWith('sha256$')) {
    shaHex = cleanHash.slice('sha256$'.length);
  }
  const expectedSha = hexToBytes(shaHex);
  if (!expectedSha || expectedSha.length !== 32) return false;

  let matched = false;
  for (const candidate of candidates) {
    const digest = await sha256Bytes(candidate);
    if (constantTimeEqualBytes(digest, expectedSha)) matched = true;
  }
  return matched;
}

// ============================================================
// Stateless HMAC-SHA256 Admin Session Cookie
// ============================================================

async function getSessionSigningKey(env: AuthEnv): Promise<CryptoKey | null> {
  const rawSecret =
    (env.ADMIN_SESSION_SECRET || '').trim() ||
    ((env.ADMIN_PASSCODE_HASH || '').trim() || (env.ADMIN_API_TOKEN || '').trim()
      ? `cb-derived:${env.ADMIN_PASSCODE_HASH || ''}:${env.ADMIN_API_TOKEN || ''}`
      : '');
  if (!rawSecret) return null;

  const keyBytes = await sha256Bytes(rawSecret);
  return crypto.subtle.importKey(
    'raw',
    new Uint8Array(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function createSessionToken(
  env: AuthEnv,
  now: number = Date.now()
): Promise<string | null> {
  const key = await getSessionSigningKey(env);
  if (!key) return null;
  const payload = {
    role: 'admin',
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const payloadB64 = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64)));
  return `${payloadB64}.${bytesToBase64Url(sig)}`;
}

export async function verifySessionToken(
  token: string,
  env: AuthEnv,
  now: number = Date.now()
): Promise<boolean> {
  const key = await getSessionSigningKey(env);
  if (!key) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  const sigBytes = base64UrlToBytes(sigB64);
  if (!sigBytes) return false;

  const validSig = await crypto.subtle.verify(
    'HMAC',
    key,
    new Uint8Array(sigBytes),
    encoder.encode(payloadB64)
  );
  if (!validSig) return false;

  const payloadBytes = base64UrlToBytes(payloadB64);
  if (!payloadBytes) return false;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      role?: string;
      exp?: number;
    };
    if (parsed.role !== 'admin') return false;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Math.floor(now / 1000)) return false;
    return true;
  } catch {
    return false;
  }
}

export function getCookieValue(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie');
  if (!header) return null;
  const cookies = header.split(';');
  for (const part of cookies) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const k = part.slice(0, eqIdx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

export function buildSessionCookieHeader(token: string, request: Request): string {
  const isHttps = (() => {
    try {
      return new URL(request.url).protocol === 'https:';
    } catch {
      return false;
    }
  })();
  return [
    `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    ...(isHttps ? ['Secure'] : []),
  ].join('; ');
}

export function buildClearSessionCookieHeader(request: Request): string {
  const isHttps = (() => {
    try {
      return new URL(request.url).protocol === 'https:';
    } catch {
      return false;
    }
  })();
  return [
    `${ADMIN_SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0',
    ...(isHttps ? ['Secure'] : []),
  ].join('; ');
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const fwd = request.headers.get('X-Forwarded-For');
  if (fwd && fwd.trim()) return fwd.split(',')[0].trim();
  return 'local';
}

// ============================================================
// Request Authentication & Login Rate Limiting
// ============================================================

export type AuthCheckResult =
  | { ok: true; actor: 'api_token' | 'admin_session' }
  | { ok: false; status: 401 | 429 | 503; error: string; retryAfterSeconds?: number };

export async function authenticateAdminRequest(
  request: Request,
  env: AuthEnv,
  db: SqlDatabase,
  now: number = Date.now()
): Promise<AuthCheckResult> {
  const ip = getClientIp(request);
  const authHeader = request.headers.get('Authorization');

  // If an Authorization header is supplied, strictly validate it as a Bearer token (no cookie fallback).
  if (authHeader !== null) {
    const bucketKey = `api:${ip}`;
    const rate = await checkRateLimit(db, bucketKey, now);
    if (!rate.allowed) {
      return {
        ok: false,
        status: 429,
        error: `Too many failed authentication attempts. Try again in ${rate.retryAfterSeconds}s.`,
        retryAfterSeconds: rate.retryAfterSeconds,
      };
    }

    const expectedToken = (env.ADMIN_API_TOKEN || '').trim();
    if (!expectedToken) {
      return {
        ok: false,
        status: 503,
        error: 'ADMIN_API_TOKEN is not configured on the server.',
      };
    }

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const provided = match ? match[1].trim() : '';
    if (!provided || !constantTimeEqualString(provided, expectedToken)) {
      const failStatus = await recordRateLimitFailure(db, bucketKey, API_RATE_LIMIT, now);
      if (!failStatus.allowed) {
        return {
          ok: false,
          status: 429,
          error: `Too many failed authentication attempts. Try again in ${failStatus.retryAfterSeconds}s.`,
          retryAfterSeconds: failStatus.retryAfterSeconds,
        };
      }
      return { ok: false, status: 401, error: 'Invalid Bearer token.' };
    }

    await clearRateLimit(db, bucketKey);
    return { ok: true, actor: 'api_token' };
  }

  // Otherwise check the HttpOnly HMAC-signed admin session cookie
  const sessionCookie = getCookieValue(request, ADMIN_SESSION_COOKIE_NAME);
  if (sessionCookie) {
    const valid = await verifySessionToken(sessionCookie, env, now);
    if (valid) {
      return { ok: true, actor: 'admin_session' };
    }
  }

  return { ok: false, status: 401, error: 'Authentication required.' };
}

export async function verifyAdminLogin(
  request: Request,
  passcode: string,
  env: AuthEnv,
  db: SqlDatabase,
  now: number = Date.now()
): Promise<
  | { ok: true; sessionToken: string }
  | { ok: false; status: 401 | 429 | 503; error: string; retryAfterSeconds?: number }
> {
  const configuredHash = (env.ADMIN_PASSCODE_HASH || '').trim();
  if (!configuredHash) {
    return {
      ok: false,
      status: 503,
      error: 'Admin passcode is not configured on the server (missing ADMIN_PASSCODE_HASH).',
    };
  }

  const ip = getClientIp(request);
  const bucketKey = `login:${ip}`;
  const rate = await checkRateLimit(db, bucketKey, now);
  if (!rate.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Too many failed passcode attempts. Locked for ${Math.ceil(rate.retryAfterSeconds / 60)} minute(s).`,
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  const clean = normalizePasscodeInput(passcode);
  if (!clean) {
    return { ok: false, status: 401, error: 'Please enter the admin passcode.' };
  }

  const valid = await verifyPasscodeHash(clean, configuredHash);
  if (!valid) {
    const failStatus = await recordRateLimitFailure(db, bucketKey, LOGIN_RATE_LIMIT, now);
    if (!failStatus.allowed) {
      return {
        ok: false,
        status: 429,
        error: `Too many failed passcode attempts. Locked for ${Math.ceil(failStatus.retryAfterSeconds / 60)} minute(s).`,
        retryAfterSeconds: failStatus.retryAfterSeconds,
      };
    }
    return { ok: false, status: 401, error: 'Invalid passcode. Access denied.' };
  }

  await clearRateLimit(db, bucketKey);
  const sessionToken = await createSessionToken(env, now);
  if (!sessionToken) {
    return {
      ok: false,
      status: 503,
      error: 'Unable to sign session token on server.',
    };
  }
  return { ok: true, sessionToken };
}
