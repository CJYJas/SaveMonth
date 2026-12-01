export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultEventLike {
  results: ArrayLike<ArrayLike<SpeechRecognitionAlternativeLike>>;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

export type SpeechRecognitionFactory = () => SpeechRecognitionLike;

/** Feature detection for Browser Web Speech API (`SpeechRecognition` or `webkitSpeechRecognition`). */
export function isWebSpeechSupported(target?: unknown): boolean {
  const scope = (target ??
    (typeof globalThis !== "undefined" ? globalThis : {})) as Record<
    string,
    unknown
  >;
  return (
    typeof scope.SpeechRecognition === "function" ||
    typeof scope.webkitSpeechRecognition === "function"
  );
}

export function getBrowserSpeechRecognitionFactory(
  target?: unknown,
): SpeechRecognitionFactory | null {
  const scope = (target ??
    (typeof globalThis !== "undefined" ? globalThis : {})) as Record<
    string,
    unknown
  >;
  const Ctor =
    typeof scope.SpeechRecognition === "function"
      ? (scope.SpeechRecognition as new () => SpeechRecognitionLike)
      : typeof scope.webkitSpeechRecognition === "function"
        ? (scope.webkitSpeechRecognition as new () => SpeechRecognitionLike)
        : null;
  return Ctor ? () => new Ctor() : null;
}

function mapSpeechErrorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission denied. Please type your query instead.";
    case "no-speech":
      return "No speech detected. Try speaking again or type your query.";
    case "audio-capture":
      return "No microphone was found on this device. Please type your query.";
    case "network":
      return "Speech recognition service unavailable. You can type your query or use audio upload.";
    default:
      return "Voice input could not capture speech. Please type your query.";
  }
}

export interface SpeechSessionOptions {
  recognitionFactory?: SpeechRecognitionFactory | null;
  lang?: string;
  onTranscript: (text: string) => void;
  onError?: (message: string) => void;
  onStateChange?: (state: "idle" | "listening") => void;
}

export function createSpeechRecognitionSession(options: SpeechSessionOptions) {
  let active: SpeechRecognitionLike | null = null;

  return {
    start(): void {
      const factory =
        options.recognitionFactory ?? getBrowserSpeechRecognitionFactory();
      if (!factory) {
        options.onError?.(
          "Voice input is not supported in this browser. Please type your query.",
        );
        return;
      }

      if (active) {
        try {
          active.stop();
        } catch {
          // Ignore stop race.
        }
      }

      const rec = factory();
      rec.lang = options.lang ?? "en-MY";
      rec.continuous = false;
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          const top = item?.[0]?.transcript?.trim();
          if (top) parts.push(top);
        }
        const combined = parts.join(" ").trim();
        if (combined) {
          options.onTranscript(combined);
        }
      };

      rec.onerror = (event) => {
        options.onError?.(mapSpeechErrorMessage(event.error));
        options.onStateChange?.("idle");
        active = null;
      };

      rec.onend = () => {
        options.onStateChange?.("idle");
        active = null;
      };

      active = rec;
      options.onStateChange?.("listening");
      try {
        rec.start();
      } catch {
        options.onError?.(
          "Could not start voice recognition. Please type your query.",
        );
        options.onStateChange?.("idle");
        active = null;
      }
    },

    stop(): void {
      if (!active) return;
      try {
        active.stop();
      } catch {
        // Ignore stop race.
      }
      options.onStateChange?.("idle");
      active = null;
    },
  };
}
