import { useRef, useState } from "react";
import type { CompletionProvenance } from "@safemonth/ai";
import { useT } from "../i18n";
import {
  createSpeechRecognitionSession,
  isWebSpeechSupported,
  type SpeechRecognitionFactory,
} from "../voice/speechRecognition";
import { ProvenanceBadge } from "./ProvenanceBadge";

export type VoiceInputStage = "idle" | "listening" | "transcribing";

interface VoiceInputButtonProps {
  onTranscript: (text: string, provenance?: CompletionProvenance) => void;
  onStateChange?: (state: VoiceInputStage) => void;
  disabled?: boolean;
  prominent?: boolean;
  lang?: string;
  isSupportedCheck?: () => boolean;
  recognitionFactory?: SpeechRecognitionFactory | null;
  onTranscribeAudio?: (audio: Blob) => Promise<{
    text: string;
    provenance?: CompletionProvenance;
  }>;
  mediaRecorderSupportedCheck?: () => boolean;
}

function defaultMediaRecorderSupported(): boolean {
  return (
    typeof globalThis !== "undefined" &&
    typeof (globalThis as { MediaRecorder?: unknown }).MediaRecorder ===
      "function" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

async function recordAudioClip(
  onReady: (blob: Blob) => Promise<void>,
  onError: (msg: string) => void,
  onDone: () => void,
  recorderRef: React.MutableRefObject<MediaRecorder | null>,
  messages: { recordFailed: string; micUnavailable: string },
): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream);
    recorderRef.current = recorder;
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => {
      for (const t of stream.getTracks()) t.stop();
      onError(messages.recordFailed);
      onDone();
    };
    recorder.onstop = () => {
      for (const t of stream.getTracks()) t.stop();
      const mime = recorder.mimeType || "audio/webm";
      const blob = new Blob(chunks, { type: mime });
      void onReady(blob).finally(onDone);
    };
    recorder.start();
  } catch {
    onError(messages.micUnavailable);
    onDone();
  }
}

function MicIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-4 w-4 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="5.5"
        y="1.8"
        width="5"
        height="8.2"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M3.2 7.5a4.8 4.8 0 0 0 9.6 0M8 12.3V14.5M5.8 14.5h4.4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Browser Web Speech API input (plus optional ILMU ASR recording when supported).
 * Hides buttons completely when unsupported; always inserts an editable transcript
 * and never auto-submits.
 */
export function VoiceInputButton({
  onTranscript,
  onStateChange,
  disabled = false,
  prominent = false,
  lang = "en-MY",
  isSupportedCheck = () => isWebSpeechSupported(),
  recognitionFactory,
  onTranscribeAudio,
  mediaRecorderSupportedCheck = defaultMediaRecorderSupported,
}: VoiceInputButtonProps) {
  const t = useT();
  const speechSupported = isSupportedCheck();
  const asrSupported =
    Boolean(onTranscribeAudio) && mediaRecorderSupportedCheck();

  const [listening, setListening] = useState(false);
  const [asrBusy, setAsrBusy] = useState(false);
  const [recordingAsr, setRecordingAsr] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [asrProvenance, setAsrProvenance] = useState<
    CompletionProvenance | undefined
  >(undefined);

  const sessionRef = useRef<ReturnType<
    typeof createSpeechRecognitionSession
  > | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  if (!speechSupported && !asrSupported) {
    return null;
  }

  function handleWebSpeechToggle() {
    setVoiceError(null);
    if (listening) {
      sessionRef.current?.stop();
      return;
    }
    const session = createSpeechRecognitionSession({
      ...(recognitionFactory !== undefined ? { recognitionFactory } : {}),
      lang,
      onTranscript: (text) => {
        onTranscript(text);
      },
      onError: (msg) => setVoiceError(msg),
      onStateChange: (state) => {
        const isListening = state === "listening";
        setListening(isListening);
        onStateChange?.(isListening ? "listening" : "idle");
      },
    });
    sessionRef.current = session;
    session.start();
  }

  function handleAsrToggle() {
    if (!onTranscribeAudio) return;
    setVoiceError(null);
    if (recordingAsr && recorderRef.current) {
      recorderRef.current.stop();
      recorderRef.current = null;
      setRecordingAsr(false);
      setAsrBusy(true);
      onStateChange?.("transcribing");
      return;
    }

    setRecordingAsr(true);
    onStateChange?.("listening");
    void recordAudioClip(
      async (blob) => {
        setAsrBusy(true);
        onStateChange?.("transcribing");
        try {
          const out = await onTranscribeAudio(blob);
          if (out.provenance) setAsrProvenance(out.provenance);
          if (out.text.trim()) {
            onTranscript(out.text.trim(), out.provenance);
          }
        } catch {
          setVoiceError(t("voice.transcribeFailed"));
        }
      },
      (msg) => setVoiceError(msg),
      () => {
        setRecordingAsr(false);
        setAsrBusy(false);
        onStateChange?.("idle");
      },
      recorderRef,
      {
        recordFailed: t("voice.recordFailed"),
        micUnavailable: t("voice.micUnavailable"),
      },
    );
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      {speechSupported && (
        <button
          type="button"
          disabled={disabled || asrBusy}
          title={t("voice.pttTitle")}
          aria-label={
            listening ? t("voice.stopVoiceAria") : t("voice.startVoiceAria")
          }
          onClick={handleWebSpeechToggle}
          className={`sm-press inline-flex min-h-[44px] items-center gap-2 rounded-xl border font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)] disabled:opacity-50 ${
            prominent ? "px-4 py-2 text-sm shadow-xs" : "px-3.5 py-2 text-xs"
          } ${
            listening
              ? "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)] text-[var(--sm-red-ink)]"
              : "border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] text-[var(--sm-accent-soft-ink)] hover:brightness-95"
          }`}
        >
          <MicIcon />
          <span>
            {listening ? t("voice.stopListening") : t("voice.voiceInput")}
          </span>
        </button>
      )}
      {asrSupported && (
        <button
          type="button"
          disabled={disabled || asrBusy || listening}
          onClick={handleAsrToggle}
          className={`sm-press inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)] disabled:opacity-50 ${
            recordingAsr
              ? "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)] text-[var(--sm-red-ink)]"
              : "border-[var(--sm-ai-border)] bg-[var(--sm-ai-bg)] text-[var(--sm-ai-ink)] hover:brightness-95"
          }`}
        >
          <MicIcon />
          <span>
            {asrBusy
              ? t("voice.transcribing")
              : recordingAsr
                ? t("voice.stopTranscribeIlmu")
                : t("voice.recordIlmuAsr")}
          </span>
        </button>
      )}
      <ProvenanceBadge provenance={asrProvenance} />
      {voiceError && (
        <span className="text-xs font-medium text-[var(--sm-red-ink)]" role="status">
          {voiceError}
        </span>
      )}
    </div>
  );
}
