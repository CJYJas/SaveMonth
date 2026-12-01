import type {
  CompletionProvenance,
  CompletionRequest,
  CompletionResponse,
  Provider,
  ProviderCapabilities,
  TokenUsage,
  ToolCall,
} from "../provider";

export interface ProxyProviderConfig {
  endpoint?: string;
  getToken: () => Promise<string | null>;
  capabilities?: Partial<ProviderCapabilities>;
  fetchImpl?: typeof fetch;
  name?: string;
  onFallbackEnabled?: (enabled: boolean) => void;
}

/**
 * Browser-safe Provider that forwards completion requests to `/api/llm`
 * using the user's Clerk session token. Never holds API keys.
 */
export function createProxyProvider(config: ProxyProviderConfig): Provider {
  const endpoint = config.endpoint ?? "/api/llm";
  const capabilities: ProviderCapabilities = {
    image: config.capabilities?.image ?? true,
    jsonMode: config.capabilities?.jsonMode ?? true,
    toolCalling: config.capabilities?.toolCalling ?? true,
    temperature: config.capabilities?.temperature ?? true,
  };

  return {
    name: config.name ?? "proxy",
    isProxy: true,
    capabilities,
    async complete(req: CompletionRequest): Promise<CompletionResponse> {
      const token = await config.getToken();
      if (!token) {
        throw new Error("not_authenticated");
      }

      const fetchFn = config.fetchImpl ?? globalThis.fetch;
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          role: req.role,
          system: req.system,
          messages: req.messages,
          tools: req.tools,
          jsonSchema: req.jsonSchema,
          temperature: req.temperature,
          ...(req.cascadeTier ? { cascadeTier: req.cascadeTier } : {}),
        }),
      });

      let payload: unknown;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }

      if (!res.ok) {
        const errCode =
          typeof payload === "object" &&
          payload !== null &&
          typeof (payload as Record<string, unknown>).error === "string"
            ? ((payload as Record<string, unknown>).error as string)
            : `proxy_http_${res.status}`;
        throw new Error(errCode);
      }

      if (typeof payload !== "object" || payload === null) {
        return {};
      }
      const record = payload as Record<string, unknown>;
      if (typeof record.fallbackEnabled === "boolean") {
        config.onFallbackEnabled?.(record.fallbackEnabled);
      }

      const out: CompletionResponse = {};
      if (typeof record.text === "string") {
        out.text = record.text;
      }
      if (Array.isArray(record.toolCalls)) {
        out.toolCalls = record.toolCalls as ToolCall[];
      }
      if (typeof record.usage === "object" && record.usage !== null) {
        out.usage = record.usage as TokenUsage;
      }
      if (typeof record.provenance === "object" && record.provenance !== null) {
        out.provenance = record.provenance as CompletionProvenance;
      }
      return out;
    },
  };
}

export interface ProxyTranscribeInput {
  audioBase64: string;
  mimeType?: string;
  filename?: string;
  language?: string;
}

export interface ProxyTranscribeResult {
  text: string;
  usage?: TokenUsage;
  provenance?: CompletionProvenance;
}

/**
 * Browser-safe audio transcription helper forwarding `role: "transcribe"` to `/api/llm`.
 * Enforces Clerk auth + quota on the proxy and never falls back to OpenRouter.
 */
export async function transcribeAudioViaProxy(
  config: Pick<ProxyProviderConfig, "endpoint" | "getToken" | "fetchImpl">,
  input: ProxyTranscribeInput,
): Promise<ProxyTranscribeResult> {
  const token = await config.getToken();
  if (!token) {
    throw new Error("not_authenticated");
  }

  const endpoint = config.endpoint ?? "/api/llm";
  const fetchFn = config.fetchImpl ?? globalThis.fetch;
  const res = await fetchFn(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      role: "transcribe",
      audioBase64: input.audioBase64,
      ...(input.mimeType ? { mimeType: input.mimeType } : {}),
      ...(input.filename ? { filename: input.filename } : {}),
      ...(input.language ? { language: input.language } : {}),
    }),
  });

  let payload: unknown;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const errCode =
      typeof payload === "object" &&
      payload !== null &&
      typeof (payload as Record<string, unknown>).error === "string"
        ? ((payload as Record<string, unknown>).error as string)
        : `proxy_http_${res.status}`;
    throw new Error(errCode);
  }

  const rec = (payload ?? {}) as Record<string, unknown>;
  return {
    text: typeof rec.text === "string" ? rec.text : "",
    ...(typeof rec.usage === "object" && rec.usage !== null
      ? { usage: rec.usage as TokenUsage }
      : {}),
    ...(typeof rec.provenance === "object" && rec.provenance !== null
      ? { provenance: rec.provenance as CompletionProvenance }
      : {}),
  };
}
