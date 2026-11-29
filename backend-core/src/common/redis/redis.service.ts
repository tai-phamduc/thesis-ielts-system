import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private restUrl: string | null = null;
  private restToken: string | null = null;

  constructor(private configService: ConfigService) {}

  async onModuleInit() {
    const restUrl = this.configService.get<string>("UPSTASH_REDIS_REST_URL");
    const restToken = this.configService.get<string>("UPSTASH_REDIS_REST_TOKEN");

    if (restUrl || restToken) {
      if (!restUrl || !restToken) {
        throw new Error(
          "Both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be configured.",
        );
      }

      const parsedUrl = new URL(restUrl);
      if (
        parsedUrl.protocol !== "https:" ||
        parsedUrl.pathname !== "/" ||
        parsedUrl.search ||
        parsedUrl.hash
      ) {
        throw new Error("UPSTASH_REDIS_REST_URL must be an HTTPS origin.");
      }

      this.restUrl = parsedUrl.origin;
      this.restToken = restToken;

      try {
        const result = await this.executeRest<string>("PING");
        if (result !== "PONG") {
          throw new Error("Upstash Redis REST PING returned an unexpected response.");
        }
        this.logger.log("✅ Upstash Redis REST connection verified");
      } catch (error) {
        this.logger.error(
          "❌ Upstash Redis REST PING failed",
          error instanceof Error ? error.stack : String(error),
        );
      }
      return;
    }

    const redisUrl = this.configService.get<string>("REDIS_URL");
    if (!redisUrl) {
      throw new Error(
        "Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, or REDIS_URL.",
      );
    }

    this.client = new Redis(redisUrl, {
      connectTimeout: 5000,
      commandTimeout: 5000,
      maxRetriesPerRequest: 1,
      // Auto-reconnect with exponential backoff (cap at 5s)
      retryStrategy(times) {
        const delay = Math.min(times * 200, 5000);
        console.warn(`🔄 Redis reconnecting... attempt ${times} (delay: ${delay}ms)`);
        return delay;
      },
      // Don't connect until first command — avoids startup crash if Redis is slow
      lazyConnect: true,
    });

    this.client.on("connect", () => {
      this.logger.log("✅ Redis connected successfully");
    });

    this.client.on("error", (error) => {
      this.logger.error("❌ Redis connection error", error.message);
    });

    // Explicitly connect (with error handling)
    try {
      await this.client.connect();
    } catch (error) {
      this.logger.error(
        "❌ Redis initial connect failed, will retry automatically",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.quit();
      this.logger.log("❌ Redis disconnected");
    }
  }

  async get(key: string): Promise<string | null> {
    return this.execute<string | null>("GET", key);
  }

  async set(key: string, value: string, ttl?: number): Promise<void> {
    const args = ttl
      ? [key, value, "EX", String(ttl)]
      : [key, value];
    await this.execute<string>("SET", ...args);
  }

  async del(key: string): Promise<void> {
    await this.execute<number>("DEL", key);
  }

  async exists(key: string): Promise<boolean> {
    const ieltsIntensiveResult = await this.execute<number>("EXISTS", key);
    return ieltsIntensiveResult === 1;
  }

  // Delete all keys matching a pattern (e.g., 'foundationVocabWord:*')
  async delByPattern(pattern: string): Promise<number> {
    const keys = await this.execute<string[]>("KEYS", pattern);
    if (keys.length === 0) return 0;
    return this.execute<number>("DEL", ...keys);
  }

  // JSON convenience methods
  async getJson<T>(key: string): Promise<T | null> {
    const data = await this.get(key);
    if (!data) return null;
    try {
      return JSON.parse(data) as T;
    } catch {
      return null;
    }
  }

  async setJson<T>(key: string, value: T, ttl?: number): Promise<void> {
    await this.set(key, JSON.stringify(value), ttl);
  }

  private async execute<T>(command: string, ...args: string[]): Promise<T> {
    if (this.restUrl && this.restToken) {
      return this.executeRest<T>(command, ...args);
    }

    if (!this.client) {
      throw new Error("Redis client has not been initialized.");
    }

    return this.client.call(command, ...args) as Promise<T>;
  }

  private async executeRest<T>(
    command: string,
    ...args: string[]
  ): Promise<T> {
    if (!this.restUrl || !this.restToken) {
      throw new Error("Upstash Redis REST credentials are not configured.");
    }

    const response = await fetch(this.restUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([command, ...args]),
      signal: AbortSignal.timeout(5000),
    });

    const payload = (await response.json()) as {
      result?: T;
      error?: string;
    };
    if (!response.ok || payload.error) {
      throw new Error(
        payload.error ??
          `Upstash Redis REST request failed with status ${response.status}.`,
      );
    }
    if (!("result" in payload)) {
      throw new Error("Upstash Redis REST response did not contain a result.");
    }

    return payload.result as T;
  }
}
