import crypto from "node:crypto";
import { Redis } from "ioredis";
import { StorXError } from "@storx/shared";

export interface LeaseHandle {
  key: string;
  token: string;
  release(): Promise<void>;
}

export interface Coordinator {
  acquireLease(key: string, ttlMs?: number, waitTimeoutMs?: number): Promise<LeaseHandle>;
  getCache<T>(key: string): Promise<T | null>;
  setCache<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  invalidatePrefix(prefix: string): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

export class InMemoryCoordinator implements Coordinator {
  private readonly leases = new Map<string, { token: string; expiresAt: number }>();
  private readonly cache = new Map<string, { value: string; expiresAt: number }>();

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
      await new Promise((r) => setTimeout(r, 25));
    }

    throw new StorXError("WRITE_LEASE_TIMEOUT", `Timed out waiting for write lease on ${key}`, 409);
  }

  async getCache<T>(key: string): Promise<T | null> {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.cache.delete(key);
      return null;
    }
    return JSON.parse(entry.value) as T;
  }

  async setCache<T>(key: string, value: T, ttlSeconds = 120): Promise<void> {
    this.cache.set(key, {
      value: JSON.stringify(value),
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async invalidatePrefix(prefix: string): Promise<void> {
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    this.leases.clear();
    this.cache.clear();
  }
}

export class RedisCoordinator implements Coordinator {
  private readonly redis: Redis;

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl, { maxRetriesPerRequest: 3 });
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
            await this.redis.eval(script, 1, leaseKey, token);
          },
        };
      }
      await new Promise((r) => setTimeout(r, 30));
    }

    throw new StorXError("WRITE_LEASE_TIMEOUT", `Timed out waiting for write lease on ${key}`, 409);
  }

  async getCache<T>(key: string): Promise<T | null> {
    const raw = await this.redis.get(`storx:cache:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async setCache<T>(key: string, value: T, ttlSeconds = 120): Promise<void> {
    await this.redis.set(`storx:cache:${key}`, JSON.stringify(value), "EX", ttlSeconds);
  }

  async invalidatePrefix(prefix: string): Promise<void> {
    const pattern = `storx:cache:${prefix}*`;
    let cursor = "0";
    do {
      const [next, keys] = await this.redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
      cursor = next;
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
    } while (cursor !== "0");
  }

  async ping(): Promise<boolean> {
    const res = await this.redis.ping();
    return res === "PONG";
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }
}

export function createCoordinator(redisUrl?: string): Coordinator {
  if (redisUrl && redisUrl.trim().length > 0) {
    return new RedisCoordinator(redisUrl);
  }
  return new InMemoryCoordinator();
}
