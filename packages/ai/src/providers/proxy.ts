import type {
  CompletionRequest,
  CompletionResponse,
  Provider,
  ProviderCapabilities,
  ToolCall,
} from "../provider";

export interface ProxyProviderConfig {
  endpoint?: string;
  getToken: () => Promise<string | null>;
  capabilities?: Partial<ProviderCapabilities>;
  fetchImpl?: typeof fetch;
  name?: string;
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
      const out: CompletionResponse = {};
      if (typeof record.text === "string") {
        out.text = record.text;
      }
      if (Array.isArray(record.toolCalls)) {
        out.toolCalls = record.toolCalls as ToolCall[];
      }
      return out;
    },
  };
}
