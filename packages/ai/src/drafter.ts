import {
  buildSchedule,
  type Plan,
  type Purchase,
  type Schedule,
  type Setup,
} from "@safemonth/core";
import { DRAFTER_SYSTEM_PROMPT } from "./prompts/drafter";
import { completeWithRouting, type Message, type RoleRouting } from "./provider";
import {
  formatSenToRM,
  verifyExplanationGrounding,
} from "./validators/grounding";

export interface DraftHardshipRequest {
  setup: Setup;
  plans: readonly Plan[];
  purchase?: Purchase;
  issuer?: string;
  context?: string;
  routing: RoleRouting;
}

export interface DraftHardshipResult {
  draftText: string;
  usedFallbackTemplate: boolean;
  rejectedAttempts: number;
  groundingMismatches: string[];
}

export function buildHardshipTemplate(
  schedule: Schedule,
  plans: readonly Plan[],
  issuer?: string,
): string {
  const tightMonths = schedule.months.filter((m) => m.status !== "green");
  const tightLine =
    tightMonths.length > 0
      ? `Tight cash-flow months in my 12-month schedule: ${tightMonths
          .map((m) => `${m.month} (net ${formatSenToRM(m.netSen)})`)
          .join(", ")}.`
      : `My current 12-month schedule has total plan commitments of ${formatSenToRM(schedule.totalCostSen)}.`;

  const planLines =
    plans.length > 0
      ? plans
          .map(
            (p) =>
              `- ${p.name}: ${formatSenToRM(p.monthlyAmountSen)}/month (${p.remainingInstalments} remaining from ${p.firstDueMonth})`,
          )
          .join("\n")
      : "- No active instalment plans listed.";

  return `Dear ${issuer?.trim() || "Customer Support Team"},

I am writing to request a temporary instalment restructuring plan so I can keep my repayments on track without falling behind.

Summary of my verified 12-month cash-flow schedule (total commitments ${formatSenToRM(schedule.totalCostSen)}):
${tightLine}

Current plan(s):
${planLines}

Please let me know what restructuring options are available. Thank you for your time.`;
}

/**
 * Role 5 Hardship / Restructuring Letter Drafter.
 * Grounds every RM figure & month against verified core Schedule outputs;
 * user edits before copying/sending, and the app never sends.
 */
export async function draftHardshipLetter(
  req: DraftHardshipRequest,
): Promise<DraftHardshipResult> {
  const schedule = buildSchedule(req.setup, req.plans, req.purchase);
  const extraAllowedSen = [
    req.setup.bufferSen,
    ...req.plans.map((p) => p.monthlyAmountSen),
    ...(req.purchase ? [req.purchase.amountSen] : []),
  ];

  const scheduleSummary = {
    totalCostSen: schedule.totalCostSen,
    months: schedule.months.map((m) => ({
      month: m.month,
      outflowRM: formatSenToRM(m.outflowSen),
      netRM: formatSenToRM(m.netSen),
      status: m.status,
    })),
    plans: req.plans.map((p) => ({
      name: p.name,
      monthlyRM: formatSenToRM(p.monthlyAmountSen),
      remainingInstalments: p.remainingInstalments,
      firstDueMonth: p.firstDueMonth,
    })),
  };

  const userMsg = `Draft a restructuring request letter${
    req.issuer ? ` addressed to ${req.issuer}` : ""
  }. Verified schedule figures: ${JSON.stringify(scheduleSummary)}.${
    req.context ? ` Additional user note: ${req.context}` : ""
  }`;

  const messages: Message[] = [{ role: "user", content: userMsg }];

  const first = await completeWithRouting(
    {
      role: "drafter",
      system: DRAFTER_SYSTEM_PROMPT,
      messages,
      temperature: 0.3,
    },
    req.routing,
  );
  const firstText = first.response.text?.trim() ?? "";

  if (firstText) {
    const check1 = verifyExplanationGrounding(
      firstText,
      schedule,
      extraAllowedSen,
    );
    if (check1.ok) {
      return {
        draftText: firstText,
        usedFallbackTemplate: false,
        rejectedAttempts: 0,
        groundingMismatches: [],
      };
    }

    messages.push({ role: "assistant", content: firstText });
    messages.push({
      role: "user",
      content: `Your draft contained ungrounded figures or months: ${check1.mismatches.join("; ")}. Rewrite using ONLY the verified schedule RM amounts and months provided.`,
    });

    try {
      const second = await completeWithRouting(
        {
          role: "drafter",
          system: DRAFTER_SYSTEM_PROMPT,
          messages,
          temperature: 0,
        },
        req.routing,
      );
      const secondText = second.response.text?.trim() ?? "";
      if (secondText) {
        const check2 = verifyExplanationGrounding(
          secondText,
          schedule,
          extraAllowedSen,
        );
        if (check2.ok) {
          return {
            draftText: secondText,
            usedFallbackTemplate: false,
            rejectedAttempts: 1,
            groundingMismatches: check1.mismatches,
          };
        }
        return {
          draftText: buildHardshipTemplate(schedule, req.plans, req.issuer),
          usedFallbackTemplate: true,
          rejectedAttempts: 2,
          groundingMismatches: check2.mismatches,
        };
      }
    } catch {
      // Fall back to deterministic template on provider failure.
    }

    return {
      draftText: buildHardshipTemplate(schedule, req.plans, req.issuer),
      usedFallbackTemplate: true,
      rejectedAttempts: 2,
      groundingMismatches: check1.mismatches,
    };
  }

  return {
    draftText: buildHardshipTemplate(schedule, req.plans, req.issuer),
    usedFallbackTemplate: true,
    rejectedAttempts: 1,
    groundingMismatches: ["Empty draft output"],
  };
}
