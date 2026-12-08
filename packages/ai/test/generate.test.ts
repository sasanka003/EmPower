import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiNotConfiguredError, AiRequestError, generateJson, isPermanentAiError } from "../src";

const ok = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2, totalTokenCount: 5 } }), {
    status: 200,
  });

describe("generateJson", () => {
  beforeEach(() => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.useFakeTimers({ toFake: ["setTimeout"] });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  const call = (fetchImpl: typeof fetch) =>
    generateJson({ system: "s", parts: [{ text: "p" }], jsonSchema: {}, parse: (raw) => raw as { a: number }, fetchImpl });

  it("parses the JSON answer and reports usage", async () => {
    const result = await call(vi.fn(async () => ok('{"a":1}')));
    expect(result.result).toEqual({ a: 1 });
    expect(result.usage.total).toBe(5);
  });

  it("retries rate limits, then succeeds", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(ok('{"a":2}'));
    const pending = call(fetchImpl);
    await vi.runAllTimersAsync();
    expect((await pending).result).toEqual({ a: 2 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("doesn't start a request it can't finish by the deadline", async () => {
    const fetchImpl = vi.fn(async () => ok('{"a":1}'));
    const pending = generateJson({ system: "s", parts: [{ text: "p" }], jsonSchema: {}, parse: (raw) => raw, fetchImpl, deadline: Date.now() + 1_000 });
    await expect(pending).rejects.toMatchObject({ status: 408 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not retry a bad request", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { message: "bad" } }), { status: 400 }));
    const error = await call(fetchImpl).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiRequestError);
    expect(isPermanentAiError(error)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("says when no key is configured", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const error = await call(vi.fn()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiNotConfiguredError);
    expect(isPermanentAiError(error)).toBe(true);
    expect(isPermanentAiError(new AiRequestError("x", 503))).toBe(false);
  });
});
