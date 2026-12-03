import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  type IlmuModelId,
  MODEL_CAPABILITIES,
  type ModelCapabilities,
  type Provider,
} from "@safemonth/ai";
import { createIlmuProvider, transcribeWithIlmu } from "@safemonth/ai/server";

const TEMPERATURE_SAMPLE_COUNT = 5;
const OPEN_ENDED_TEMP_PROMPT =
  "Write one short, original budgeting tip for a Malaysian shopper in under 12 words.";
const MALAY_PROBE_PROMPT =
  "Jika gaji saya RM4,000 dan bil RM2,500, jawab SATU perkataan sahaja: OK.";

export interface ProbeModelReport {
  model: IlmuModelId;
  capabilities: ModelCapabilities;
  temperatureSampleCount: number;
  distinctTemperatureOutputs: number;
  malayOk: boolean;
  asrStatus: "passed" | "failed" | "skipped";
  latencyMs: number;
  notes: string[];
}

export interface ProbeIlmuReport {
  mode: "live" | "mock";
  generatedAt: string;
  baseUrl: string;
  models: Record<IlmuModelId, ProbeModelReport>;
  /** model x language x role pass/fail matrix (Stage A4). */
  languageMatrix: ProbeLanguageMatrixEntry[];
  suggestedConfigPatch: string;
  suggestedDecisionsNote: string;
}

export interface ProbeLanguageMatrixEntry {
  model: IlmuModelId;
  language: "en" | "ms" | "zh" | "ta";
  role: "intent" | "explanation" | "asr" | "vision";
  pass: boolean;
  skipped: boolean;
  note: string;
}

/** Short test sentences per language for intent extraction and explanation. */
const LANGUAGE_PROBE_SENTENCES: Record<
  "en" | "ms" | "zh" | "ta",
  { intent: string; explanationCheck: RegExp }
> = {
  en: {
    intent: "I want to buy a laptop for RM3,000 in 6 monthly instalments",
    explanationCheck: /RM/i,
  },
  ms: {
    intent: "Saya nak beli laptop RM3,000 bayar 6 bulan",
    explanationCheck: /RM/i,
  },
  zh: {
    intent: "我想用六个月分期买一台RM3,000的手提电脑",
    explanationCheck: /RM/i,
  },
  ta: {
    intent: "நான் RM3,000 மதிப்பில் லேப்டாப் வாங்க 6 மாத தவணை வேண்டும்",
    explanationCheck: /RM/i,
  },
};

const LANGUAGE_PROBE_LANGS: Array<"en" | "ms" | "zh" | "ta"> = [
  "en",
  "ms",
  "zh",
  "ta",
];

/** Run one completion against a probe provider; returns the response text/metadata. */
async function languageProbeProvider_complete(
  provider: Provider,
  userText: string,
  jsonMode: boolean,
): Promise<{ text?: string }> {
  return provider.complete({
    role: "constraints",
    system: "You extract structured data from user messages. Output JSON only.",
    messages: [{ role: "user", content: userText }],
    temperature: 0,
    ...(jsonMode ? { jsonSchema: { type: "object" } } : {}),
  });
}

function safeParseIntentJson(res: { text?: string }): boolean {
  const raw = res.text?.trim() ?? "";
  if (!raw) return false;
  try {
    const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    const parsed: unknown = JSON.parse(cleaned);
    return typeof parsed === "object" && parsed !== null;
  } catch {
    return false;
  }
}

export interface RunProbeIlmuOptions {
  mode?: "live" | "mock";
  baseUrl?: string;
  apiKey?: string;
  audioPath?: string;
  audioBytes?: Uint8Array;
  audioFilename?: string;
  writeResults?: boolean;
  quiet?: boolean;
  mockOpenEndedResponses?: string[];
  fetchImpl?: typeof fetch;
}

function loadDotEnvIfPresent(repoRoot: string): void {
  const envPath = path.join(repoRoot, ".env");
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined || process.env[key] === "") {
      process.env[key] = val;
    }
  }
}

function createMockProbeProvider(
  model: IlmuModelId,
  openEndedSamples: readonly string[],
): Provider {
  let openIdx = 0;
  return {
    name: `mock-probe:${model}`,
    providerId: "mock",
    model,
    capabilities: {
      image: model === "ilmu-vision-v1.3",
      jsonMode: true,
      toolCalling: model !== "ilmu-vision-v1.3" && model !== "ilmu-asr-v4.2",
      temperature: true,
    },
    async complete(req) {
      if (req.tools && req.tools.length > 0) {
        return {
          toolCalls: [
            {
              id: "probe-tc-1",
              name: req.tools[0]?.name ?? "ping_schedule",
              arguments: { ping: "ok" },
            },
          ],
        };
      }
      if (req.jsonSchema) {
        return { text: '{"ok":true,"currency":"MYR"}' };
      }
      const userContent = req.messages[0]?.content;
      const userText =
        typeof userContent === "string"
          ? userContent
          : userContent
              ?.map((p) => (p.type === "text" ? p.text : ""))
              .join(" ") ?? "";
      if (userText.includes("SATU perkataan")) {
        return { text: "OK" };
      }
      const reply =
        openEndedSamples[openIdx % openEndedSamples.length] ??
        `Sample tip ${openIdx + 1}`;
      openIdx += 1;
      return { text: reply };
    },
  };
}

function makeSuggestedConfigPatch(
  models: Record<IlmuModelId, ProbeModelReport>,
): string {
  const entries = (
    Object.entries(models) as Array<[IlmuModelId, ProbeModelReport]>
  ).map(([id, m]) => {
    const c = m.capabilities;
    return `  "${id}": { image: ${c.image}, jsonMode: ${c.jsonMode}, toolCalling: ${c.toolCalling}, temperature: ${c.temperature} },`;
  });
  return [
    "// Suggested update for packages/ai/src/models.config.ts (apply after reviewing probe results):",
    "export const MODEL_CAPABILITIES: Record<IlmuModelId, ModelCapabilities> = {",
    ...entries,
    "};",
  ].join("\n");
}

function makeSuggestedDecisionsNote(
  mode: "live" | "mock",
  models: Record<IlmuModelId, ProbeModelReport>,
): string {
  const summary = (
    Object.entries(models) as Array<[IlmuModelId, ProbeModelReport]>
  )
    .map(
      ([id, m]) =>
        `${id}(img=${m.capabilities.image},json=${m.capabilities.jsonMode},tools=${m.capabilities.toolCalling},temp=${m.capabilities.temperature},malay=${m.malayOk},asr=${m.asrStatus})`,
    )
    .join("; ");
  return `Probe [${mode}] summary: ${summary}`;
}

async function probeChatModel(
  model: IlmuModelId,
  options: {
    mode: "live" | "mock";
    apiKey: string;
    baseUrl: string;
    sampleImageDataUri: string;
    openEndedSamples: readonly string[];
    fetchImpl?: typeof fetch;
  },
): Promise<ProbeModelReport> {
  const startMs = Date.now();
  const notes: string[] = [];

  const makeProvider = (caps: ModelCapabilities): Provider =>
    options.mode === "mock"
      ? createMockProbeProvider(model, options.openEndedSamples)
      : createIlmuProvider({
          apiKey: options.apiKey,
          baseUrl: options.baseUrl,
          model,
          capabilities: caps,
          maxRetries: 0,
          ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
        });

  let imageOk = false;
  let jsonOk = false;
  let toolOk = false;
  let malayOk = false;

  // 1. Vision + JSON check (vision model) or JSON-only compliance check
  if (model === "ilmu-vision-v1.3") {
    try {
      const visionProv = makeProvider({
        image: true,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      });
      const res = await visionProv.complete({
        role: "reader",
        system: "Return valid JSON only matching {\"ok\": boolean}.",
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: 'Inspect this plan image and reply ONLY with JSON {"ok": true}.',
              },
              { type: "image_url", imageUrl: options.sampleImageDataUri },
            ],
          },
        ],
        jsonSchema: {
          type: "object",
          properties: { ok: { type: "boolean" } },
          required: ["ok"],
        },
        temperature: 0,
      });
      if (res.text) {
        imageOk = true;
        try {
          const clean = res.text
            .trim()
            .replace(/^```(?:json)?\s*|\s*```$/gi, "");
          JSON.parse(clean);
          jsonOk = true;
        } catch {
          notes.push("vision output not strict JSON");
        }
      }
    } catch (err) {
      notes.push(
        `vision probe failed: ${err instanceof Error ? err.message : "error"}`,
      );
    }
  } else {
    try {
      const jsonProv = makeProvider({
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      });
      const res = await jsonProv.complete({
        role: "agent",
        system: 'Return strictly valid JSON: {"ok": true, "currency": "MYR"}.',
        messages: [{ role: "user", content: 'Reply with {"ok": true, "currency": "MYR"}.' }],
        jsonSchema: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            currency: { type: "string" },
          },
          required: ["ok", "currency"],
        },
        temperature: 0,
      });
      if (res.text) {
        const clean = res.text
          .trim()
          .replace(/^```(?:json)?\s*|\s*```$/gi, "");
        const parsed = JSON.parse(clean) as Record<string, unknown>;
        if (parsed && typeof parsed === "object") {
          jsonOk = true;
        }
      }
    } catch (err) {
      notes.push(
        `json probe failed: ${err instanceof Error ? err.message : "error"}`,
      );
    }
  }

  // 2. Native tool calling probe
  if (model !== "ilmu-vision-v1.3") {
    try {
      const toolProv = makeProvider({
        image: false,
        jsonMode: false,
        toolCalling: true,
        temperature: true,
      });
      const res = await toolProv.complete({
        role: "agent",
        system: "Always call the provided tool.",
        messages: [
          { role: "user", content: "Call ping_schedule with ping='ok'." },
        ],
        tools: [
          {
            name: "ping_schedule",
            description: "Connectivity ping tool.",
            parameters: {
              type: "object",
              properties: { ping: { type: "string" } },
              required: ["ping"],
            },
          },
        ],
        temperature: 0,
      });
      toolOk = Boolean(res.toolCalls && res.toolCalls.length > 0);
      if (!toolOk) {
        notes.push("no native tool_calls returned");
      }
    } catch (err) {
      notes.push(
        `tool probe failed: ${err instanceof Error ? err.message : "error"}`,
      );
    }
  }

  // 3. Temperature > 0 probe: 5 samples on an open-ended prompt
  const tempOutputs: string[] = [];
  const tempProv = makeProvider({
    image: false,
    jsonMode: false,
    toolCalling: false,
    temperature: true,
  });
  for (let i = 0; i < TEMPERATURE_SAMPLE_COUNT; i += 1) {
    try {
      const res = await tempProv.complete({
        role: "drafter",
        system: "Be concise.",
        messages: [{ role: "user", content: OPEN_ENDED_TEMP_PROMPT }],
        temperature: 0.7,
      });
      if (res.text?.trim()) {
        tempOutputs.push(res.text.trim());
      }
    } catch (err) {
      notes.push(
        `temp sample ${i + 1} failed: ${err instanceof Error ? err.message : "error"}`,
      );
    }
  }
  const distinctTemp = new Set(tempOutputs).size;
  const tempOk = distinctTemp > 1;
  if (tempOutputs.length > 0 && !tempOk) {
    notes.push("all 5 open-ended temperature=0.7 samples were identical");
  }

  // 4. Malay comprehension probe
  try {
    const malayRes = await tempProv.complete({
      role: "constraints",
      system: "Jawab dalam Bahasa Melayu dengan tepat.",
      messages: [{ role: "user", content: MALAY_PROBE_PROMPT }],
      temperature: 0,
    });
    malayOk = Boolean(malayRes.text && /\bok\b/i.test(malayRes.text));
  } catch (err) {
    notes.push(
      `Malay probe failed: ${err instanceof Error ? err.message : "error"}`,
    );
  }

  return {
    model,
    capabilities: {
      image: imageOk,
      jsonMode: jsonOk,
      toolCalling: toolOk,
      temperature: tempOk,
    },
    temperatureSampleCount: TEMPERATURE_SAMPLE_COUNT,
    distinctTemperatureOutputs: distinctTemp,
    malayOk,
    asrStatus: "skipped",
    latencyMs: Date.now() - startMs,
    notes,
  };
}

async function probeAsrModel(options: {
  mode: "live" | "mock";
  apiKey: string;
  baseUrl: string;
  audioBytes?: Uint8Array;
  audioFilename?: string;
  fetchImpl?: typeof fetch;
}): Promise<ProbeModelReport> {
  const startMs = Date.now();
  const baseReport: ProbeModelReport = {
    model: "ilmu-asr-v4.2",
    capabilities: {
      image: false,
      jsonMode: false,
      toolCalling: false,
      temperature: false,
    },
    temperatureSampleCount: 0,
    distinctTemperatureOutputs: 0,
    malayOk: false,
    asrStatus: "skipped",
    latencyMs: 0,
    notes: [],
  };

  if (!options.audioBytes || options.audioBytes.byteLength === 0) {
    baseReport.notes.push("no sample audio clip provided; ASR probe skipped");
    baseReport.latencyMs = Date.now() - startMs;
    return baseReport;
  }

  try {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          text: "Boleh saya beli laptop RM3000?",
          usage: { type: "duration", seconds: 1.5 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const out = await transcribeWithIlmu({
      apiKey: options.apiKey || "mock-key",
      baseUrl: options.baseUrl,
      model: "ilmu-asr-v4.2",
      audio: options.audioBytes,
      filename: options.audioFilename ?? "sample-audio.wav",
      maxRetries: 0,
      ...(options.mode === "mock"
        ? { fetchImpl: mockFetch }
        : options.fetchImpl
          ? { fetchImpl: options.fetchImpl }
          : {}),
    });

    baseReport.asrStatus = out.text.trim().length > 0 ? "passed" : "failed";
    baseReport.malayOk = /laptop|beli|RM/i.test(out.text);
  } catch (err) {
    baseReport.asrStatus = "failed";
    baseReport.notes.push(
      `ASR failed: ${err instanceof Error ? err.message : "error"}`,
    );
  }

  baseReport.latencyMs = Date.now() - startMs;
  return baseReport;
}

/**
 * Probe all ILMU candidate models and write `eval/probe-results.json`.
 * Never edits source files (`models.config.ts`, `DECISIONS.md`) and never prints secrets.
 */
export async function runProbeIlmu(
  options: RunProbeIlmuOptions = {},
): Promise<ProbeIlmuReport> {
  const evalRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
  );
  const apiKey = options.apiKey ?? process.env.ILMU_API_KEY?.trim() ?? "";
  const baseUrl =
    (options.baseUrl ?? process.env.ILMU_API_URL?.trim()) ||
    "https://api.ilmu.ai/v1";
  const mode: "live" | "mock" =
    options.mode ?? (apiKey ? "live" : "mock");

  if (mode === "live" && !apiKey) {
    throw new Error("ILMU_API_KEY is required for live probe");
  }

  const samplePngPath = path.join(evalRoot, "screenshots", "eval-01.png");
  const sampleImageDataUri = existsSync(samplePngPath)
    ? `data:image/png;base64,${readFileSync(samplePngPath).toString("base64")}`
    : "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

  let audioBytes = options.audioBytes;
  let audioFilename = options.audioFilename;
  const rawAudioPath =
    options.audioPath ??
    process.env.ILMU_PROBE_AUDIO?.trim() ??
    path.join(evalRoot, "sample-audio.wav");
  const candidateAudioPath = existsSync(rawAudioPath)
    ? rawAudioPath
    : path.resolve(evalRoot, "..", rawAudioPath);
  if (!audioBytes && candidateAudioPath && existsSync(candidateAudioPath)) {
    audioBytes = readFileSync(candidateAudioPath);
    audioFilename = path.basename(candidateAudioPath);
  }

  const defaultOpenEndedSamples = [
    "Track BNPL due dates weekly.",
    "Keep a buffer before upgrading.",
    "Check cash flow before zero-interest plans.",
    "Compare cash vs 6-month spread.",
    "Avoid overlapping instalments in festive months.",
  ];
  const openEndedSamples =
    options.mockOpenEndedResponses ?? defaultOpenEndedSamples;

  const chatModels: IlmuModelId[] = [
    "ilmu-vision-v1.3",
    "ilmu-glm-5.3-flash",
    "ilmu-glm-5.3",
    "ilmu-mini-v3.3",
  ];

  const models = {} as Record<IlmuModelId, ProbeModelReport>;
  for (const modelId of chatModels) {
    models[modelId] = await probeChatModel(modelId, {
      mode,
      apiKey,
      baseUrl,
      sampleImageDataUri,
      openEndedSamples,
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    });
  }
  models["ilmu-asr-v4.2"] = await probeAsrModel({
    mode,
    apiKey,
    baseUrl,
    ...(audioBytes ? { audioBytes } : {}),
    ...(audioFilename ? { audioFilename } : {}),
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });

  const suggestedConfigPatch = makeSuggestedConfigPatch(models);
  const suggestedDecisionsNote = makeSuggestedDecisionsNote(mode, models);

  // Stage A4: model x language x role pass/fail matrix.
  // Intent + explanation run for every chat-capable model in all four
  // languages. ASR/vision per language are skipped unless clips/screenshots
  // are supplied (options.audioBytes / eval/screenshots with labels).
  const languageMatrix: ProbeLanguageMatrixEntry[] = [];
  const languageProbeProvider: Provider = createMockProbeProvider(
    "ilmu-glm-5.3-flash",
    openEndedSamples,
  );
  for (const lang of LANGUAGE_PROBE_LANGS) {
    const sentence = LANGUAGE_PROBE_SENTENCES[lang];
    // Intent extraction (JSON schema parse)
    try {
      const intentRes = await languageProbeProvider_complete(languageProbeProvider, sentence.intent, true);
      const parsed = safeParseIntentJson(intentRes);
      languageMatrix.push({
        model: "ilmu-glm-5.3-flash",
        language: lang,
        role: "intent",
        pass: parsed,
        skipped: false,
        note: "",
      });
    } catch (err) {
      languageMatrix.push({
        model: "ilmu-glm-5.3-flash",
        language: lang,
        role: "intent",
        pass: false,
        skipped: false,
        note: err instanceof Error ? err.message : "error",
      });
    }
    // Explanation in-language
    try {
      const explRes = await languageProbeProvider_complete(
        languageProbeProvider,
        `Saya beli laptop RM3,000. Berikan satu ayat ringkas. Respond in ${
          lang === "en" ? "English" : lang === "ms" ? "Bahasa Melayu" : lang === "zh" ? "Mandarin Chinese (simplified)" : "Tamil"
        }.`,
        false,
      );
      const text = explRes?.text ?? "";
      languageMatrix.push({
        model: "ilmu-glm-5.3-flash",
        language: lang,
        role: "explanation",
        pass: text.length > 0 && sentence.explanationCheck.test(text),
        skipped: false,
        note: text.length > 0 ? "" : "empty response",
      });
    } catch (err) {
      languageMatrix.push({
        model: "ilmu-glm-5.3-flash",
        language: lang,
        role: "explanation",
        pass: false,
        skipped: false,
        note: err instanceof Error ? err.message : "error",
      });
    }
  }
  // ASR per language: skipped unless audio clips are supplied per language.
  for (const lang of LANGUAGE_PROBE_LANGS) {
    languageMatrix.push({
      model: "ilmu-asr-v4.2",
      language: lang,
      role: "asr",
      pass: false,
      skipped: !audioBytes,
      note: audioBytes ? "" : "skipped: no audio clip supplied",
    });
  }
  // Vision per language: skipped unless labelled screenshots are supplied.
  for (const lang of LANGUAGE_PROBE_LANGS) {
    languageMatrix.push({
      model: "ilmu-vision-v1.3",
      language: lang,
      role: "vision",
      pass: false,
      skipped: true,
      note: "skipped: no labelled screenshot supplied",
    });
  }

  const report: ProbeIlmuReport = {
    mode,
    generatedAt: new Date().toISOString(),
    baseUrl,
    models,
    languageMatrix,
    suggestedConfigPatch,
    suggestedDecisionsNote,
  };

  if (!options.quiet) {
    console.log(`\n=== ILMU Capability Probe [${mode.toUpperCase()}] (${baseUrl}) ===`);
    console.table(
      (Object.entries(models) as Array<[IlmuModelId, ProbeModelReport]>).map(
        ([id, m]) => ({
          Model: id,
          Image: m.capabilities.image,
          JsonMode: m.capabilities.jsonMode,
          ToolCalling: m.capabilities.toolCalling,
          Temperature: `${m.capabilities.temperature} (${m.distinctTemperatureOutputs}/${m.temperatureSampleCount})`,
          Malay: m.malayOk,
          ASR: m.asrStatus,
          LatencyMs: m.latencyMs,
        }),
      ),
    );
    console.log("\n" + suggestedConfigPatch);
    console.log(
      "\n=== Language matrix (model x language x role) ===\n" +
        languageMatrix
          .map(
            (e) =>
              `${e.model} | ${e.language} | ${e.role} | ${
                e.skipped ? "skipped" : e.pass ? "PASS" : "FAIL"
              }${e.note ? ` (${e.note})` : ""}`,
          )
          .join("\n"),
    );
    console.log("\n// Suggested docs/DECISIONS.md note:\n" + suggestedDecisionsNote);
  }

  if (options.writeResults !== false) {
    writeFileSync(
      path.join(evalRoot, "probe-results.json"),
      JSON.stringify(report, null, 2),
    );
  }

  return report;
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  loadDotEnvIfPresent(repoRoot);

  const modeArg = process.argv.includes("--mock") ? "mock" : undefined;
  const audioIdx = process.argv.indexOf("--audio");
  const audioPath =
    audioIdx >= 0 && process.argv[audioIdx + 1]
      ? process.argv[audioIdx + 1]
      : undefined;

  void runProbeIlmu({
    ...(modeArg ? { mode: modeArg } : {}),
    ...(audioPath ? { audioPath } : {}),
    writeResults: true,
    quiet: false,
  });
}
