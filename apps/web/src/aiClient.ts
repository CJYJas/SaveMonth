import {
  createProxyProvider,
  type ProxyProviderConfig,
  ROLE_MODEL_CONFIG,
  type RoleRouting,
} from "@safemonth/ai";

/**
 * Build browser-side RoleRouting where all model calls go through `/api/llm`.
 * Server handles transport cascade; browser uses separate proxy handles only
 * when semantic verifiers request a higher tier. Never imports server adapters or keys.
 */
export function createBrowserRoleRouting(
  config: ProxyProviderConfig,
): RoleRouting {
  const primary = createProxyProvider(config);
  const escalation = createProxyProvider({
    ...config,
    name: "proxy-escalation",
  });
  const fallback = createProxyProvider({ ...config, name: "proxy-fallback" });

  return {
    reader: {
      primary,
      fallbackAllowed: ROLE_MODEL_CONFIG.reader.fallbackAllowed,
    },
    agent: {
      primary,
      escalation,
      fallback,
      fallbackAllowed: ROLE_MODEL_CONFIG.agent.fallbackAllowed,
    },
    constraints: {
      primary,
      escalation,
      fallback,
      fallbackAllowed: ROLE_MODEL_CONFIG.constraints.fallbackAllowed,
    },
    fees: {
      primary,
      fallback,
      fallbackAllowed: ROLE_MODEL_CONFIG.fees.fallbackAllowed,
    },
    drafter: {
      primary,
      escalation,
      fallback,
      fallbackAllowed: ROLE_MODEL_CONFIG.drafter.fallbackAllowed,
    },
  };
}
