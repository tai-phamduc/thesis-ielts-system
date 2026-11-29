import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { RedisService } from "../redis.service";

describe("RedisService Upstash REST transport", () => {
  let service: RedisService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    const configValues: Record<string, string> = {
      UPSTASH_REDIS_REST_URL: "https://redis.example.test",
      UPSTASH_REDIS_REST_TOKEN: "test-token",
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RedisService,
        {
          provide: ConfigService,
          useValue: { get: jest.fn((key: string) => configValues[key]) },
        },
      ],
    }).compile();

    service = module.get<RedisService>(RedisService);
    fetchSpy = jest.spyOn(global, "fetch");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("verifies the REST connection and reads Redis values over HTTPS", async () => {
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: "PONG" }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: "cached-value" }), {
          status: 200,
        }),
      );

    await service.onModuleInit();
    await expect(service.get("cache:key")).resolves.toBe("cached-value");

    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "https://redis.example.test",
      expect.objectContaining({ body: JSON.stringify(["PING"]) }),
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "https://redis.example.test",
      expect.objectContaining({ body: JSON.stringify(["GET", "cache:key"]) }),
    );
  });

  it("sends TTL writes using Redis EX semantics", async () => {
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: "PONG" }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: "OK" }), { status: 200 }),
      );

    await service.onModuleInit();
    await service.set("cache:key", "value", 60);

    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "https://redis.example.test",
      expect.objectContaining({
        body: JSON.stringify(["SET", "cache:key", "value", "EX", "60"]),
      }),
    );
  });
});
