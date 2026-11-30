import type {
  CompletionRequest,
  CompletionResponse,
  Message,
  Provider,
  ProviderCapabilities,
  ToolCall,
} from "../provider";

export interface OpenRouterConfig {
  apiKey: string;
  model: string;
  baseUrl?: string;
  capabilities?: Partial<ProviderCapabilities>;
  fetchImpl?: typeof fetch;
  siteUrl?: string;
  appName?: string;
}

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";

function mapMessageContent(
  content: string | import("../provider").MessagePart[],
): unknown {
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

/**
 * OpenRouter provider adapter (OpenAI-compatible chat completions).
 * All keys and model names are passed in explicitly; never reads process.env.
 */
export function createOpenRouterProvider(config: OpenRouterConfig): Provider {
  const capabilities: ProviderCapabilities = {
    image: config.capabilities?.image ?? true,
    jsonMode: config.capabilities?.jsonMode ?? true,
    toolCalling: config.capabilities?.toolCalling ?? true,
    temperature: config.capabilities?.temperature ?? true,
  };

  return {
    name: `openrouter:${config.model}`,
    providerId: "openrouter",
    model: config.model,
    capabilities,
    async complete(req: CompletionRequest): Promise<CompletionResponse> {
      if (!config.apiKey || !config.model) {
        throw new Error("not_configured");
      }

      const fetchFn = config.fetchImpl ?? globalThis.fetch;
      const baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, "");

      const payload: Record<string, unknown> = {
        model: config.model,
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

      const headers: Record<string, string> = {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      };
      if (config.siteUrl) headers["HTTP-Referer"] = config.siteUrl;
      if (config.appName) headers["X-Title"] = config.appName;

      const res = await fetchFn(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error(`OpenRouter HTTP ${res.status}`);
      }

      const json = (await res.json()) as {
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

      const msg = json.choices?.[0]?.message;
      const toolCalls: ToolCall[] | undefined = msg?.tool_calls?.map(
        (tc, idx) => ({
          id: tc.id ?? `call-${idx}`,
          name: tc.function?.name ?? "",
          arguments: tc.function?.arguments
            ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
            : {},
        }),
      );

      const out: CompletionResponse = {};
      if (typeof msg?.content === "string") {
        out.text = msg.content;
      }
      if (toolCalls && toolCalls.length > 0) {
        out.toolCalls = toolCalls;
      }
      if (json.usage) {
        const reasoningTokens =
          json.usage.completion_tokens_details?.reasoning_tokens;
        out.usage = {
          inputTokens: json.usage.prompt_tokens ?? 0,
          outputTokens: json.usage.completion_tokens ?? 0,
          ...(typeof reasoningTokens === "number" ? { reasoningTokens } : {}),
        };
      }
      return out;
    },
  };
}
