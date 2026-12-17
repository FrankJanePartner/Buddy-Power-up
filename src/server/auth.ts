import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

let cachedDevSecret: string | null = null;

export function getSessionSecret(): string {
  const isProductionRuntime =
    process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return configured;
  }
  if (isProductionRuntime) {
    throw new Error(
      'SESSION_SECRET environment variable (at least 32 characters) is required in production.'
    );
  }
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (!cachedDevSecret) {
    cachedDevSecret = crypto.randomBytes(32).toString('hex');
  }
  return cachedDevSecret;
}

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export async function hashSecret(plain: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(plain, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifySecret(plain: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(plain, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (expectedBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derived);
}

export interface TokenPayload {
  sid: string;
  uid: string;
  exp: number;
}

export function signSessionToken(payload: TokenPayload): string {
  const secret = getSessionSecret();
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const secret = getSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sid || !parsed.uid || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function generateRecoveryKey(): string {
  const bytes = crypto.randomBytes(12).toString('hex').toUpperCase();
  return `RV27-${bytes.slice(0, 6)}-${bytes.slice(6, 12)}-${bytes.slice(12, 18)}-${bytes.slice(18, 24)}`;
}

export function generateInviteToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}

const rateBuckets = new Map<string, number[]>();

export function rateLimit(bucket: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const history = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.' });
      return;
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
}
