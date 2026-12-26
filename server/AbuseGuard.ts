import { isIP } from 'node:net';
import type { IncomingMessage } from 'node:http';

const UNKNOWN_IP = 'unknown';

export function isPlainPayload(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function normalizeIpAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const mapped = trimmed.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped && isIP(mapped[1]) === 4) return mapped[1];
  return isIP(trimmed) ? trimmed.toLowerCase() : null;
}

export function resolveClientIp(req: IncomingMessage, trustProxy = true): string {
  const direct = normalizeIpAddress(req.socket?.remoteAddress);
  if (!trustProxy) return direct ?? UNKNOWN_IP;
  const xff = req.headers?.['x-forwarded-for'];
  const hops = (Array.isArray(xff) ? xff : [xff])
    .filter((v): v is string => typeof v === 'string')
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean);
  const trusted = hops.at(-1);
  return normalizeIpAddress(trusted) ?? direct ?? UNKNOWN_IP;
}

export class TokenBucket {
  private capacity: number;
  private refillPerMs: number;
  private entries = new Map<string, { tokens: number; updatedAt: number }>();
  private lastSweep = Date.now();
  private ttlMs: number;

  constructor(capacity: number, windowMs: number) {
    this.capacity = capacity;
    this.refillPerMs = capacity / windowMs;
    this.ttlMs = windowMs * 2;
  }

  consume(key: string, now = Date.now()): boolean {
    if (now - this.lastSweep > this.ttlMs) {
      for (const [k, v] of this.entries) {
        if (now - v.updatedAt > this.ttlMs) this.entries.delete(k);
      }
      this.lastSweep = now;
    }

    const entry = this.entries.get(key) ?? { tokens: this.capacity, updatedAt: now };
    const elapsed = Math.max(0, now - entry.updatedAt);
    entry.tokens = Math.min(this.capacity, entry.tokens + elapsed * this.refillPerMs);
    entry.updatedAt = now;
    const allowed = entry.tokens >= 1;
    if (allowed) entry.tokens -= 1;
    this.entries.set(key, entry);
    return allowed;
  }

  delete(key: string): void {
    this.entries.delete(key);
  }
}

export class AbuseGuard {
  readonly roomCreates = new TokenBucket(10, 60_000);
  readonly roomJoins = new TokenBucket(18, 10_000);
  readonly roomLists = new TokenBucket(24, 10_000);
  readonly inputPackets = new TokenBucket(90, 1_000);
  readonly firePackets = new TokenBucket(24, 1_000);
  private connectionsByIp = new Map<string, number>();
  private readonly maxPerIp: number;

  constructor(maxConnectionsPerIp = 16) {
    this.maxPerIp = maxConnectionsPerIp;
  }

  tryRegisterConnection(ip: string): boolean {
    const count = this.connectionsByIp.get(ip) ?? 0;
    if (count >= this.maxPerIp) return false;
    this.connectionsByIp.set(ip, count + 1);
    return true;
  }

  releaseConnection(ip: string, socketId: string): void {
    const count = this.connectionsByIp.get(ip) ?? 0;
    if (count <= 1) this.connectionsByIp.delete(ip);
    else this.connectionsByIp.set(ip, count - 1);
    this.roomJoins.delete(socketId);
    this.roomLists.delete(socketId);
    this.inputPackets.delete(socketId);
    this.firePackets.delete(socketId);
  }
}
