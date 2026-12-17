import crypto from "node:crypto";
import { Redis } from "ioredis";
import { StorXError } from "@storx/shared";

export interface LeaseHandle {
  key: string;
  token: string;
  release(): Promise<void>;
}

export interface CacheMetrics {
  l1Hits: number;
  l1Misses: number;
  l2Hits: number;
  l2Misses: number;
  evictions: number;
  l1Entries: number;
  l1Bytes: number;
  l1HitRatio: number;
}

export interface Coordinator {
  acquireLease(key: string, ttlMs?: number, waitTimeoutMs?: number): Promise<LeaseHandle>;
  getCache<T>(key: string): Promise<T | null>;
  setCache<T>(key: string, value: T, ttlSeconds?: number, version?: number): Promise<void>;
  invalidatePrefix(prefix: string): Promise<void>;
  getMetrics(): CacheMetrics;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

interface LruEntry {
  value: unknown;
  bytes: number;
  expiresAt: number;
  version?: number;
}

export class BoundedLruCache {
  private readonly map = new Map<string, LruEntry>();
  private totalBytes = 0;
  public hits = 0;
  public misses = 0;
  public evictions = 0;

  constructor(
    private readonly maxEntries = 1000,
    private readonly maxBytes = 64 * 1024 * 1024
  ) {}

  get<T>(key: string): T | null {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }
    if (entry.expiresAt <= Date.now()) {
      this.delete(key);
      this.misses++;
      return null;
    }
    // Promote to MRU
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits++;
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlSeconds = 120, version?: number): void {
    const existing = this.map.get(key);
    if (
      existing &&
      version !== undefined &&
      existing.version !== undefined &&
      version < existing.version
    ) {
      // Never allow stale version to overwrite a newer cached version
      return;
    }

    const bytes = this.estimateBytes(value);
    if (bytes > this.maxBytes) return;

    if (existing) {
      this.totalBytes -= existing.bytes;
      this.map.delete(key);
    }

    while (
      this.map.size >= this.maxEntries ||
      (this.totalBytes + bytes > this.maxBytes && this.map.size > 0)
    ) {
      const oldestKey = this.map.keys().next().value;
      if (!oldestKey) break;
      this.delete(oldestKey);
      this.evictions++;
    }

    this.map.set(key, {
      value,
      bytes,
      expiresAt: Date.now() + ttlSeconds * 1000,
      version,
    });
    this.totalBytes += bytes;
  }

  delete(key: string): void {
    const entry = this.map.get(key);
    if (entry) {
      this.totalBytes -= entry.bytes;
      this.map.delete(key);
    }
  }

  invalidatePrefix(prefix: string): void {
    for (const key of Array.from(this.map.keys())) {
      if (key.startsWith(prefix)) {
        this.delete(key);
      }
    }
  }

  clear(): void {
    this.map.clear();
    this.totalBytes = 0;
  }

  stats() {
    return {
      entries: this.map.size,
      bytes: this.totalBytes,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
    };
  }

  private estimateBytes(value: unknown): number {
    if (typeof value === "string") return value.length * 2;
    if (Buffer.isBuffer(value)) return value.byteLength;
    try {
      return JSON.stringify(value).length * 2;
    } catch {
      return 1024;
    }
  }
}

export class InMemoryCoordinator implements Coordinator {
  private readonly leases = new Map<string, { token: string; expiresAt: number }>();
  private readonly l1: BoundedLruCache;

  constructor(maxEntries = 1000, maxBytes = 64 * 1024 * 1024) {
    this.l1 = new BoundedLruCache(maxEntries, maxBytes);
  }

  async acquireLease(key: string, ttlMs = 30_000, waitTimeoutMs = 15_000): Promise<LeaseHandle> {
    const deadline = Date.now() + waitTimeoutMs;
    const token = crypto.randomUUID();

    while (Date.now() < deadline) {
      const existing = this.leases.get(key);
      if (!existing || existing.expiresAt <= Date.now()) {
        this.leases.set(key, { token, expiresAt: Date.now() + ttlMs });
        return {
          key,
          token,
          release: async () => {
            const cur = this.leases.get(key);
            if (cur?.token === token) {
              this.leases.delete(key);
            }
          },
        };
      }
      await new Promise((r) => setTimeout(r, 15));
    }

    throw new StorXError("WRITE_LEASE_TIMEOUT", `Timed out waiting for write lease on ${key}`, 409);
  }

  async getCache<T>(key: string): Promise<T | null> {
    return this.l1.get<T>(key);
  }

  async setCache<T>(key: string, value: T, ttlSeconds = 120, version?: number): Promise<void> {
    this.l1.set(key, value, ttlSeconds, version);
  }

  async invalidatePrefix(prefix: string): Promise<void> {
    this.l1.invalidatePrefix(prefix);
  }

  getMetrics(): CacheMetrics {
    const s = this.l1.stats();
    const total = s.hits + s.misses;
    return {
      l1Hits: s.hits,
      l1Misses: s.misses,
      l2Hits: 0,
      l2Misses: 0,
      evictions: s.evictions,
      l1Entries: s.entries,
      l1Bytes: s.bytes,
      l1HitRatio: total > 0 ? Number((s.hits / total).toFixed(4)) : 0,
    };
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    this.leases.clear();
    this.l1.clear();
  }
}

export class RedisCoordinator implements Coordinator {
  private readonly redis: Redis;
  private readonly sub: Redis;
  private readonly l1 = new BoundedLruCache(1000, 64 * 1024 * 1024);
  private l2Hits = 0;
  private l2Misses = 0;
  private readonly instanceId = crypto.randomUUID();

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 200, 2000),
    });
    this.sub = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 200, 2000),
    });

    this.sub.subscribe("storx:cache:invalidate").catch(() => {});
    this.sub.on("message", (_channel, message) => {
      try {
        const parsed = JSON.parse(message) as { sender: string; prefix: string };
        if (parsed.sender !== this.instanceId && parsed.prefix) {
          this.l1.invalidatePrefix(parsed.prefix);
        }
      } catch {
        // Ignore malformed pubsub payload
      }
    });
  }

  async acquireLease(key: string, ttlMs = 30_000, waitTimeoutMs = 15_000): Promise<LeaseHandle> {
    const leaseKey = `storx:lease:${key}`;
    const token = crypto.randomUUID();
    const deadline = Date.now() + waitTimeoutMs;

    while (Date.now() < deadline) {
      const acquired = await this.redis.set(leaseKey, token, "PX", ttlMs, "NX");
      if (acquired === "OK") {
        return {
          key: leaseKey,
          token,
          release: async () => {
            const script = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
            await this.redis.eval(script, 1, leaseKey, token).catch(() => {});
          },
        };
      }
      await new Promise((r) => setTimeout(r, 20));
    }

    throw new StorXError("WRITE_LEASE_TIMEOUT", `Timed out waiting for write lease on ${key}`, 409);
  }

  async getCache<T>(key: string): Promise<T | null> {
    const l1Hit = this.l1.get<T>(key);
    if (l1Hit !== null) return l1Hit;

    try {
      const raw = await this.redis.get(`storx:cache:${key}`);
      if (!raw) {
        this.l2Misses++;
        return null;
      }
      this.l2Hits++;
      const parsed = JSON.parse(raw) as { value: T; version?: number } | T;
      if (parsed && typeof parsed === "object" && "value" in (parsed as Record<string, unknown>)) {
        const wrapped = parsed as { value: T; version?: number };
        this.l1.set(key, wrapped.value, 120, wrapped.version);
        return wrapped.value;
      }
      this.l1.set(key, parsed as T, 120);
      return parsed as T;
    } catch {
      this.l2Misses++;
      return null;
    }
  }

  async setCache<T>(key: string, value: T, ttlSeconds = 120, version?: number): Promise<void> {
    this.l1.set(key, value, ttlSeconds, version);
    try {
      await this.redis.set(
        `storx:cache:${key}`,
        JSON.stringify({ value, version }),
        "EX",
        ttlSeconds
      );
    } catch {
      // Safe fallback to L1 if Redis is temporarily unreachable
    }
  }

  async invalidatePrefix(prefix: string): Promise<void> {
    this.l1.invalidatePrefix(prefix);
    try {
      const pattern = `storx:cache:${prefix}*`;
      let cursor = "0";
      do {
        const [next, keys] = await this.redis.scan(cursor, "MATCH", pattern, "COUNT", 200);
        cursor = next;
        if (keys.length > 0) {
          await this.redis.del(...keys);
        }
      } while (cursor !== "0");
      await this.redis.publish(
        "storx:cache:invalidate",
        JSON.stringify({ sender: this.instanceId, prefix })
      );
    } catch {
      // Safe fallback when Redis is disconnected
    }
  }

  getMetrics(): CacheMetrics {
    const s = this.l1.stats();
    const totalL1 = s.hits + s.misses;
    return {
      l1Hits: s.hits,
      l1Misses: s.misses,
      l2Hits: this.l2Hits,
      l2Misses: this.l2Misses,
      evictions: s.evictions,
      l1Entries: s.entries,
      l1Bytes: s.bytes,
      l1HitRatio: totalL1 > 0 ? Number((s.hits / totalL1).toFixed(4)) : 0,
    };
  }

  async ping(): Promise<boolean> {
    try {
      const res = await this.redis.ping();
      return res === "PONG";
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    this.l1.clear();
    await this.sub.quit().catch(() => {});
    await this.redis.quit().catch(() => {});
  }
}

export function createCoordinator(redisUrl?: string): Coordinator {
  if (redisUrl && redisUrl.trim().length > 0) {
    return new RedisCoordinator(redisUrl);
  }
  return new InMemoryCoordinator();
}
