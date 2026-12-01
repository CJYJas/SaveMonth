import type {
  CompletionProvenance,
  CompletionRequest,
  CompletionResponse,
  Message,
  MessagePart,
  Provider,
  ProviderCapabilities,
  TokenUsage,
  ToolCall,
} from "../provider";

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_ASR_BYTES = 25 * 1024 * 1024;

export type IlmuErrorCode =
  | "not_configured"
  | "ilmu_auth_error"
  | "ilmu_rate_limited"
  | "ilmu_timeout"
  | "ilmu_audio_too_large"
  | "ilmu_invalid_response"
  | `ilmu_http_${number}`;

/**
 * Typed error for ILMU requests. Never embeds API keys or user message bodies.
 */
export class IlmuProviderError extends Error {
  readonly code: IlmuErrorCode;
  readonly status?: number;

  constructor(code: IlmuErrorCode, detail?: string, status?: number) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "IlmuProviderError";
    this.code = code;
    if (status !== undefined) {
      this.status = status;
    }
  }
}

export interface IlmuProviderConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  capabilities: ProviderCapabilities;
  timeoutMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
}

export interface IlmuTranscribeRequest {
  apiKey: string;
  baseUrl: string;
  model: string;
  audio: Uint8Array | ArrayBuffer | Blob;
  filename?: string;
  mimeType?: string;
  language?: string;
  prompt?: string;
  maxBytes?: number;
  timeoutMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
}

export interface IlmuTranscribeResult {
  text: string;
  usage: TokenUsage;
  provenance: CompletionProvenance;
}

function mapMessageContent(content: string | MessagePart[]): unknown {
  if (typeof content === "string") {
    return content;
  }
  return content.map((part) =>
    part.type === "text"
      ? { type: "text", text: part.text }
      : { type: "image_url", image_url: { url: part.imageUrl } },
  );
}

function mapMessageToOpenAi(m: Message): Record<string, unknown> {
  if (m.role === "tool") {
    return {
      role: "tool",
      tool_call_id: m.toolCallId,
      content: m.content,
    };
  }
  if (m.role === "assistant" && m.toolCalls && m.toolCalls.length > 0) {
    return {
      role: "assistant",
      content: typeof m.content === "string" ? m.content : null,
      tool_calls: m.toolCalls.map((tc) => ({
        id: tc.id,
        type: "function",
        function: {
          name: tc.name,
          arguments: JSON.stringify(tc.arguments),
        },
      })),
    };
  }
  return {
    role: m.role,
    content: mapMessageContent(m.content),
  };
}

function isRetriableError(err: unknown): boolean {
  if (err instanceof IlmuProviderError) {
    if (err.code === "ilmu_timeout" || err.code === "ilmu_rate_limited") {
      return true;
    }
    return err.status !== undefined && err.status >= 500;
  }
  return true;
}

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new IlmuProviderError("ilmu_timeout", `exceeded ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function mapHttpFailure(status: number): IlmuProviderError {
  if (status === 401 || status === 403) {
    return new IlmuProviderError(
      "ilmu_auth_error",
      `HTTP ${status}`,
      status,
    );
  }
  if (status === 429) {
    return new IlmuProviderError(
      "ilmu_rate_limited",
      `HTTP ${status}`,
      status,
    );
  }
  return new IlmuProviderError(
    `ilmu_http_${status}`,
    `HTTP ${status}`,
    status,
  );
}

/**
 * Legacy Slice-6 stub kept for SLICE-06 compatibility tests.
 */
export function createIlmuStubProvider(): Provider {
  return {
    name: "ilmu",
    providerId: "ilmu",
    model: "ilmu",
    capabilities: {
      image: false,
      jsonMode: false,
      toolCalling: false,
      temperature: false,
    },
    async complete(): Promise<never> {
      throw new IlmuProviderError("not_configured");
    },
  };
}

/**
 * Server-only ILMU provider adapter (OpenAI-compatible `/chat/completions`,
 * supporting text + `image_url` data URIs, timeouts, one retry, and typed errors).
 * Never reads `process.env` and never logs secrets or message bodies.
 */
export function createIlmuProvider(config: IlmuProviderConfig): Provider {
  const capabilities: ProviderCapabilities = {
    image: config.capabilities.image,
    jsonMode: config.capabilities.jsonMode,
    toolCalling: config.capabilities.toolCalling,
    temperature: config.capabilities.temperature,
  };
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = config.maxRetries ?? 1;

  return {
    name: `ilmu:${config.model}`,
    providerId: "ilmu",
    model: config.model,
    capabilities,
    async complete(req: CompletionRequest): Promise<CompletionResponse> {
      const apiKey = config.apiKey.trim();
      const baseUrl = config.baseUrl.trim().replace(/\/$/, "");
      const model = config.model.trim();
      if (!apiKey || !baseUrl || !model) {
        throw new IlmuProviderError("not_configured");
      }

      const fetchFn = config.fetchImpl ?? globalThis.fetch;
      const payload: Record<string, unknown> = {
        model,
        messages: [
          { role: "system", content: req.system },
          ...req.messages.map(mapMessageToOpenAi),
        ],
      };

      if (capabilities.temperature && req.temperature !== undefined) {
        payload.temperature = req.temperature;
      }

      if (capabilities.jsonMode && req.jsonSchema) {
        payload.response_format = {
          type: "json_schema",
          json_schema: {
            name: "structured_output",
            schema: req.jsonSchema,
          },
        };
      }

      if (capabilities.toolCalling && req.tools && req.tools.length > 0) {
        payload.tools = req.tools.map((t) => ({
          type: "function",
          function: {
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          },
        }));
      }

      let lastErr: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
          const res = await fetchWithTimeout(
            fetchFn,
            `${baseUrl}/chat/completions`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(payload),
            },
            timeoutMs,
          );

          if (!res.ok) {
            throw mapHttpFailure(res.status);
          }

          let json: unknown;
          try {
            json = await res.json();
          } catch {
            throw new IlmuProviderError(
              "ilmu_invalid_response",
              "non-JSON body",
            );
          }

          const parsed = json as {
            choices?: Array<{
              message?: {
                content?: string | null;
                tool_calls?: Array<{
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
            }>;
            usage?: {
              prompt_tokens?: number;
              completion_tokens?: number;
              completion_tokens_details?: {
                reasoning_tokens?: number;
              };
            };
          };

          const msg = parsed.choices?.[0]?.message;
          if (!msg) {
            throw new IlmuProviderError(
              "ilmu_invalid_response",
              "missing choices[0].message",
            );
          }

          const toolCalls: ToolCall[] | undefined = msg.tool_calls?.map(
            (tc, idx) => {
              let parsedArgs: Record<string, unknown> = {};
              if (tc.function?.arguments) {
                try {
                  parsedArgs = JSON.parse(tc.function.arguments) as Record<
                    string,
                    unknown
                  >;
                } catch {
                  throw new IlmuProviderError(
                    "ilmu_invalid_response",
                    "invalid tool_call arguments JSON",
                  );
                }
              }
              return {
                id: tc.id ?? `call-${idx}`,
                name: tc.function?.name ?? "",
                arguments: parsedArgs,
              };
            },
          );

          const out: CompletionResponse = {};
          if (typeof msg.content === "string") {
            out.text = msg.content;
          }
          if (toolCalls && toolCalls.length > 0) {
            out.toolCalls = toolCalls;
          }
          if (parsed.usage) {
            const reasoningTokens =
              parsed.usage.completion_tokens_details?.reasoning_tokens;
            out.usage = {
              inputTokens: parsed.usage.prompt_tokens ?? 0,
              outputTokens: parsed.usage.completion_tokens ?? 0,
              ...(typeof reasoningTokens === "number"
                ? { reasoningTokens }
                : {}),
            };
          }
          return out;
        } catch (err) {
          lastErr = err;
          if (attempt < maxRetries && isRetriableError(err)) {
            continue;
          }
          if (err instanceof IlmuProviderError) {
            throw err;
          }
          throw new IlmuProviderError(
            "ilmu_http_0",
            "network_error",
          );
        }
      }

      throw lastErr instanceof IlmuProviderError
        ? lastErr
        : new IlmuProviderError("ilmu_http_0", "request_failed");
    },
  };
}

function toAudioBlob(
  audio: Uint8Array | ArrayBuffer | Blob,
  mimeType: string,
): { blob: Blob; byteLength: number } {
  if (audio instanceof Blob) {
    return { blob: audio, byteLength: audio.size };
  }
  if (audio instanceof Uint8Array) {
    const copy = new Uint8Array(audio.byteLength);
    copy.set(audio);
    return {
      blob: new Blob([copy.buffer], { type: mimeType }),
      byteLength: audio.byteLength,
    };
  }
  return {
    blob: new Blob([audio], { type: mimeType }),
    byteLength: audio.byteLength,
  };
}

/**
 * Server-only ILMU Speech-to-Text (`POST {baseUrl}/audio/transcriptions` with `multipart/form-data`).
 * Maps `{ text, usage: { type: "duration", seconds } }` cleanly into provenance (`audioSeconds`).
 */
export async function transcribeWithIlmu(
  req: IlmuTranscribeRequest,
): Promise<IlmuTranscribeResult> {
  const apiKey = req.apiKey.trim();
  const baseUrl = req.baseUrl.trim().replace(/\/$/, "");
  const model = req.model.trim();
  if (!apiKey || !baseUrl || !model) {
    throw new IlmuProviderError("not_configured");
  }

  const maxBytes = req.maxBytes ?? DEFAULT_MAX_ASR_BYTES;
  const mimeType = req.mimeType ?? "audio/wav";
  const { blob, byteLength } = toAudioBlob(req.audio, mimeType);
  if (byteLength <= 0 || byteLength > maxBytes) {
    throw new IlmuProviderError(
      "ilmu_audio_too_large",
      `audio ${byteLength} bytes exceeds limit ${maxBytes}`,
    );
  }

  const filename = req.filename ?? "recording.wav";
  const form = new FormData();
  form.append("file", blob, filename);
  form.append("model", model);
  if (req.language) form.append("language", req.language);
  if (req.prompt) form.append("prompt", req.prompt);

  const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = req.maxRetries ?? 1;
  const fetchFn = req.fetchImpl ?? globalThis.fetch;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const res = await fetchWithTimeout(
        fetchFn,
        `${baseUrl}/audio/transcriptions`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
          body: form,
        },
        timeoutMs,
      );

      if (!res.ok) {
        throw mapHttpFailure(res.status);
      }

      let json: unknown;
      try {
        json = await res.json();
      } catch {
        throw new IlmuProviderError("ilmu_invalid_response", "non-JSON body");
      }

      const record = json as {
        text?: unknown;
        usage?: { type?: unknown; seconds?: unknown };
      };
      if (typeof record.text !== "string") {
        throw new IlmuProviderError("ilmu_invalid_response", "missing text");
      }
      const seconds =
        typeof record.usage?.seconds === "number" &&
        Number.isFinite(record.usage.seconds)
          ? record.usage.seconds
          : undefined;

      const usage: TokenUsage = {
        inputTokens: 0,
        outputTokens: 0,
        ...(seconds !== undefined ? { audioSeconds: seconds } : {}),
      };

      const provenance: CompletionProvenance = {
        role: "transcribe",
        provider: "ilmu",
        model,
        escalated: false,
        fellBack: false,
        inputTokens: 0,
        outputTokens: 0,
        ...(seconds !== undefined ? { audioSeconds: seconds } : {}),
      };

      return { text: record.text, usage, provenance };
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isRetriableError(err)) {
        continue;
      }
      if (err instanceof IlmuProviderError) {
        throw err;
      }
      throw new IlmuProviderError("ilmu_http_0", "network_error");
    }
  }

  throw lastErr instanceof IlmuProviderError
    ? lastErr
    : new IlmuProviderError("ilmu_http_0", "request_failed");
}
