import {
  createProxyProvider,
  type ProxyProviderConfig,
  type RoleRouting,
} from "@safemonth/ai";

/**
 * Build browser-side RoleRouting where all model calls go through `/api/llm`.
 * Never imports server provider adapters or API keys.
 */
export function createBrowserRoleRouting(
  config: ProxyProviderConfig,
): RoleRouting {
  const proxy = createProxyProvider(config);
  return {
    reader: { primary: proxy, fallback: proxy },
    agent: { primary: proxy, fallback: proxy },
    constraints: { primary: proxy, fallback: proxy },
    fees: { primary: proxy, fallback: proxy },
    drafter: { primary: proxy, fallback: proxy },
  };
}
