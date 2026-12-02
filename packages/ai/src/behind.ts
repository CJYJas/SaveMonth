import {
  type BehindProposal,
  buildSchedule,
  type Plan,
  type Setup,
} from "@safemonth/core";
import { draftHardshipLetter, type DraftHardshipResult } from "./drafter";
import type { VerifiedFee } from "./fees";
import type { RoleRouting } from "./provider";
import { formatSenToRM } from "./validators/grounding";

export interface DraftBehindLetterRequest {
  setup: Setup;
  plans: readonly Plan[];
  overdueAmountSen: number;
  lateInstalments?: number;
  proposal: BehindProposal;
  issuer?: string;
  verifiedFees?: readonly VerifiedFee[];
  routing: RoleRouting;
  allowFallback?: boolean;
}

function ensurePlaceholders(text: string): string {
  const hasName = text.includes("[Your name]");
  const hasAccount = text.includes("[Account number]");
  if (hasName && hasAccount) {
    return text;
  }
  const lines: string[] = [];
  if (!hasName) lines.push("[Your name]");
  if (!hasAccount) lines.push("Account: [Account number]");
  return `${text.trimEnd()}\n\nSincerely,\n${lines.join("\n")}`;
}

export function buildBehindLetterTemplate(
  req: Pick<
    DraftBehindLetterRequest,
    | "setup"
    | "plans"
    | "overdueAmountSen"
    | "lateInstalments"
    | "proposal"
    | "issuer"
    | "verifiedFees"
  >,
): string {
  const schedule = buildSchedule(req.setup, req.plans, req.proposal.purchase);
  const startMonth = req.proposal.purchase.month;
  const affected = schedule.months.filter((m) => m.purchaseOutflowSen > 0);
  const spreadDesc =
    req.proposal.term === 1
      ? `a single catch-up payment of ${formatSenToRM(req.overdueAmountSen)} in ${startMonth}`
      : `${req.proposal.term} monthly catch-up instalments starting ${startMonth} (from ${formatSenToRM(
          affected[0]?.purchaseOutflowSen ?? 0,
        )}/month)`;

  const lateClause =
    req.lateInstalments !== undefined &&
    Number.isInteger(req.lateInstalments) &&
    req.lateInstalments > 0
      ? ` (${req.lateInstalments} instalment(s) overdue)`
      : "";

  const feeLines =
    req.verifiedFees && req.verifiedFees.length > 0
      ? `\nVerified T&C fee reference(s):\n${req.verifiedFees
          .map(
            (f) =>
              `- ${f.name}: ${
                f.amountSen !== undefined
                  ? formatSenToRM(f.amountSen)
                  : `${f.percent}%`
              } (Condition: ${f.condition})`,
          )
          .join("\n")}\n`
      : "";

  const tightLine =
    req.proposal.tightMonths.length > 0
      ? `Tight (amber) cash-flow months during this catch-up window: ${req.proposal.tightMonths.join(", ")}.`
      : `All affected months stay above my safety buffer in this proposed window.`;

  return `Dear ${req.issuer?.trim() || "Customer Support Team"},

I am writing regarding an overdue balance of ${formatSenToRM(req.overdueAmountSen)}${lateClause} on account [Account number].

This is a proposed catch-up request for your review and decision (not an agreed arrangement): ${spreadDesc}.
${tightLine}
${feeLines}
Please let me know if this catch-up schedule can be considered, or what options are available.

Sincerely,
[Your name]
Account: [Account number]`;
}

/**
 * Mode B ("I'm behind") request letter drafter.
 * Reuses `draftHardshipLetter` with identical grounding verification, cascade, and provenance,
 * enforces non-PII placeholders, and avoids inventing late fees or unstated instalment counts.
 */
export async function draftBehindLetter(
  req: DraftBehindLetterRequest,
): Promise<DraftHardshipResult> {
  const verifiedFees = req.verifiedFees ?? [];
  const feeAllowedSen = verifiedFees
    .map((f) => f.amountSen)
    .filter((v): v is number => v !== undefined);

  const lateContext =
    req.lateInstalments !== undefined &&
    Number.isInteger(req.lateInstalments) &&
    req.lateInstalments > 0
      ? `User stated ${req.lateInstalments} instalment(s) late.`
      : "Do not state or guess how many instalments are late.";

  const feeContext =
    verifiedFees.length > 0
      ? `Verified T&C fee clauses only: ${verifiedFees
          .map(
            (f) =>
              `${f.name} (${
                f.amountSen !== undefined
                  ? formatSenToRM(f.amountSen)
                  : `${f.percent}%`
              }, condition: ${f.condition})`,
          )
          .join("; ")}.`
      : "Do not estimate or mention any late fees.";

  const context = [
    `Overdue amount: ${formatSenToRM(req.overdueAmountSen)}.`,
    `Proposed catch-up spread (subject to issuer approval, not an agreement): term=${req.proposal.term} starting ${req.proposal.purchase.month}.`,
    lateContext,
    feeContext,
    "Use placeholders [Your name] and [Account number] only; never request or output personal identifiers.",
  ].join(" ");

  const fallbackTemplate = buildBehindLetterTemplate(req);

  const result = await draftHardshipLetter({
    setup: req.setup,
    plans: req.plans,
    purchase: req.proposal.purchase,
    ...(req.issuer ? { issuer: req.issuer } : {}),
    context,
    extraAllowedSen: feeAllowedSen,
    fallbackTemplate,
    routing: req.routing,
    ...(req.allowFallback !== undefined
      ? { allowFallback: req.allowFallback }
      : {}),
  });

  return {
    ...result,
    draftText: ensurePlaceholders(result.draftText),
  };
}
