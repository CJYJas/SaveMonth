export type ModelRole =
  | "reader"
  | "agent"
  | "constraints"
  | "fees"
  | "drafter"
  | "transcribe";

export interface ModelCapabilities {
  image: boolean;
  jsonMode: boolean;
  toolCalling: boolean;
  temperature: boolean;
}

export type IlmuModelId =
  | "ilmu-vision-v1.3"
  | "ilmu-glm-5.3-flash"
  | "ilmu-glm-5.3"
  | "ilmu-mini-v3.3"
  | "ilmu-asr-v4.2";

export interface RoleModelSpec {
  primary: IlmuModelId;
  escalation?: IlmuModelId;
  fallbackAllowed: boolean;
}

export interface EstimatedModelPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  estimated: true;
  asOfDate: string;
}

/** Date of the estimated pricing table below; update after probing/billing checks. */
export const ESTIMATED_PRICE_TABLE_DATE = "2026-11-30";

/** Baseline unverified flags (all false) used prior to probe verification. */
export const UNVERIFIED_MODEL_CAPABILITIES: ModelCapabilities = {
  image: false,
  jsonMode: false,
  toolCalling: false,
  temperature: false,
};

/**
 * Per-model capability flags. Defaulted to `false` prior to probing;
 * populated from verified live `pnpm probe:ilmu` results (2026-11-30).
 */
export const MODEL_CAPABILITIES: Record<IlmuModelId, ModelCapabilities> = {
  "ilmu-vision-v1.3": {
    image: true,
    jsonMode: true,
    toolCalling: false,
    temperature: true,
  },
  "ilmu-glm-5.3-flash": {
    image: false,
    jsonMode: true,
    toolCalling: true,
    temperature: true,
  },
  "ilmu-glm-5.3": {
    image: false,
    jsonMode: true,
    toolCalling: true,
    temperature: true,
  },
  "ilmu-mini-v3.3": {
    image: false,
    jsonMode: true,
    toolCalling: true,
    temperature: true,
  },
  "ilmu-asr-v4.2": {
    image: false,
    jsonMode: false,
    toolCalling: false,
    temperature: false,
  },
};

/**
 * Single source of truth for per-role ILMU models and cascade allowance.
 * Model names live ONLY here, never inside orchestrator or proxy logic.
 */
/**
 * Primary model for text-only `reader` requests (no image attachment).
 * Image `reader` requests route to `ROLE_MODEL_CONFIG.reader.primary` (`ilmu-vision-v1.3`).
 */
export const READER_TEXT_PRIMARY_MODEL: IlmuModelId = "ilmu-glm-5.3-flash";

export const ROLE_MODEL_CONFIG: Record<ModelRole, RoleModelSpec> = {
  reader: {
    primary: "ilmu-vision-v1.3",
    fallbackAllowed: false,
  },
  agent: {
    primary: "ilmu-glm-5.3-flash",
    escalation: "ilmu-glm-5.3",
    fallbackAllowed: true,
  },
  constraints: {
    primary: "ilmu-mini-v3.3",
    escalation: "ilmu-glm-5.3-flash",
    fallbackAllowed: true,
  },
  fees: {
    primary: "ilmu-glm-5.3",
    fallbackAllowed: true,
  },
  drafter: {
    primary: "ilmu-glm-5.3-flash",
    escalation: "ilmu-glm-5.3",
    fallbackAllowed: true,
  },
  transcribe: {
    primary: "ilmu-asr-v4.2",
    fallbackAllowed: false,
  },
};

/**
 * Estimated per-token pricing table (USD per 1M tokens), labelled "estimated"
 * for offline eval bake-off cost comparisons.
 */
export const MODEL_PRICING: Record<string, EstimatedModelPricing> = {
  "ilmu-vision-v1.3": {
    inputPerMillionUsd: 0.4,
    outputPerMillionUsd: 1.2,
    estimated: true,
    asOfDate: ESTIMATED_PRICE_TABLE_DATE,
  },
  "ilmu-glm-5.3-flash": {
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
    estimated: true,
    asOfDate: ESTIMATED_PRICE_TABLE_DATE,
  },
  "ilmu-glm-5.3": {
    inputPerMillionUsd: 0.6,
    outputPerMillionUsd: 2.2,
    estimated: true,
    asOfDate: ESTIMATED_PRICE_TABLE_DATE,
  },
  "ilmu-mini-v3.3": {
    inputPerMillionUsd: 0.1,
    outputPerMillionUsd: 0.4,
    estimated: true,
    asOfDate: ESTIMATED_PRICE_TABLE_DATE,
  },
  "ilmu-asr-v4.2": {
    inputPerMillionUsd: 0.2,
    outputPerMillionUsd: 0.2,
    estimated: true,
    asOfDate: ESTIMATED_PRICE_TABLE_DATE,
  },
  fallback: {
    inputPerMillionUsd: 0.8,
    outputPerMillionUsd: 2.4,
    estimated: true,
    asOfDate: ESTIMATED_PRICE_TABLE_DATE,
  },
};

export function getModelPricing(model: string): EstimatedModelPricing {
  return (
    MODEL_PRICING[model] ??
    MODEL_PRICING.fallback ?? {
      inputPerMillionUsd: 0.8,
      outputPerMillionUsd: 2.4,
      estimated: true,
      asOfDate: ESTIMATED_PRICE_TABLE_DATE,
    }
  );
}
