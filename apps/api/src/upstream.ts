import {
  type CascadeTier,
  type CompletionRequest,
  completeWithCascade,
  completeWithRouting,
  type CompletionRole,
  type Provider,
  type ProviderCapabilities,
  ROLE_MODEL_CONFIG,
  MODEL_CAPABILITIES,
  READER_TEXT_PRIMARY_MODEL,
  type RoleRouting,
  type ToolDef,
} from "@safemonth/ai";
import {
  createIlmuProvider,
  createOpenRouterProvider,
  IlmuProviderError,
  transcribeWithIlmu,
} from "@safemonth/ai/server";
import type { UpstreamHandler } from "./llm";

const VALID_COMPLETION_ROLES: readonly CompletionRole[] = [
  "reader",
  "agent",
  "constraints",
  "fees",
  "drafter",
];

const VALID_TIERS = new Set<CascadeTier>(["primary", "escalation", "fallback"]);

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
    !VALID_COMPLETION_ROLES.includes(record.role as CompletionRole)
  ) {
    return null;
  }
  if (typeof record.system !== "string") return null;
  if (!Array.isArray(record.messages)) return null;

  const req: CompletionRequest = {
    role: record.role as CompletionRole,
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
  if (
    typeof record.cascadeTier === "string" &&
    VALID_TIERS.has(record.cascadeTier as CascadeTier)
  ) {
    req.cascadeTier = record.cascadeTier as CascadeTier;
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
  for (const role of VALID_COMPLETION_ROLES) {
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

export interface LlmUpstreamFactories {
  createIlmuModelProvider?: (opts: {
    apiKey: string;
    baseUrl: string;
    model: string;
    capabilities: ProviderCapabilities;
    fetchImpl?: typeof fetch;
  }) => Provider;
  createOpenRouterModelProvider?: (opts: {
    apiKey: string;
    model: string;
    baseUrl?: string;
    capabilities?: Partial<ProviderCapabilities>;
    fetchImpl?: typeof fetch;
  }) => Provider;
  transcribeAudio?: typeof transcribeWithIlmu;
}

interface ParsedTranscribePayload {
  audio: Uint8Array;
  mimeType?: string;
  filename?: string;
  language?: string;
}

function parseTranscribeRequest(body: unknown): ParsedTranscribePayload | null {
  if (typeof body !== "object" || body === null) return null;
  const rec = body as Record<string, unknown>;
  if (rec.role !== "transcribe") return null;
  if (typeof rec.audioBase64 !== "string" || !rec.audioBase64.trim()) {
    return null;
  }
  const cleanB64 = rec.audioBase64.trim();
  const decoded = Buffer.from(cleanB64, "base64");
  if (decoded.byteLength === 0) {
    return null;
  }
  return {
    audio: new Uint8Array(decoded),
    ...(typeof rec.mimeType === "string" && rec.mimeType.trim()
      ? { mimeType: rec.mimeType.trim() }
      : {}),
    ...(typeof rec.filename === "string" && rec.filename.trim()
      ? { filename: rec.filename.trim() }
      : {}),
    ...(typeof rec.language === "string" && rec.language.trim()
      ? { language: rec.language.trim() }
      : {}),
  };
}

/**
 * Create the primary ILMU-first proxy upstream using `models.config.ts` and `completeWithCascade`.
 * OpenRouter fallback is OFF by default (`ALLOW_FALLBACK=false`) and permanently disabled for `reader`.
 */
export function createLlmUpstream(
  env: Readonly<Record<string, string | undefined>> = process.env,
  fetchImpl?: typeof fetch,
  factories: LlmUpstreamFactories = {},
): UpstreamHandler {
  return async ({ body }) => {
    const ilmuApiKey = env.ILMU_API_KEY?.trim() ?? "";
    const ilmuBaseUrl = env.ILMU_API_URL?.trim() ?? "";
    if (!ilmuApiKey || !ilmuBaseUrl) {
      return { status: 501, body: { error: "provider_not_configured" } };
    }

    if (
      typeof body === "object" &&
      body !== null &&
      (body as Record<string, unknown>).role === "transcribe"
    ) {
      const transcribeReq = parseTranscribeRequest(body);
      if (!transcribeReq) {
        return { status: 400, body: { error: "invalid_request" } };
      }
      const spec = ROLE_MODEL_CONFIG.transcribe;
      const runTranscribe = factories.transcribeAudio ?? transcribeWithIlmu;
      try {
        const res = await runTranscribe({
          apiKey: ilmuApiKey,
          baseUrl: ilmuBaseUrl,
          model: spec.primary,
          audio: transcribeReq.audio,
          ...(transcribeReq.mimeType
            ? { mimeType: transcribeReq.mimeType }
            : {}),
          ...(transcribeReq.filename
            ? { filename: transcribeReq.filename }
            : {}),
          ...(transcribeReq.language
            ? { language: transcribeReq.language }
            : {}),
          ...(fetchImpl ? { fetchImpl } : {}),
        });
        return {
          status: 200,
          body: {
            text: res.text,
            usage: res.usage,
            provenance: res.provenance,
          },
        };
      } catch (err) {
        if (err instanceof IlmuProviderError) {
          if (err.code === "not_configured") {
            return { status: 501, body: { error: "provider_not_configured" } };
          }
          if (err.code === "ilmu_audio_too_large") {
            return { status: 413, body: { error: "audio_too_large" } };
          }
        }
        return { status: 502, body: { error: "provider_error" } };
      }
    }

    const completionReq = parseCompletionRequest(body);
    if (!completionReq) {
      return { status: 400, body: { error: "invalid_request" } };
    }

    const allowFallback =
      env.ALLOW_FALLBACK?.trim().toLowerCase() === "true";
    const openRouterKey = env.OPENROUTER_API_KEY?.trim() ?? "";
    const openRouterModel = env.OPENROUTER_MODEL?.trim() ?? "";
    const openRouterBaseUrl = env.OPENROUTER_BASE_URL?.trim() || undefined;
    const buildOpenRouter =
      factories.createOpenRouterModelProvider ?? createOpenRouterProvider;
    const buildIlmu =
      factories.createIlmuModelProvider ??
      ((opts) =>
        createIlmuProvider({
          apiKey: opts.apiKey,
          baseUrl: opts.baseUrl,
          model: opts.model,
          capabilities: opts.capabilities,
          maxRetries: 0, // completeWithCascade owns the single retry + quota accounting
          ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
        }));

function hasImageAttachment(req: CompletionRequest): boolean {
  return req.messages.some(
    (msg) =>
      Array.isArray(msg.content) &&
      msg.content.some((part) => part.type === "image_url"),
  );
}

    const routing = {} as RoleRouting;
    const isTextOnlyRequest = !hasImageAttachment(completionReq);
    for (const role of VALID_COMPLETION_ROLES) {
      const spec = ROLE_MODEL_CONFIG[role];
      const primaryModel =
        role === "reader" && role === completionReq.role && isTextOnlyRequest
          ? READER_TEXT_PRIMARY_MODEL
          : spec.primary;
      const primaryCaps = MODEL_CAPABILITIES[primaryModel] ?? {
        image: false,
        jsonMode: false,
        toolCalling: false,
        temperature: false,
      };
      const primary = buildIlmu({
        apiKey: ilmuApiKey,
        baseUrl: ilmuBaseUrl,
        model: primaryModel,
        capabilities: primaryCaps,
        ...(fetchImpl ? { fetchImpl } : {}),
      });

      const escalation = spec.escalation
        ? buildIlmu({
            apiKey: ilmuApiKey,
            baseUrl: ilmuBaseUrl,
            model: spec.escalation,
            capabilities: MODEL_CAPABILITIES[spec.escalation] ?? {
              image: false,
              jsonMode: false,
              toolCalling: false,
              temperature: false,
            },
            ...(fetchImpl ? { fetchImpl } : {}),
          })
        : undefined;

      const fallback =
        allowFallback &&
        spec.fallbackAllowed &&
        openRouterKey &&
        openRouterModel
          ? buildOpenRouter({
              apiKey: openRouterKey,
              model: openRouterModel,
              ...(openRouterBaseUrl ? { baseUrl: openRouterBaseUrl } : {}),
              ...(fetchImpl ? { fetchImpl } : {}),
            })
          : undefined;

      routing[role] = {
        primary,
        ...(escalation ? { escalation } : {}),
        ...(fallback ? { fallback } : {}),
        fallbackAllowed: spec.fallbackAllowed,
      };
    }

    try {
      const routed = await completeWithCascade(completionReq, routing, {
        allowFallback,
      });
      return {
        status: 200,
        body: {
          ...routed.response,
          provenance: routed.provenance,
          ...(allowFallback ? { fallbackEnabled: true } : {}),
        },
      };
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === "not_configured") {
          return { status: 501, body: { error: "provider_not_configured" } };
        }
        if (err.message.toLowerCase().startsWith("capability not verified")) {
          return { status: 501, body: { error: "capability_not_verified" } };
        }
      }
      return { status: 502, body: { error: "provider_error" } };
    }
  };
}
