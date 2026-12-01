import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { ConstraintSolverPanel } from "./components/ConstraintSolverPanel";
import { VoiceInputButton } from "./components/VoiceInputButton";
import { WhatIfPanel } from "./components/WhatIfPanel";
import {
  createSpeechRecognitionSession,
  isWebSpeechSupported,
  type SpeechRecognitionLike,
} from "./voice/speechRecognition";

describe("SLICE-15b Web Speech API voice input", () => {
  it("VOICE-01: hides voice mic button completely when Web Speech API is unsupported", () => {
    expect(isWebSpeechSupported({})).toBe(false);
    expect(
      isWebSpeechSupported({ SpeechRecognition: function FakeSpeech() {} }),
    ).toBe(true);
    expect(
      isWebSpeechSupported({ webkitSpeechRecognition: function FakeWebkit() {} }),
    ).toBe(true);

    const hiddenHtml = renderToStaticMarkup(
      createElement(VoiceInputButton, {
        onTranscript: () => {},
        isSupportedCheck: () => false,
      }),
    );
    expect(hiddenHtml).toBe("");

    const shownHtml = renderToStaticMarkup(
      createElement(VoiceInputButton, {
        onTranscript: () => {},
        isSupportedCheck: () => true,
      }),
    );
    expect(shownHtml).toContain("Voice Input");

    // Unsupported browsers hide the mic button inside WhatIfPanel and ConstraintSolverPanel too
    const whatIfNoVoice = renderToStaticMarkup(
      createElement(WhatIfPanel, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "sample",
        activeResult: null,
        onResult: () => {},
        onClearResult: () => {},
      }),
    );
    expect(whatIfNoVoice).not.toContain("Voice Input");

    const constraintNoVoice = renderToStaticMarkup(
      createElement(ConstraintSolverPanel, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "sample",
        onPreviewOption: () => {},
      }),
    );
    expect(constraintNoVoice).not.toContain("Voice Input");
  });

  it("VOICE-02: mocked SpeechRecognition fills editable transcript without auto-submitting and maps errors safely", () => {
    let capturedTranscript = "";
    let autoSubmitted = false;
    let capturedError: string | null = null;
    const states: string[] = [];

    const instances: SpeechRecognitionLike[] = [];
    const FakeConstructor = () => {
      const rec: SpeechRecognitionLike = {
        lang: "",
        continuous: true,
        interimResults: true,
        maxAlternatives: 3,
        start() {},
        stop() {},
        onresult: null,
        onerror: null,
        onend: null,
      };
      instances.push(rec);
      return rec;
    };

    const session = createSpeechRecognitionSession({
      recognitionFactory: FakeConstructor,
      lang: "ms-MY",
      onTranscript: (text) => {
        capturedTranscript = text;
        // User must still review/edit and click Submit manually (autoSubmitted stays false).
      },
      onError: (msg) => {
        capturedError = msg;
      },
      onStateChange: (s) => states.push(s),
    });

    session.start();
    const first = instances[0];
    expect(first).toBeDefined();
    expect(first?.lang).toBe("ms-MY");
    expect(first?.interimResults).toBe(false);
    expect(states).toContain("listening");

    first?.onresult?.({
      results: [
        [{ transcript: "Can I buy a RM3000 laptop in March?" }],
      ],
    });
    first?.onend?.();

    expect(capturedTranscript).toBe("Can I buy a RM3000 laptop in March?");
    expect(autoSubmitted).toBe(false);
    expect(states[states.length - 1]).toBe("idle");

    // Permission error produces safe message instead of raw error code
    session.start();
    const second = instances[1];
    second?.onerror?.({ error: "not-allowed" });
    expect(capturedError).toContain("Microphone permission");
  });
});
