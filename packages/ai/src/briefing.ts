import {
  buildBriefing,
  buildSchedule,
  type Plan,
  type ProactiveBriefing,
  type Setup,
} from "@safemonth/core";
import {
  completeWithCascade,
  type CompletionProvenance,
  type RoleRouting,
} from "./provider";
import {
  formatSenToRM,
  verifyExplanationGrounding,
} from "./validators/grounding";
import {
  buildOutputLanguageSuffix,
  type OutputLanguage,
} from "./validators/language";

export interface DraftBriefingNoteRequest {
  setup: Setup;
  plans: readonly Plan[];
  briefing?: ProactiveBriefing;
  routing: RoleRouting;
  /** Language for the briefing note prose (default English). */
  outputLanguage?: OutputLanguage;
}

export interface DraftBriefingNoteResult {
  text: string;
  usedFallbackTemplate: boolean;
  provenance?: CompletionProvenance;
}

function clampToTwoSentences(text: string): string {
  const clean = text.trim();
  if (!clean) return "";
  const sentences = clean.split(/(?<=[.!?])\s+(?=[A-Z\u00C0-\u024F0-9])/);
  return sentences.slice(0, 2).join(" ");
}

/** Deterministic template summary built purely from engine briefing values. */
export function buildBriefingTemplateNote(
  briefing: ProactiveBriefing,
): string {
  if (briefing.status === "empty") {
    return "No active instalment plans are saved yet. Add a plan or check a purchase below to preview your 12-month cash flow.";
  }

  if (briefing.status === "shortfall" && briefing.tightest) {
    const stackPart = briefing.peakStack
      ? ` Peak plan stack reaches ${formatSenToRM(briefing.peakStack.plansOutflowSen)} in ${briefing.peakStack.month}.`
      : "";
    return `${briefing.redMonths.length} month(s) dip into shortfall — ${briefing.tightest.month} ends at ${formatSenToRM(briefing.tightest.netSen)}.${stackPart}`;
  }

  if (briefing.status === "tight" && briefing.tightest) {
    const freeNote = briefing.instalmentFreeFrom
      ? ` Instalments clear from ${briefing.instalmentFreeFrom}.`
      : "";
    return `${briefing.amberMonths.length} tight month(s) sit below your buffer (${briefing.tightest.month} is tightest at ${formatSenToRM(briefing.tightest.netSen)}).${freeNote}`;
  }

  if (briefing.instalmentFreeFrom) {
    return `All 12 months remain safe above your buffer. Existing instalments clear from ${briefing.instalmentFreeFrom}.`;
  }
  return "All 12 months remain safe above your buffer.";
}

const BRIEFING_SYSTEM_PROMPT = `You summarise a user's deterministic 12-month instalment briefing in at most 2 short plain-English sentences.
You propose; you never compute final figures. Only state RM amounts and YYYY-MM months present in the provided briefing JSON.`;

/**
 * Optional ILMU briefing explanation (at most 2 sentences), verified against core `buildSchedule` via `verifyExplanationGrounding`.
 * Falls back cleanly to `buildBriefingTemplateNote` on any grounding failure or provider error.
 */
export async function draftBriefingNote(
  req: DraftBriefingNoteRequest,
): Promise<DraftBriefingNoteResult> {
  const briefing = req.briefing ?? buildBriefing(req.setup, req.plans);
  const template = buildBriefingTemplateNote(briefing);

  if (req.plans.length === 0) {
    return { text: template, usedFallbackTemplate: true };
  }

  const schedule = buildSchedule(req.setup, req.plans);
  const extraSen: number[] = [];
  if (briefing.peakStack) extraSen.push(briefing.peakStack.plansOutflowSen);
  if (briefing.tightest) extraSen.push(briefing.tightest.netSen);

  const summaryPayload = {
    status: briefing.status,
    redMonths: briefing.redMonths,
    amberMonths: briefing.amberMonths,
    tightest: briefing.tightest
      ? {
          month: briefing.tightest.month,
          netRM: formatSenToRM(briefing.tightest.netSen),
        }
      : null,
    peakStack: briefing.peakStack
      ? {
          month: briefing.peakStack.month,
          activePlanCount: briefing.peakStack.planIds.length,
          plansOutflowRM: formatSenToRM(briefing.peakStack.plansOutflowSen),
        }
      : null,
    instalmentFreeFrom: briefing.instalmentFreeFrom,
  };

  let provenance: CompletionProvenance | undefined;
  try {
    const routed = await completeWithCascade(
      {
        role: "drafter",
        system: BRIEFING_SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: `Write at most 2 concise sentences summarising this verified briefing:\n${JSON.stringify(summaryPayload)} ${buildOutputLanguageSuffix(req.outputLanguage ?? "en")}`,
          },
        ],
        temperature: 0,
      },
      req.routing,
      { allowFallback: true },
    );
    provenance = routed.provenance;

    const rawText = routed.response.text?.trim() ?? "";
    if (rawText) {
      const check = verifyExplanationGrounding(rawText, schedule, extraSen);
      if (check.ok) {
        return {
          text: clampToTwoSentences(rawText),
          usedFallbackTemplate: false,
          provenance,
        };
      }
    }
  } catch {
    // Fall back silently to verified deterministic template
  }

  return {
    text: template,
    usedFallbackTemplate: true,
    ...(provenance ? { provenance } : {}),
  };
}
