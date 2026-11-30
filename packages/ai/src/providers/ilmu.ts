import type { Provider } from "../provider";

/**
 * Stub ILMU adapter until ILMU API access and capabilities are confirmed.
 * Never reads process.env; throws "not_configured" on any call.
 */
export function createIlmuStubProvider(): Provider {
  return {
    name: "ilmu",
    capabilities: {
      image: false,
      jsonMode: false,
      toolCalling: false,
      temperature: false,
    },
    async complete(): Promise<never> {
      throw new Error("not_configured");
    },
  };
}
