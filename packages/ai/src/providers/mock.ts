import type {
  CompletionRequest,
  CompletionResponse,
  Provider,
  ProviderCapabilities,
} from "../provider";

export interface MockProviderOptions {
  name?: string;
  model?: string;
  capabilities?: Partial<ProviderCapabilities>;
  responses?: CompletionResponse[];
  handler?: (req: CompletionRequest, index: number) => Promise<CompletionResponse>;
}

/** Deterministic mock provider for unit and evaluation tests. */
export function createMockProvider(opts: MockProviderOptions = {}): Provider {
  let callIndex = 0;

  return {
    name: opts.name ?? "mock",
    providerId: "mock",
    model: opts.model ?? opts.name ?? "mock",
    capabilities: {
      image: opts.capabilities?.image ?? true,
      jsonMode: opts.capabilities?.jsonMode ?? true,
      toolCalling: opts.capabilities?.toolCalling ?? true,
      temperature: opts.capabilities?.temperature ?? true,
    },
    async complete(req: CompletionRequest): Promise<CompletionResponse> {
      const idx = callIndex;
      callIndex += 1;

      if (opts.handler) {
        return opts.handler(req, idx);
      }
      const next = opts.responses?.[idx];
      if (!next) {
        throw new Error(`MockProvider exhausted at call ${idx}`);
      }
      return next;
    },
  };
}
