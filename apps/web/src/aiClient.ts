import {
  type CompletionProvenance,
  createProxyProvider,
  type ProxyProviderConfig,
  ROLE_MODEL_CONFIG,
  type RoleRouting,
  transcribeAudioViaProxy,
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

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

/**
 * Browser-safe audio transcription helper routed through `/api/llm` (`ilmu-asr-v4.2`).
 * `languageHint` returns a BCP-47 tag passed to the ILMU ASR API ONLY when the
 * user picked a fixed language; never called in "auto" (Stage A4).
 */
export function createBrowserAudioTranscriber(
  config: Pick<ProxyProviderConfig, "endpoint" | "getToken" | "fetchImpl">,
  options?: { languageHint?: () => string | null },
) {
  return async (
    audio: Blob,
  ): Promise<{ text: string; provenance?: CompletionProvenance }> => {
    const buf = await audio.arrayBuffer();
    const audioBase64 = arrayBufferToBase64(buf);
    const mime = audio.type || "audio/webm";
    const ext = mime.includes("wav")
      ? "wav"
      : mime.includes("mp4") || mime.includes("m4a")
        ? "m4a"
        : "webm";
    const hint = options?.languageHint?.() ?? null;
    const out = await transcribeAudioViaProxy(config, {
      audioBase64,
      mimeType: mime,
      filename: `voice-input.${ext}`,
      ...(hint ? { language: hint } : {}),
    });
    return {
      text: out.text,
      ...(out.provenance ? { provenance: out.provenance } : {}),
    };
  };
}
