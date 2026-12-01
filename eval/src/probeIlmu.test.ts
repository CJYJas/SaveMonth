import { describe, expect, it } from "vitest";
import { MODEL_CAPABILITIES } from "@safemonth/ai";
import { runProbeIlmu } from "./probeIlmu";

describe("SLICE-15 Step 2: pnpm probe:ilmu", () => {
  it("PROBE-01: runs 5-sample open-ended temperature check, does not edit models.config, and omits secrets", async () => {
    const beforeSnapshot = structuredClone(MODEL_CAPABILITIES);
    const varied = await runProbeIlmu({
      mode: "mock",
      writeResults: false,
      quiet: true,
      mockOpenEndedResponses: [
        "Tip 1: Track BNPL dates.",
        "Tip 2: Keep emergency cash.",
        "Tip 3: Avoid overlap in March.",
        "Tip 4: Compare 0% tenures.",
        "Tip 5: Check monthly buffer.",
      ],
    });

    expect(varied.mode).toBe("mock");
    const flash = varied.models["ilmu-glm-5.3-flash"];
    expect(flash?.temperatureSampleCount).toBe(5);
    expect(flash?.capabilities.temperature).toBe(true);
    expect(varied.suggestedConfigPatch).toContain("MODEL_CAPABILITIES");
    expect(JSON.stringify(varied)).not.toContain("apiKey");

    // Mock-mode probe NEVER mutates source MODEL_CAPABILITIES flags
    expect(MODEL_CAPABILITIES).toEqual(beforeSnapshot);
    expect(MODEL_CAPABILITIES["ilmu-asr-v4.2"].temperature).toBe(false);

    // Identical 5 open-ended samples -> marks temperature: false cleanly
    const constant = await runProbeIlmu({
      mode: "mock",
      writeResults: false,
      quiet: true,
      mockOpenEndedResponses: [
        "Same response",
        "Same response",
        "Same response",
        "Same response",
        "Same response",
      ],
    });
    expect(constant.models["ilmu-glm-5.3-flash"]?.capabilities.temperature).toBe(
      false,
    );
    expect(constant.models["ilmu-asr-v4.2"]?.asrStatus).toBe("skipped");
  });
});
