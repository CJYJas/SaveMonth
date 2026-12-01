import { useRef, useState } from "react";
import type { CompletionProvenance } from "@safemonth/ai";
import {
  createSpeechRecognitionSession,
  isWebSpeechSupported,
  type SpeechRecognitionFactory,
} from "../voice/speechRecognition";
import { ProvenanceBadge } from "./ProvenanceBadge";

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  disabled?: boolean;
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
      onError("Audio recording failed. Please type your query instead.");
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
    onError("Microphone unavailable. Please type your query instead.");
    onDone();
  }
}

/**
 * Browser Web Speech API input (plus optional ILMU ASR recording when supported).
 * Hides buttons completely when unsupported; always inserts an editable transcript
 * and never auto-submits.
 */
export function VoiceInputButton({
  onTranscript,
  disabled = false,
  lang = "en-MY",
  isSupportedCheck = () => isWebSpeechSupported(),
  recognitionFactory,
  onTranscribeAudio,
  mediaRecorderSupportedCheck = defaultMediaRecorderSupported,
}: VoiceInputButtonProps) {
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
      onStateChange: (state) => setListening(state === "listening"),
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
      return;
    }

    setRecordingAsr(true);
    void recordAudioClip(
      async (blob) => {
        try {
          const out = await onTranscribeAudio(blob);
          if (out.provenance) setAsrProvenance(out.provenance);
          if (out.text.trim()) {
            onTranscript(out.text.trim());
          }
        } catch {
          setVoiceError(
            "Audio transcription failed. Please type your query instead.",
          );
        }
      },
      (msg) => setVoiceError(msg),
      () => {
        setRecordingAsr(false);
        setAsrBusy(false);
      },
      recorderRef,
    );
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      {speechSupported && (
        <button
          type="button"
          disabled={disabled || asrBusy}
          aria-label={listening ? "Stop voice input" : "Start voice input"}
          onClick={handleWebSpeechToggle}
          className="sm-press inline-flex min-h-[44px] items-center rounded-xl border border-[var(--sm-border-strong)] bg-[var(--sm-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--sm-ink)] hover:bg-[var(--sm-surface-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)] disabled:opacity-50"
        >
          {listening ? "Stop Listening" : "Voice Input"}
        </button>
      )}
      {asrSupported && (
        <button
          type="button"
          disabled={disabled || asrBusy || listening}
          onClick={handleAsrToggle}
          className="sm-press inline-flex min-h-[44px] items-center rounded-xl border border-[var(--sm-ai-border)] bg-[var(--sm-ai-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--sm-ai-ink)] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)] disabled:opacity-50"
        >
          {asrBusy
            ? "Transcribing..."
            : recordingAsr
              ? "Stop & Transcribe (ILMU)"
              : "Record ILMU ASR"}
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
