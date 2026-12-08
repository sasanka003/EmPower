import "server-only";

/**
 * Structured calls to Gemini over its REST API (no SDK: one fetch, bounded
 * time, one retry policy). Used by background jobs only, never in a request
 * a person waits on.
 *
 *   GEMINI_API_KEY   required to use AI; without it AI features report "not configured"
 *   GEMINI_MODEL     optional, defaults to DEFAULT_MODEL
 */

export const DEFAULT_MODEL = "gemini-3.8-flash";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_MS = 45_000;
/** Not worth starting a request with less time than this. */
const MIN_REQUEST_MS = 5_000;
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);

export class AiNotConfiguredError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not configured.");
    this.name = "AiNotConfiguredError";
  }
}

export class AiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AiRequestError";
  }
}

export function isAiConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.GEMINI_API_KEY);
}

export function aiModel(env: Record<string, string | undefined> = process.env): string {
  return env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

/** Errors retrying can't fix: no key, a bad request, an unknown model, no permission. Rate limits and 5xx are transient. */
export function isPermanentAiError(error: unknown): boolean {
  if (error instanceof AiNotConfiguredError) return true;
  const status = error instanceof AiRequestError ? error.status : undefined;
  return status !== undefined && status >= 400 && status < 500 && !RETRYABLE.has(status);
}

/** A part of the prompt: text, or a file the model reads (PDF, image) as base64. */
export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

export type TokenUsage = { prompt: number; output: number; total: number };

type GenerateResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
  error?: { message?: string };
};

/**
 * One JSON-schema-constrained call, validated by `parse`, with up to two
 * retries on rate limits, server errors and timeouts, all finished by
 * `deadline` (epoch ms; default 45 s from now). Longer outages are for the
 * caller's job to retry later.
 */
export async function generateJson<T>(p: {
  system: string;
  parts: Part[];
  jsonSchema: unknown;
  parse: (raw: unknown) => T;
  model?: string;
  temperature?: number;
  fetchImpl?: typeof fetch;
  deadline?: number;
}): Promise<{ result: T; raw: unknown; usage: TokenUsage; model: string }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiNotConfiguredError();
  const model = p.model ?? aiModel();
  const doFetch = p.fetchImpl ?? fetch;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: p.system }] },
    contents: [{ role: "user", parts: p.parts }],
    generationConfig: { temperature: p.temperature ?? 0, responseMimeType: "application/json", responseJsonSchema: p.jsonSchema },
  });

  const deadline = p.deadline ?? Date.now() + REQUEST_TIMEOUT_MS;
  let lastError: unknown = new AiRequestError("No time left to call Gemini", 408);
  for (let attempt = 0; attempt < 3; attempt++) {
    const left = deadline - Date.now();
    if (left < MIN_REQUEST_MS) break;
    try {
      const response = await doFetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body,
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, left)),
      });
      const data = (await response.json().catch(() => ({}))) as GenerateResponse;
      if (!response.ok) throw new AiRequestError(data.error?.message ?? `Gemini answered ${response.status}`, response.status);
      const text = data.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("");
      if (!text) throw new AiRequestError(`Gemini returned no text (finish reason: ${data.candidates?.[0]?.finishReason ?? "unknown"})`, 502);
      const raw: unknown = JSON.parse(text);
      const u = data.usageMetadata;
      return {
        result: p.parse(raw),
        raw,
        model,
        usage: { prompt: u?.promptTokenCount ?? 0, output: u?.candidatesTokenCount ?? 0, total: u?.totalTokenCount ?? 0 },
      };
    } catch (error) {
      lastError = error;
      const timedOut = (error as Error | null)?.name === "TimeoutError" || (error as Error | null)?.name === "AbortError";
      const status = error instanceof AiRequestError ? error.status : timedOut ? 408 : 0;
      if (!RETRYABLE.has(status) || attempt === 2) break;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt + Math.random() * 500));
    }
  }
  throw lastError;
}
