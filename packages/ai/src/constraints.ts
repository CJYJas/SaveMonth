import { z } from "zod";
import {
  buildWindowMonths,
  type Constraint,
  ConstraintSchema,
  normaliseDateToMonth,
  normaliseMoney,
  type Setup,
} from "@safemonth/core";
import {
  CONSTRAINTS_JSON_SCHEMA,
  CONSTRAINTS_SYSTEM_PROMPT,
} from "./prompts/constraints";
import {
  completeWithCascade,
  type CompletionProvenance,
  hasNextCascadeTier,
  mergeProvenance,
  type RoleRouting,
} from "./provider";

const RawConstraintItemSchema = z.object({
  type: z.enum([
    "no_new_instalments",
    "protect_savings",
    "max_outflow_in_month",
    "max_instalment_term",
  ]),
  sourceText: z.string(),
  amountText: z.string().optional(),
  monthText: z.string().optional(),
  n: z.number().int().optional(),
});

const RawConstraintsOutputSchema = z.object({
  constraints: z.array(RawConstraintItemSchema),
  unparsed: z.array(z.string()).default([]),
});

export interface ParseConstraintsRequest {
  text: string;
  setup: Setup;
  routing: RoleRouting;
  allowFallback?: boolean;
}

export interface ParseConstraintsResult {
  constraints: Constraint[];
  notUnderstood: string[];
  provenance?: CompletionProvenance;
}

const BARE_MONTH_MAP: Readonly<Record<string, number>> = {
  jan: 1,
  january: 1,
  januari: 1,
  feb: 2,
  february: 2,
  februari: 2,
  mar: 3,
  march: 3,
  mac: 3,
  apr: 4,
  april: 4,
  may: 5,
  mei: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  julai: 7,
  aug: 8,
  august: 8,
  ogos: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  okt: 10,
  oktober: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
  dis: 12,
  disember: 12,
};

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1]?.trim() ?? trimmed;
}

function resolveWindowMonth(
  monthText: string,
  windowMonths: readonly string[],
): string | null {
  const trimmed = monthText.trim();
  if (!trimmed) return null;

  const full = normaliseDateToMonth(trimmed);
  if (full.ok) {
    return windowMonths.includes(full.value) ? full.value : null;
  }

  const bareNum = BARE_MONTH_MAP[trimmed.toLowerCase()];
  if (!bareNum) return null;
  const suffix = `-${String(bareNum).padStart(2, "0")}`;
  return windowMonths.find((wm) => wm.endsWith(suffix)) ?? null;
}

function tryParseRawConstraints(
  text: string | undefined,
): z.infer<typeof RawConstraintsOutputSchema> | null {
  if (!text) return null;
  try {
    const json: unknown = JSON.parse(stripJsonFences(text));
    const checked = RawConstraintsOutputSchema.safeParse(json);
    return checked.success ? checked.data : null;
  } catch {
    return null;
  }
}

/**
 * Parse natural-language constraints via the `constraints` role and verify every
 * monetary amount and month against `@safemonth/core` normalisers and the 12-month window.
 * Ununderstood or ambiguous phrases are always returned in `notUnderstood`.
 * On double Zod/JSON parse failure, escalates per cascade policy.
 */
export async function parseConstraints(
  req: ParseConstraintsRequest,
): Promise<ParseConstraintsResult> {
  const trimmedInput = req.text.trim();
  if (!trimmedInput) {
    return { constraints: [], notUnderstood: [] };
  }

  const allowFallback = req.allowFallback ?? false;
  let provenance: CompletionProvenance | undefined;

  const first = await completeWithCascade(
    {
      role: "constraints",
      system: CONSTRAINTS_SYSTEM_PROMPT,
      messages: [{ role: "user", content: trimmedInput }],
      jsonSchema: CONSTRAINTS_JSON_SCHEMA,
      temperature: 0,
    },
    req.routing,
    { allowFallback },
  );
  provenance = mergeProvenance(provenance, first.provenance);

  let rawParsed = tryParseRawConstraints(first.response.text);
  let lastTier: "primary" | "escalation" | "fallback" = first.provenance.fellBack
    ? "fallback"
    : first.provenance.escalated
      ? "escalation"
      : "primary";

  if (!rawParsed) {
    const repairMessages = [
      { role: "user" as const, content: trimmedInput },
      { role: "assistant" as const, content: first.response.text ?? "" },
      {
        role: "user" as const,
        content:
          "Your output was not valid JSON matching the schema. Return ONLY valid JSON with { constraints, unparsed }.",
      },
    ];
    const nextTier = hasNextCascadeTier(
      "constraints",
      req.routing,
      lastTier,
      allowFallback,
    );
    if (lastTier === "primary" && nextTier) {
      // Objective signal: retry parse once on primary before escalating on double Zod failure.
      try {
        const secondPrimary = await completeWithCascade(
          {
            role: "constraints",
            system: CONSTRAINTS_SYSTEM_PROMPT,
            messages: repairMessages,
            jsonSchema: CONSTRAINTS_JSON_SCHEMA,
            temperature: 0,
          },
          req.routing,
          { allowFallback, startTier: "primary" },
        );
        provenance = mergeProvenance(provenance, secondPrimary.provenance);
        rawParsed = tryParseRawConstraints(secondPrimary.response.text);
      } catch {
        // Proceed to next tier below on provider error.
      }

      if (!rawParsed) {
        try {
          const escalated = await completeWithCascade(
            {
              role: "constraints",
              system: CONSTRAINTS_SYSTEM_PROMPT,
              messages: [{ role: "user", content: trimmedInput }],
              jsonSchema: CONSTRAINTS_JSON_SCHEMA,
              temperature: 0,
            },
            req.routing,
            { allowFallback, startTier: nextTier },
          );
          provenance = mergeProvenance(provenance, escalated.provenance);
          rawParsed = tryParseRawConstraints(escalated.response.text);
        } catch {
          // Fall back cleanly to unparsed list.
        }
      }
    }
  }

  if (!rawParsed) {
    return {
      constraints: [],
      notUnderstood: [trimmedInput],
      ...(provenance ? { provenance } : {}),
    };
  }

  const windowMonths = buildWindowMonths(req.setup.startMonth, 12);
  const constraints: Constraint[] = [];
  const notUnderstood = new Set<string>(
    rawParsed.unparsed.map((s) => s.trim()).filter(Boolean),
  );

  for (const item of rawParsed.constraints) {
    const fallbackLabel = item.sourceText.trim() || trimmedInput;
    let candidate: unknown = null;

    if (item.type === "no_new_instalments") {
      candidate = { type: "no_new_instalments" };
    } else if (item.type === "protect_savings") {
      if (item.amountText && item.amountText.trim()) {
        const money = normaliseMoney(item.amountText);
        if (!money.ok) {
          notUnderstood.add(fallbackLabel);
          continue;
        }
        candidate = { type: "protect_savings", amountSen: money.value };
      } else {
        candidate = { type: "protect_savings", amountSen: 0 };
      }
    } else if (item.type === "max_outflow_in_month") {
      const month = item.monthText
        ? resolveWindowMonth(item.monthText, windowMonths)
        : null;
      const money = item.amountText
        ? normaliseMoney(item.amountText)
        : ({ ok: false, reason: "missing amount" } as const);
      if (!month || !money.ok) {
        notUnderstood.add(fallbackLabel);
        continue;
      }
      candidate = {
        type: "max_outflow_in_month",
        month,
        amountSen: money.value,
      };
    } else if (item.type === "max_instalment_term") {
      if (item.n === undefined) {
        notUnderstood.add(fallbackLabel);
        continue;
      }
      candidate = { type: "max_instalment_term", n: item.n };
    }

    const validated = ConstraintSchema.safeParse(candidate);
    if (!validated.success) {
      notUnderstood.add(fallbackLabel);
      continue;
    }
    constraints.push(validated.data);
  }

  return {
    constraints,
    notUnderstood: [...notUnderstood],
    ...(provenance ? { provenance } : {}),
  };
}
