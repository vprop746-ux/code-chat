import { SignJWT, jwtVerify } from 'jose';
import crypto from 'crypto';

export const COOKIE_NAME = 'admin_session';
const TOKEN_TTL = '24h';

function getSecretKey() {
  const secret = process.env.JWT_SECRET || 'microx-fallback-dev-secret-change-me';
  return new TextEncoder().encode(secret);
}

export async function verifyAdminPassword(password) {
  if (!password || typeof password !== 'string') return false;
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) {
    console.error('[Auth] ADMIN_PASSWORD is not configured in environment.');
    return false;
  }
  const a = Buffer.from(password, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function signAdminToken() {
  return new SignJWT({ role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(TOKEN_TTL)
    .sign(getSecretKey());
}

export async function verifyAdminToken(token) {
  if (!token || typeof token !== 'string') return false;
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    return payload?.role === 'admin';
  } catch {
    return false;
  }
}

export function parseCookieHeader(cookieHeader, name) {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function isAdminRequest(request) {
  const cookieHeader = request.headers.get('cookie');
  const token = parseCookieHeader(cookieHeader, COOKIE_NAME);
  return verifyAdminToken(token);
}

export function normalizeIP(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') return 'unknown';
  let ip = rawIp.split(',')[0].trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') ip = '127.0.0.1';
  return ip || 'unknown';
}

export function getRequestIP(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return normalizeIP(forwarded);
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return normalizeIP(realIp);
  return '127.0.0.1';
}

// In-memory sliding window rate limiter
const rateLimitStore = new Map();

export function checkRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const entry = rateLimitStore.get(key) || [];
  const valid = entry.filter((ts) => now - ts < windowMs);

  if (valid.length >= maxRequests) {
    rateLimitStore.set(key, valid);
    const retryAfterMs = windowMs - (now - valid[0]);
    return { allowed: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
  }

  valid.push(now);
  rateLimitStore.set(key, valid);

  // Periodic cleanup to prevent memory growth
  if (rateLimitStore.size > 5000) {
    for (const [k, timestamps] of rateLimitStore.entries()) {
      if (timestamps.every((ts) => now - ts >= windowMs)) {
        rateLimitStore.delete(k);
      }
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

