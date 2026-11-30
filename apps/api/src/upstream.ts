import {
  type CompletionRequest,
  completeWithRouting,
  type ProviderCapabilities,
  type Role,
  type RoleRouting,
  type ToolDef,
} from "@safemonth/ai";
import { createOpenRouterProvider } from "@safemonth/ai/server";
import type { UpstreamHandler } from "./llm";

const VALID_ROLES: readonly Role[] = [
  "reader",
  "agent",
  "constraints",
  "fees",
  "drafter",
];

function parseBoolFlag(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === "") return fallback;
  return raw.trim().toLowerCase() !== "false";
}

function readCapabilities(
  env: Readonly<Record<string, string | undefined>>,
): ProviderCapabilities {
  return {
    image: parseBoolFlag(env.OPENROUTER_CAP_IMAGE, true),
    jsonMode: parseBoolFlag(env.OPENROUTER_CAP_JSON, true),
    toolCalling: parseBoolFlag(env.OPENROUTER_CAP_TOOLS, true),
    temperature: parseBoolFlag(env.OPENROUTER_CAP_TEMP, true),
  };
}

function parseCompletionRequest(body: unknown): CompletionRequest | null {
  if (typeof body !== "object" || body === null) return null;
  const record = body as Record<string, unknown>;

  if (
    typeof record.role !== "string" ||
    !VALID_ROLES.includes(record.role as Role)
  ) {
    return null;
  }
  if (typeof record.system !== "string") return null;
  if (!Array.isArray(record.messages)) return null;

  const req: CompletionRequest = {
    role: record.role as Role,
    system: record.system,
    messages: record.messages as CompletionRequest["messages"],
  };
  if (Array.isArray(record.tools)) {
    req.tools = record.tools as ToolDef[];
  }
  if (typeof record.jsonSchema === "object" && record.jsonSchema !== null) {
    req.jsonSchema = record.jsonSchema as Record<string, unknown>;
  }
  if (typeof record.temperature === "number") {
    req.temperature = record.temperature;
  }
  return req;
}

function buildRoleRouting(
  env: Readonly<Record<string, string | undefined>>,
  apiKey: string,
  fetchImpl?: typeof fetch,
): RoleRouting | null {
  const defaultModel = env.OPENROUTER_MODEL?.trim() ?? "";
  const defaultFallback = env.OPENROUTER_FALLBACK_MODEL?.trim() ?? "";
  const baseUrl = env.OPENROUTER_BASE_URL?.trim() || undefined;
  const capabilities = readCapabilities(env);

  const routing = {} as RoleRouting;
  for (const role of VALID_ROLES) {
    const roleUpper = role.toUpperCase();
    const primaryModel =
      env[`OPENROUTER_MODEL_${roleUpper}`]?.trim() || defaultModel;
    if (!primaryModel) {
      return null;
    }

    const fallbackModel =
      env[`OPENROUTER_FALLBACK_MODEL_${roleUpper}`]?.trim() ||
      defaultFallback ||
      primaryModel;

    const primary = createOpenRouterProvider({
      apiKey,
      model: primaryModel,
      capabilities,
      ...(baseUrl ? { baseUrl } : {}),
      ...(fetchImpl ? { fetchImpl } : {}),
    });
    const fallback =
      fallbackModel === primaryModel
        ? primary
        : createOpenRouterProvider({
            apiKey,
            model: fallbackModel,
            capabilities,
            ...(baseUrl ? { baseUrl } : {}),
            ...(fetchImpl ? { fetchImpl } : {}),
          });

    routing[role] = { primary, fallback };
  }
  return routing;
}

/**
 * Create the server-side proxy upstream handler backed by OpenRouter.
 * Reads API keys and model names from server env only; returns 501 if unconfigured.
 */
export function createOpenRouterUpstream(
  env: Readonly<Record<string, string | undefined>> = process.env,
  fetchImpl?: typeof fetch,
): UpstreamHandler {
  return async ({ body }) => {
    const apiKey =
      env.OPENROUTER_API_KEY?.trim() || env.FALLBACK_API_KEY?.trim() || "";
    if (!apiKey) {
      return { status: 501, body: { error: "provider_not_configured" } };
    }

    const routing = buildRoleRouting(env, apiKey, fetchImpl);
    if (!routing) {
      return { status: 501, body: { error: "provider_not_configured" } };
    }

    const completionReq = parseCompletionRequest(body);
    if (!completionReq) {
      return { status: 400, body: { error: "invalid_request" } };
    }

    try {
      const routed = await completeWithRouting(completionReq, routing);
      return { status: 200, body: routed.response };
    } catch (err) {
      if (err instanceof Error && err.message === "not_configured") {
        return { status: 501, body: { error: "provider_not_configured" } };
      }
      return { status: 502, body: { error: "provider_error" } };
    }
  };
}
