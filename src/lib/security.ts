import crypto from 'crypto';
import path from 'path';

const WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
const MAX_REQ_PER_WINDOW = Number(process.env.RATE_LIMIT_MAX_REQUESTS || 8);

const memoryBucket = new Map<string, number[]>();
const fallbackSecret = crypto.randomBytes(32).toString('hex');

const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

function b64url(input: string | Buffer) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromB64url(input: string) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4 || 4)) % 4);
  return Buffer.from(padded, 'base64');
}

async function upstashRequest(pathname: string) {
  if (!upstashUrl || !upstashToken) return null;
  const res = await fetch(`${upstashUrl}${pathname}`, {
    headers: { Authorization: `Bearer ${upstashToken}` },
    cache: 'no-store'
  });
  if (!res.ok) throw new Error(`Upstash request failed: ${res.status}`);
  return res.json();
}

function memoryRateLimit(key: string) {
  const now = Date.now();
  const arr = (memoryBucket.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= MAX_REQ_PER_WINDOW) return true;
  arr.push(now);
  memoryBucket.set(key, arr);
  return false;
}

export async function isRateLimited(key: string) {
  if (!upstashUrl || !upstashToken) {
    return memoryRateLimit(key);
  }

  try {
    const redisKey = `ratelimit:${key}`;
    const incr = await upstashRequest(`/incr/${encodeURIComponent(redisKey)}`) as { result?: number } | null;
    const count = Number(incr?.result || 0);
    if (count === 1) {
      await upstashRequest(`/pexpire/${encodeURIComponent(redisKey)}/${WINDOW_MS}`);
    }
    return count > MAX_REQ_PER_WINDOW;
  } catch {
    return memoryRateLimit(key);
  }
}

function tokenSecret() {
  return process.env.ENGRAVE_DOWNLOAD_TOKEN_SECRET || fallbackSecret;
}

export function signDownloadToken(filePath: string, ttlSec = Number(process.env.DOWNLOAD_TOKEN_TTL_SECONDS || 600)) {
  const payload = {
    p: filePath,
    exp: Date.now() + ttlSec * 1000
  };
  const payloadB64 = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', tokenSecret()).update(payloadB64).digest();
  return `${payloadB64}.${b64url(sig)}`;
}

export function verifyDownloadToken(token: string) {
  const [payloadB64, sigB64] = token.split('.');
  if (!payloadB64 || !sigB64) throw new Error('Invalid token');

  const expectedSig = crypto.createHmac('sha256', tokenSecret()).update(payloadB64).digest();
  const gotSig = fromB64url(sigB64);

  if (expectedSig.length !== gotSig.length || !crypto.timingSafeEqual(expectedSig, gotSig)) {
    throw new Error('Invalid token signature');
  }

  const payload = JSON.parse(fromB64url(payloadB64).toString('utf8')) as { p?: string; exp?: number };
  if (!payload?.p || !payload?.exp) throw new Error('Malformed token payload');
  if (Date.now() > payload.exp) throw new Error('Token expired');

  return payload;
}

export function resolveSafePath(rootDir: string, relativeFilePath: string) {
  const normalized = path.normalize(relativeFilePath).replace(/^([/\\])+/, '');
  const full = path.resolve(rootDir, normalized);
  const root = path.resolve(rootDir);
  if (!(full === root || full.startsWith(`${root}${path.sep}`))) {
    throw new Error('Invalid file path');
  }
  return full;
}

export function getLimiterConfig() {
  return { WINDOW_MS, MAX_REQ_PER_WINDOW, usingUpstash: Boolean(upstashUrl && upstashToken) };
}
