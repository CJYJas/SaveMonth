export type Role = "reader" | "agent" | "constraints" | "fees" | "drafter";

export type MessagePart =
  | { type: "text"; text: string }
  | { type: "image_url"; imageUrl: string };

export type Message =
  | { role: "user"; content: string | MessagePart[] }
  | {
      role: "assistant";
      content: string | MessagePart[];
      toolCalls?: ToolCall[];
    }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ProviderCapabilities {
  image: boolean;
  jsonMode: boolean;
  toolCalling: boolean;
  temperature: boolean;
}

export interface CompletionRequest {
  role: Role;
  system: string;
  messages: Message[];
  tools?: ToolDef[];
  jsonSchema?: Record<string, unknown>;
  temperature?: number;
}

export interface CompletionResponse {
  text?: string;
  toolCalls?: ToolCall[];
}

export interface Provider {
  name: string;
  capabilities: ProviderCapabilities;
  complete(req: CompletionRequest): Promise<CompletionResponse>;
}

export interface RoleRoute {
  primary: Provider;
  fallback: Provider;
}

export type RoleRouting = Record<Role, RoleRoute>;

export interface RoutedCompletionResult {
  response: CompletionResponse;
  provider: Provider;
}

function requestNeedsImage(req: CompletionRequest): boolean {
  return req.messages.some(
    (msg) =>
      Array.isArray(msg.content) &&
      msg.content.some((part) => part.type === "image_url"),
  );
}

/** Check whether a provider satisfies the hard capabilities needed by `req`. */
export function hasRequiredCapabilities(
  provider: Provider,
  req: CompletionRequest,
): boolean {
  if (requestNeedsImage(req) && !provider.capabilities.image) {
    return false;
  }
  if (req.jsonSchema && !provider.capabilities.jsonMode) {
    return false;
  }
  if (req.tools && req.tools.length > 0 && !provider.capabilities.toolCalling) {
    return false;
  }
  return true;
}

/**
 * Route a completion request through the role's primary provider with one retry,
 * falling back to the role's fallback provider on missing capability or error.
 */
export async function completeWithRouting(
  req: CompletionRequest,
  routing: RoleRouting,
): Promise<RoutedCompletionResult> {
  const { primary, fallback } = routing[req.role];

  if (!hasRequiredCapabilities(primary, req)) {
    if (!hasRequiredCapabilities(fallback, req)) {
      throw new Error(`No capable provider configured for role "${req.role}"`);
    }
    const response = await fallback.complete(req);
    return { response, provider: fallback };
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await primary.complete(req);
      return { response, provider: primary };
    } catch (err) {
      lastError = err;
    }
  }

  if (fallback !== primary && hasRequiredCapabilities(fallback, req)) {
    const response = await fallback.complete(req);
    return { response, provider: fallback };
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Provider call failed");
}
