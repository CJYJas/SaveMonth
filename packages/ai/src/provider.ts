import { ROLE_MODEL_CONFIG } from "./models.config";

export type CompletionRole =
  | "reader"
  | "agent"
  | "constraints"
  | "fees"
  | "drafter";

export type Role = CompletionRole | "transcribe";

export type CascadeTier = "primary" | "escalation" | "fallback";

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

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  audioSeconds?: number;
}

export interface CompletionProvenance {
  role: Role;
  provider: string;
  model: string;
  escalated: boolean;
  fellBack: boolean;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  audioSeconds?: number;
}

export interface CompletionRequest {
  role: Role;
  system: string;
  messages: Message[];
  tools?: ToolDef[];
  jsonSchema?: Record<string, unknown>;
  temperature?: number;
  cascadeTier?: CascadeTier;
}

export interface CompletionResponse {
  text?: string;
  toolCalls?: ToolCall[];
  usage?: TokenUsage;
  provenance?: CompletionProvenance;
}

export interface Provider {
  name: string;
  providerId?: string;
  model?: string;
  isProxy?: boolean;
  capabilities: ProviderCapabilities;
  complete(req: CompletionRequest): Promise<CompletionResponse>;
}

export interface RoleRoute {
  primary: Provider;
  escalation?: Provider;
  fallback?: Provider;
  fallbackAllowed?: boolean;
}

export type RoleRouting = Record<CompletionRole, RoleRoute> & {
  transcribe?: RoleRoute;
};

export interface RoutedCompletionResult {
  response: CompletionResponse;
  provider: Provider;
  provenance: CompletionProvenance;
}

export interface CascadeOptions {
  allowFallback?: boolean;
  startTier?: CascadeTier;
  onBeforeCall?: () => void;
}

function requestNeedsImage(req: CompletionRequest): boolean {
  return req.messages.some(
    (msg) =>
      Array.isArray(msg.content) &&
      msg.content.some((part) => part.type === "image_url"),
  );
}

/** Return the first missing hard capability name, or null if satisfied. */
export function getMissingCapability(
  provider: Provider,
  req: CompletionRequest,
): keyof ProviderCapabilities | null {
  if (requestNeedsImage(req) && !provider.capabilities.image) {
    return "image";
  }
  if (req.jsonSchema && !provider.capabilities.jsonMode) {
    return "jsonMode";
  }
  if (req.tools && req.tools.length > 0 && !provider.capabilities.toolCalling) {
    return "toolCalling";
  }
  return null;
}

/** Check whether a provider satisfies the hard capabilities needed by `req`. */
export function hasRequiredCapabilities(
  provider: Provider,
  req: CompletionRequest,
): boolean {
  return getMissingCapability(provider, req) === null;
}

function resolveProviderMetadata(provider: Provider): {
  provider: string;
  model: string;
} {
  if (provider.providerId) {
    return {
      provider: provider.providerId,
      model: provider.model ?? provider.name,
    };
  }
  const colonIdx = provider.name.indexOf(":");
  if (colonIdx > 0) {
    return {
      provider: provider.name.slice(0, colonIdx),
      model: provider.model ?? provider.name.slice(colonIdx + 1),
    };
  }
  return {
    provider: provider.name,
    model: provider.model ?? provider.name,
  };
}

/** Merge multiple provenance entries across retries/turns of the same role. */
export function mergeProvenance(
  existing: CompletionProvenance | undefined,
  next: CompletionProvenance,
): CompletionProvenance {
  if (!existing) {
    return { ...next };
  }
  const totalReasoning =
    (existing.reasoningTokens ?? 0) + (next.reasoningTokens ?? 0);
  return {
    role: next.role,
    provider: next.provider,
    model: next.model,
    escalated: existing.escalated || next.escalated,
    fellBack: existing.fellBack || next.fellBack,
    inputTokens: existing.inputTokens + next.inputTokens,
    outputTokens: existing.outputTokens + next.outputTokens,
    ...(totalReasoning > 0 ? { reasoningTokens: totalReasoning } : {}),
  };
}

export function isFallbackPermitted(
  role: Role,
  route: RoleRoute,
  allowFallback = false,
): boolean {
  if (!allowFallback) return false;
  if (!ROLE_MODEL_CONFIG[role].fallbackAllowed) return false;
  if (route.fallbackAllowed === false) return false;
  return Boolean(
    route.fallback &&
      route.fallback !== route.primary &&
      route.fallback !== route.escalation,
  );
}

export function hasNextCascadeTier(
  role: Role,
  routing: RoleRouting,
  currentTier: CascadeTier,
  allowFallback = false,
): CascadeTier | null {
  const route = routing[role];
  if (!route) return null;
  if (currentTier === "primary") {
    if (route.escalation && route.escalation !== route.primary) {
      return "escalation";
    }
    if (isFallbackPermitted(role, route, allowFallback)) {
      return "fallback";
    }
    return null;
  }
  if (currentTier === "escalation") {
    if (isFallbackPermitted(role, route, allowFallback)) {
      return "fallback";
    }
    return null;
  }
  return null;
}

/**
 * Policy-enforcing cascade router:
 * 1. Validates required capabilities explicitly ("capability not verified" on unverified flags; never silent skip).
 * 2. Retries primary once -> escalation (if configured) -> fallback (only if allowed by registry AND allowFallback=true).
 * 3. `reader` and `transcribe` NEVER fall back to OpenRouter.
 * 4. Records metadata-only provenance (`role, provider, model, escalated, fellBack, tokens`).
 */
export async function completeWithCascade(
  req: CompletionRequest,
  routing: RoleRouting,
  options: CascadeOptions = {},
): Promise<RoutedCompletionResult> {
  const route = routing[req.role];
  if (!route) {
    throw new Error(`No provider route configured for role "${req.role}"`);
  }

  const startTier = options.startTier ?? req.cascadeTier ?? "primary";
  const canFallback = isFallbackPermitted(
    req.role,
    route,
    options.allowFallback ?? false,
  );

  const stages: Array<{
    tier: CascadeTier;
    provider: Provider;
    maxAttempts: number;
  }> = [];

  if (startTier === "primary") {
    stages.push({
      tier: "primary",
      provider: route.primary,
      // Server handles transport retry & transport cascade for proxy providers; browser must not double-send HTTP calls.
      maxAttempts: route.primary.isProxy ? 1 : 2,
    });
    if (
      !route.primary.isProxy &&
      route.escalation &&
      route.escalation !== route.primary
    ) {
      stages.push({
        tier: "escalation",
        provider: route.escalation,
        maxAttempts: 1,
      });
    }
    if (!route.primary.isProxy && canFallback && route.fallback) {
      stages.push({
        tier: "fallback",
        provider: route.fallback,
        maxAttempts: 1,
      });
    }
  } else if (startTier === "escalation") {
    if (route.escalation) {
      stages.push({
        tier: "escalation",
        provider: route.escalation,
        maxAttempts: 1,
      });
    }
    if (!route.escalation?.isProxy && canFallback && route.fallback) {
      stages.push({
        tier: "fallback",
        provider: route.fallback,
        maxAttempts: 1,
      });
    }
  } else if (startTier === "fallback" && canFallback && route.fallback) {
    stages.push({
      tier: "fallback",
      provider: route.fallback,
      maxAttempts: 1,
    });
  }

  if (stages.length === 0) {
    throw new Error(
      `No permitted provider tier "${startTier}" configured for role "${req.role}"`,
    );
  }

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalReasoningTokens = 0;
  let escalated = startTier !== "primary";
  let fellBack = startTier === "fallback";
  let lastError: unknown;

  for (const stage of stages) {
    const missingCap = getMissingCapability(stage.provider, req);
    if (missingCap) {
      throw new Error(
        `capability not verified: provider "${stage.provider.name}" lacks ${missingCap} for role "${req.role}"`,
      );
    }

    if (stage.tier === "escalation") {
      escalated = true;
    } else if (stage.tier === "fallback") {
      fellBack = true;
    }

    for (let attempt = 0; attempt < stage.maxAttempts; attempt += 1) {
      options.onBeforeCall?.();
      try {
        const response = await stage.provider.complete({
          ...req,
          cascadeTier: stage.tier,
        });
        totalInputTokens += response.usage?.inputTokens ?? 0;
        totalOutputTokens += response.usage?.outputTokens ?? 0;
        totalReasoningTokens += response.usage?.reasoningTokens ?? 0;

        // If a proxy provider already returned authoritative server provenance, preserve its provider/model.
        const serverProv = response.provenance;
        const meta = serverProv
          ? { provider: serverProv.provider, model: serverProv.model }
          : resolveProviderMetadata(stage.provider);

        const provenance: CompletionProvenance = {
          role: req.role,
          provider: meta.provider,
          model: meta.model,
          escalated: serverProv ? serverProv.escalated || escalated : escalated,
          fellBack: serverProv ? serverProv.fellBack || fellBack : fellBack,
          inputTokens:
            serverProv && serverProv.inputTokens > 0
              ? serverProv.inputTokens
              : totalInputTokens,
          outputTokens:
            serverProv && serverProv.outputTokens > 0
              ? serverProv.outputTokens
              : totalOutputTokens,
          ...(serverProv?.reasoningTokens !== undefined ||
          totalReasoningTokens > 0
            ? {
                reasoningTokens:
                  serverProv?.reasoningTokens ?? totalReasoningTokens,
              }
            : {}),
        };

        return { response, provider: stage.provider, provenance };
      } catch (err) {
        lastError = err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Provider call failed");
}

/**
 * Legacy Slice-6 routing helper preserved for backward compatibility with SLICE-06 tests.
 */
export async function completeWithRouting(
  req: CompletionRequest,
  routing: RoleRouting,
): Promise<RoutedCompletionResult> {
  const route = routing[req.role];
  if (!route) {
    throw new Error(`No provider route configured for role "${req.role}"`);
  }
  const { primary, fallback } = route;

  if (!hasRequiredCapabilities(primary, req)) {
    if (!fallback || !hasRequiredCapabilities(fallback, req)) {
      throw new Error(`No capable provider configured for role "${req.role}"`);
    }
    const response = await fallback.complete(req);
    const meta = resolveProviderMetadata(fallback);
    return {
      response,
      provider: fallback,
      provenance: {
        role: req.role,
        provider: meta.provider,
        model: meta.model,
        escalated: false,
        fellBack: true,
        inputTokens: response.usage?.inputTokens ?? 0,
        outputTokens: response.usage?.outputTokens ?? 0,
        ...(response.usage?.reasoningTokens !== undefined
          ? { reasoningTokens: response.usage.reasoningTokens }
          : {}),
      },
    };
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await primary.complete(req);
      const meta = resolveProviderMetadata(primary);
      return {
        response,
        provider: primary,
        provenance: {
          role: req.role,
          provider: meta.provider,
          model: meta.model,
          escalated: false,
          fellBack: false,
          inputTokens: response.usage?.inputTokens ?? 0,
          outputTokens: response.usage?.outputTokens ?? 0,
          ...(response.usage?.reasoningTokens !== undefined
            ? { reasoningTokens: response.usage.reasoningTokens }
            : {}),
        },
      };
    } catch (err) {
      lastError = err;
    }
  }

  if (fallback && fallback !== primary && hasRequiredCapabilities(fallback, req)) {
    const response = await fallback.complete(req);
    const meta = resolveProviderMetadata(fallback);
    return {
      response,
      provider: fallback,
      provenance: {
        role: req.role,
        provider: meta.provider,
        model: meta.model,
        escalated: false,
        fellBack: true,
        inputTokens: response.usage?.inputTokens ?? 0,
        outputTokens: response.usage?.outputTokens ?? 0,
        ...(response.usage?.reasoningTokens !== undefined
          ? { reasoningTokens: response.usage.reasoningTokens }
          : {}),
      },
    };
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Provider call failed");
}
