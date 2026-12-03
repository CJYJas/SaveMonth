export {
  completeWithCascade,
  completeWithRouting,
  getMissingCapability,
  hasNextCascadeTier,
  hasRequiredCapabilities,
  isFallbackPermitted,
  mergeProvenance,
  type CascadeOptions,
  type CascadeTier,
  type CompletionProvenance,
  type CompletionRequest,
  type CompletionResponse,
  type CompletionRole,
  type Message,
  type MessagePart,
  type Provider,
  type ProviderCapabilities,
  type Role,
  type RoleRoute,
  type RoleRouting,
  type RoutedCompletionResult,
  type TokenUsage,
  type ToolCall,
  type ToolDef,
} from "./provider";

export {
  ESTIMATED_PRICE_TABLE_DATE,
  getModelPricing,
  MODEL_CAPABILITIES,
  MODEL_PRICING,
  READER_TEXT_PRIMARY_MODEL,
  ROLE_MODEL_CONFIG,
  UNVERIFIED_MODEL_CAPABILITIES,
  type EstimatedModelPricing,
  type IlmuModelId,
  type ModelCapabilities,
  type ModelRole,
  type RoleModelSpec,
} from "./models.config";

export {
  createMockProvider,
  type MockProviderOptions,
} from "./providers/mock";

export {
  createProxyProvider,
  transcribeAudioViaProxy,
  type ProxyProviderConfig,
  type ProxyTranscribeInput,
  type ProxyTranscribeResult,
} from "./providers/proxy";

export {
  INTENT_JSON_SCHEMA,
  INTENT_PROMPT_VERSION,
  INTENT_SYSTEM_PROMPT,
} from "./prompts/intent";

export {
  answerIntentQuestion,
  intentToPlanDraft,
  intentToPurchase,
  nextIntentQuestion,
  parseIntent,
  parseSpokenNumberWords,
  type IntentField,
  type IntentKind,
  type IntentQuestion,
  type ParsedIntent,
  type ParsedIntentFields,
  type ParseIntentRequest,
} from "./intent";
export {
  BATCH_START_MONTH_PROMPT,
  canConfirmAllBatchPlans,
  confirmBatchStartMonth,
  MAX_BATCH_INTENT_ITEMS,
  parseIntents,
  plansToPreviewPlans,
  type ParseIntentsResult,
} from "./intents";

export {
  READER_JSON_SCHEMA,
  READER_PROMPT_VERSION,
  READER_SYSTEM_PROMPT,
} from "./prompts/reader";

export {
  answerReaderQuestion,
  computeVoiImpact,
  extractPlan,
  hasExtractedCoreValues,
  type ExtractPlanRequest,
  type ExtractPlanResult,
  type FieldConfidence,
  type PlanDraft,
  type PlanDraftValues,
  type ReaderFieldKey,
  type ReaderQuestion,
  type ReaderSession,
} from "./reader";
export {
  answerBatchReaderQuestion,
  batchScreenshotsToPreviewPlans,
  canConfirmAllBatchScreenshots,
  estimateBatchVisionCalls,
  extractPlanBatch,
  flagBatchDuplicates,
  getNextBatchQuestion,
  MAX_MULTI_SCREENSHOTS,
  MAX_SCREENSHOT_CONCURRENCY,
  VISION_CALLS_PER_IMAGE,
  type BatchDuplicateMatch,
  type BatchQuestionTarget,
  type BatchScreenshotItem,
  type ExtractPlanBatchRequest,
  type ExtractPlanBatchResult,
  type ScreenshotInputItem,
  type ScreenshotStatus,
} from "./readerBatch";

export {
  AGENT_PROMPT_VERSION,
  AGENT_SYSTEM_PROMPT,
  buildAgentSystemPrefix,
} from "./prompts/agent";

export {
  CONSTRAINTS_JSON_SCHEMA,
  CONSTRAINTS_PROMPT_VERSION,
  CONSTRAINTS_SYSTEM_PROMPT,
} from "./prompts/constraints";

export {
  parseConstraints,
  type ParseConstraintsRequest,
  type ParseConstraintsResult,
} from "./constraints";

export {
  buildFixTemplateExplanation,
  buildWhatIfTemplateExplanation,
  formatSenToRM,
  verifyExplanationGrounding,
  type GroundingResult,
} from "./validators/grounding";

export {
  buildLocaleMonthTables,
  matchLocaleMonth,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "./validators/localeMonths";

export {
  buildOutputLanguageSuffix,
  detectLanguageFromText,
  isOutputLanguage,
  resolveOutputLanguage,
  type OutputLanguage,
} from "./validators/language";

export {
  AgentActionSchema,
  FIX_RED_MONTH_TOOLS,
  runFixRedMonthAgent,
  runWhatIfAgent,
  WHAT_IF_TOOLS,
  type AgentAction,
  type AgentToolProtocol,
  type FixRedMonthRequest,
  type FixRedMonthResult,
  type RejectedCandidate,
  type VerifiedFix,
  type WhatIfRequest,
  type WhatIfResult,
} from "./agent";

export {
  FEES_JSON_SCHEMA,
  FEES_PROMPT_VERSION,
  FEES_SYSTEM_PROMPT,
} from "./prompts/fees";

export {
  analyzeFees,
  verifyFeeItems,
  type AnalyzeFeesRequest,
  type FeeAnalysisResult,
  type FeeKnowledgeEntry,
  type RawFeeItem,
  type RejectedFee,
  type VerifiedFee,
} from "./fees";

export {
  DRAFTER_PROMPT_VERSION,
  DRAFTER_SYSTEM_PROMPT,
} from "./prompts/drafter";

export {
  buildHardshipTemplate,
  draftHardshipLetter,
  type DraftHardshipRequest,
  type DraftHardshipResult,
} from "./drafter";

export {
  buildBehindLetterTemplate,
  draftBehindLetter,
  type DraftBehindLetterRequest,
} from "./behind";

export {
  buildBriefingTemplateNote,
  draftBriefingNote,
  type DraftBriefingNoteRequest,
  type DraftBriefingNoteResult,
} from "./briefing";

export {
  WISHLIST_JSON_SCHEMA,
  WISHLIST_PROMPT_VERSION,
  WISHLIST_SYSTEM_PROMPT,
} from "./prompts/wishlist";

export {
  buildWishlistTemplateNote,
  draftWishlistNote,
  MAX_WISHLIST_PARSED_ITEMS,
  parseWishlist,
  type DraftWishlistNoteRequest,
  type DraftWishlistNoteResult,
  type ParsedWishlistItem,
  type ParseWishlistRequest,
  type ParseWishlistResult,
} from "./wishlistParser";
